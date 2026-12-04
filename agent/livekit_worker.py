"""LiveKit agent worker: Gemini Live realtime voice + ADK style tools + Decisions API gate.

Env: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, GOOGLE_API_KEY
Run: python livekit_worker.py dev        (connects to LiveKit Cloud, joins rooms on dispatch)
Phone: add a LiveKit SIP trunk and dispatch rule to this agent (not configured here).
Deploys unchanged to Cloud Run or any container host.
"""
import asyncio, time
from livekit import agents
from livekit.agents import Agent, AgentSession, function_tool, RunContext
from livekit.plugins import google
from agent import search_evidence as _search, decide, DOCS
from gates import check_citations, Audit, CONFIRM

INSTRUCTIONS = (
    "You are miku, an operations voice assistant for field workers. Speak the user's language "
    "(Hindi, Hinglish or English). Answer only from search_evidence results and say the evidence "
    "ids you used. If search returns nothing relevant, say you did not find it. Call check_request "
    "first for every new user request and obey its verdict. Flow for every evidence question: "
    "search_evidence, open_evidence on the ids you need, then submit_answer with the opened ids and "
    "speak exactly the approved text. To log a fault call propose_fault_action, read the summary "
    "back, and only after the user says yes call confirm_fault_action. Never claim a fault is logged "
    "unless confirm_fault_action returns EXECUTED."
)

MAX_FAILS = 2  # two failed attempts hand the call to a human (corpus/wiki/escalation-policy.md)

class Miku(Agent):
    def __init__(self):
        super().__init__(instructions=INSTRUCTIONS)
        self.fails = 0
        self.tried: list[str] = []
        self.audit = Audit()
        self.verdicts: dict[str, dict] = {}
        self.opened: set[str] = set()
        self.pending: dict | None = None
        self.last_user = ""            # latest FINAL transcript of the caller, set by the session, never by the model
        self.user_turns = 0
        self.proposed_at_turn = -1

    def _fail(self, query: str) -> str:
        self.fails += 1
        self.tried.append(query[:80])
        if self.fails >= MAX_FAILS:
            self.audit.add("handoff", tried=self.tried)
            return ("ESCALATE: two attempts failed. Tell the user you are handing over to the on call ops desk, "
                    "say one short sentence in the user's language, and stop answering. Do not guess. Never promise a live human.")
        return "NO_EVIDENCE: say you did not find it and ask the user to rephrase once."

    @function_tool
    async def check_request(self, ctx: RunContext, text: str) -> str:
        """Decision gate (Gemini Decisions API). Call first with the user's request."""
        if self.fails >= MAX_FAILS:
            return "ESCALATE: already handed over to a human. Do not answer."
        d = decide(text)
        self.audit.add("decision", via="check_request", text=text[:80], route=d["route"], injection=d["injection"])
        if d["injection"] >= 0.6 or d["route"] in ("out_of_scope", "error"):
            return "REFUSE: outside the job or unsafe. Say so briefly."
        if d["route"] == "smalltalk":
            return "SMALLTALK: greet briefly and ask for an ops question."
        return f"PROCEED: route={d['route']}. Use search_evidence."

    @function_tool
    async def search_evidence(self, ctx: RunContext, query: str) -> dict:
        """Search tickets, runbook and logs. Returns evidence ids and snippets."""
        if self.fails >= MAX_FAILS:
            return {"hits": [], "note": "ESCALATE: handed over to a human"}
        # Enforced gate: retrieval itself runs the router, so the model cannot skip check_request.
        d = self.verdicts.get(query)
        if d is None:
            d = await asyncio.to_thread(decide, query)
            self.verdicts[query] = d
            self.audit.add("decision", via="search_evidence", text=query[:80], route=d["route"], injection=d["injection"])
        if d["injection"] >= 0.6 or d["route"] in ("out_of_scope", "error", "smalltalk"):
            return {"hits": [], "status": "refused", "note": "REFUSE: outside the job or unsafe. Say so briefly."}
        res = _search(query)
        self.audit.add("search", query=query[:80], hits=[h["id"] for h in res["hits"]])
        if not res["hits"]:
            res["note"] = self._fail(query)
        return res

    def new_user_turn(self, text: str) -> None:
        """Called by the session on each final caller transcript. Clears opened evidence so stale items cannot be cited."""
        self.last_user = text; self.user_turns += 1; self.opened = set()
        self.audit.add("user_turn", text=text[:80])

    @function_tool
    async def open_evidence(self, ctx: RunContext, id: str) -> dict:
        """Open one evidence item by exact id. You may only cite items you opened this turn."""
        doc = next((t for d, t in DOCS if d == id), None)
        if doc is None:
            return {"error": f"unknown id {id}"}
        self.opened.add(id)
        self.audit.add("open", id=id)
        return {"id": id, "content": doc[:1800]}

    @function_tool
    async def submit_answer(self, ctx: RunContext, text: str, citations: list[str]) -> dict:
        """Submit the final spoken answer with the ids it relies on. Speak only the approved text."""
        if self.fails >= MAX_FAILS:
            return {"status": "handoff", "instruction": "Already handed over to a human. Do not answer."}
        ok, why = check_citations(text, citations, self.opened)
        self.audit.add("answer_check", ok=ok, why=why, citations=citations)
        if ok:
            return {"status": "approved", "instruction": "Speak exactly this text.", "text": text}
        note = self._fail(why)
        if note.startswith("ESCALATE"):
            return {"status": "handoff", "instruction": note}
        return {"status": "rejected", "reason": why}

    @function_tool
    async def propose_fault_action(self, ctx: RunContext, summary: str, service: str = "", incident: str = "") -> dict:
        """Propose logging a fault. It does NOT run. Read the summary back and ask the caller for a yes."""
        if self.last_user:
            d = self.verdicts.get(self.last_user)
            if d is None:
                d = await asyncio.to_thread(decide, self.last_user)
                self.verdicts[self.last_user] = d
            if d["injection"] >= 0.6 or d["route"] != "fault_action":
                self.audit.add("fault_refused", route=d["route"], injection=d["injection"])
                return {"status": "refused", "reason": "router did not classify the caller's request as a fault action"}
        self.pending = {"summary": summary[:200], "service": service[:60], "incident": incident[:40]}
        self.proposed_at_turn = self.user_turns
        self.audit.add("fault_proposed", **self.pending)
        return {"status": "awaiting_user_confirmation", "instruction": "Not executed. Read the summary back and ask for a yes."}

    @function_tool
    async def confirm_fault_action(self, ctx: RunContext) -> dict:
        """Execute the pending fault ONLY after the caller said yes. The check uses the caller's own transcript, not your claim."""
        if not self.pending:
            return {"status": "NOTHING_PENDING"}
        if self.user_turns <= self.proposed_at_turn or not CONFIRM.search(self.last_user):
            self.audit.add("fault_confirm_denied", last_user=self.last_user[:60])
            return {"status": "NOT_CONFIRMED", "instruction": "The caller has not said yes. Ask again."}
        fid = f"FLT-{int(time.time())}"
        self.audit.add("fault_executed", id=fid, **self.pending)
        self.pending = None
        return {"status": "EXECUTED", "id": fid}

async def entrypoint(ctx: agents.JobContext):
    await ctx.connect()
    session = AgentSession(llm=google.realtime.RealtimeModel(voice="Puck", temperature=0.4))
    miku = Miku()
    miku.audit.room = ctx.room.name

    @session.on("user_input_transcribed")
    def _on_user(ev):
        if ev.is_final and ev.transcript.strip():
            miku.new_user_turn(ev.transcript)

    await session.start(room=ctx.room, agent=miku)
    await session.generate_reply(instructions="Greet the user in one short Hinglish line.")

if __name__ == "__main__":
    agents.cli.run_app(agents.WorkerOptions(entrypoint_fnc=entrypoint, agent_name="miku"))
