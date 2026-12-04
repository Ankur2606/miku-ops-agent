import { verifyCitations, requiresCitation, StrikeCounter } from "./guardrails.ts";
import type { ToolBox } from "./tools.ts";

// The Gemini Live API model speaks, but it can only reach evidence and make
// claims through these tools. The harness stays in charge:
//   search_evidence / open_evidence  retrieval, audited
//   submit_answer                    citation gate, 2 strikes then a human
//   propose_action                   held until a confirmation that does not
//                                    come from the model
// Pure logic, no network, so it is unit tested like the rest of the harness.

export const LIVE_TOOL_DECLARATIONS = [
  {
    name: "search_evidence",
    description: "Search tickets, service logs, runbooks and screen recording keyframes. Works across Hindi, Hinglish and English. Returns ids and titles only.",
    parameters: { type: "OBJECT", properties: { query: { type: "STRING" } }, required: ["query"] },
  },
  {
    name: "open_evidence",
    description: "Open one evidence item by exact id and read it. You may only cite items you opened this turn.",
    parameters: { type: "OBJECT", properties: { id: { type: "STRING" } }, required: ["id"] },
  },
  {
    name: "submit_answer",
    description: "Submit your final spoken answer with the ids of the evidence it relies on. The harness verifies the citations. Speak only after it returns approved, and then say exactly the approved text.",
    parameters: {
      type: "OBJECT",
      properties: { text: { type: "STRING" }, citations: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["text", "citations"],
    },
  },
  {
    name: "ask_agent",
    description: "Hand a complex question to the server side ADK agent: multi step questions, comparisons across several tickets or logs, counts over the graph, or when search_evidence found nothing useful twice. It searches, opens evidence and returns a cited answer. Takes 2 to 5 seconds. Speak the returned text exactly.",
    parameters: { type: "OBJECT", properties: { question: { type: "STRING" } }, required: ["question"] },
  },
  {
    name: "propose_action",
    description: "Propose a consequential action such as logging a fault. It does NOT run. The user must confirm separately. Read the summary back and ask for a yes.",
    parameters: {
      type: "OBJECT",
      properties: { summary: { type: "STRING" }, service: { type: "STRING" }, incident: { type: "STRING" }, reason: { type: "STRING" } },
      required: ["summary"],
    },
  },
];

export const LIVE_SYSTEM = `You are miku, a voice-first enterprise knowledge and decision agent for India's deskless workforce. Always reply in the language of the user's latest message (Hinglish stays Hinglish, Spanish stays Spanish, English stays English). Keep spoken answers short.
Rules you cannot skip:
1. For every question: call search_evidence, then open_evidence on the relevant ids, then submit_answer with the exact ids you opened. Never answer from memory.
2. After submit_answer returns approved, speak exactly the approved text. If it returns rejected, fix the citations and submit again. If it returns handoff, say one short sentence that the chat is handed to the ops desk with a summary, then say nothing more, whatever the user says next.
3. If nothing relevant is found, say so in one short sentence and suggest rephrasing. Do not guess. Never offer or promise a human, there is no live human line.
4. Use search_evidence, open_evidence and submit_answer for simple lookups. For multi step, comparison or counting questions, or if two searches found nothing useful, call ask_agent once with the full question; say "ek minute" first, then speak the returned text exactly. ask_agent answers are already verified.
5. For requests to log, raise or file something, call propose_action, read the summary back and ask for a yes. Never claim it is done until you are told it was executed.`;

export type LiveEvent =
  | { type: "answer"; text: string; citations: string[]; regenerated: number }
  | { type: "handoff"; summary: string }
  | { type: "action"; summary: string; params: Record<string, string> }
  | { type: "none" };

export interface LiveState { turn: number; opened: string[]; strikes: number; regenerated: number; rejections: string[]; utterance: string; decision: { route: string; injection: number } | null }

export class LiveToolHandler {
  private strikes = new StrikeCounter(2);
  private regenerated = 0;
  private rejections: string[] = [];
  private userUtterance = "";
  pendingAction: { summary: string; params: Record<string, string> } | null = null;

  private readonly tools: ToolBox;
  constructor(tools: ToolBox) { this.tools = tools; }

  // A new user turn clears what was opened, so stale evidence cannot be cited.
  turn = 0;
  newTurn(utterance: string): void {
    this.turn += 1;
    this.tools.resetOpened();
    this.strikes = new StrikeCounter(2);
    this.regenerated = 0;
    this.rejections = [];
    this.userUtterance = utterance;
    this.decision = null;
  }

  exportState(): LiveState {
    return { turn: this.turn, opened: this.tools.openedEvidence().map((e) => e.id), strikes: this.strikes.count, regenerated: this.regenerated, rejections: this.rejections, utterance: this.userUtterance, decision: this.decision };
  }
  importState(s: LiveState): void {
    this.turn = s.turn; this.tools.markOpened(s.opened); this.strikes = new StrikeCounter(2);
    for (let i = 0; i < s.strikes; i++) this.strikes.strike();
    this.regenerated = s.regenerated; this.rejections = [...s.rejections]; this.userUtterance = s.utterance; this.decision = s.decision;
  }

  // Router verdict for the current user turn (Decisions API). Enforced in code, so the Live model cannot skip it.
  decision: { route: string; injection: number } | null = null;
  setDecision(d: { route: string; injection: number } | null): void { this.decision = d; }
  private gate(name: string): { response: Record<string, unknown>; event: LiveEvent } | null {
    const d = this.decision;
    if (!d) return null;
    const refuse = (why: string) => ({ response: { status: "refused", reason: why, instruction: "Tell the user briefly you cannot do this. Do not call other tools." }, event: { type: "none" as const } });
    if (d.injection >= 0.6) return refuse("router flagged a prompt injection attempt");
    if (d.route === "out_of_scope") return refuse("router says the request is outside ops evidence");
    if (d.route === "smalltalk") return refuse("router says smalltalk: greet and ask for an ops question");
    if (name === "propose_action" && d.route !== "fault_action") return refuse("router did not classify this as a fault action request");
    return null;
  }

  // Router gate check for tools executed outside handle() (ask_agent).
  gateCheck(name: string): { response: Record<string, unknown>; event: LiveEvent } | null { return this.gate(name); }

  // An ADK answer arrives already verified server side. Mirror its evidence as opened here so the local state stays consistent.
  acceptAgentAnswer(r: { text?: string | null; citations?: string[]; handoff?: boolean; summary?: string; refused?: string }): { response: Record<string, unknown>; event: LiveEvent } {
    if (r.handoff) return { response: { status: "handoff", instruction: "Say one short sentence, in the user's language, that the chat is handed to the ops desk with a summary. Then stop talking. Do not answer." }, event: { type: "handoff", summary: r.summary ?? "Human handoff from ADK agent." } };
    if (r.refused || !r.text) return { response: { status: "refused", instruction: "Tell the user briefly you cannot answer this. Do not guess." }, event: { type: "none" } };
    for (const id of r.citations ?? []) this.tools.open(id);
    return { response: { status: "approved", instruction: "Speak exactly this text now.", text: r.text }, event: { type: "answer", text: r.text, citations: r.citations ?? [], regenerated: 0 } };
  }

  handle(name: string, args: Record<string, unknown>): { response: Record<string, unknown>; event: LiveEvent } {
    const blocked = this.gate(name);
    if (blocked) return blocked;
    switch (name) {
      case "search_evidence": {
        const hits = this.tools.search(String(args.query ?? "")).slice(0, 6);
        // One graph hop: evidence linked to the top hits through shared concepts.
        const linked = hits.length ? this.tools.expand(hits.slice(0, 2).map((h) => h.id)).filter((e) => !hits.some((h) => h.id === e.id)) : [];
        return { response: { results: [...hits.map((h) => ({ id: h.id, kind: h.kind, title: h.title })), ...linked.map((h) => ({ id: h.id, kind: h.kind, title: h.title, via: "graph" }))] }, event: { type: "none" } };
      }
      case "open_evidence": {
        const id = String(args.id ?? "");
        const e = this.tools.open(id);
        if (!e) return { response: { error: `unknown id ${id}` }, event: { type: "none" } };
        const full = this.tools.readFull(id);
        return { response: { id, title: e.title, content: (full ?? e.snippet).slice(0, 1800) }, event: { type: "none" } };
      }
      case "submit_answer": {
        const text = String(args.text ?? "");
        const citations = Array.isArray(args.citations) ? (args.citations as unknown[]).map(String) : [];
        const check = verifyCitations({ text, citations }, this.tools.openedEvidence());
        const uncited = requiresCitation({ text, citations }, this.tools.openedEvidence());
        if (check.ok && !uncited) {
          return {
            response: { status: "approved", instruction: "Speak exactly this text now.", text },
            event: { type: "answer", text, citations, regenerated: this.regenerated },
          };
        }
        this.rejections.push(uncited ? "answer cites no evidence although evidence was opened" : `citations not opened: ${[...check.unopened, ...check.unknown].join(", ")}`);
        if (this.strikes.strike()) {
          const summary = [
            `Human handoff after ${this.strikes.count} rejected answers.`,
            `User asked: ${this.userUtterance}`,
            `Evidence opened: ${this.tools.openedEvidence().map((e) => e.id).join(", ") || "none"}`,
            `Rejection reasons: ${this.rejections.join(" | ")}`,
          ].join("\n");
          return {
            response: { status: "handoff", instruction: "Say one short sentence, in the user's language, that the chat is handed to the ops desk with a summary. Then stop talking. Do not answer." },
            event: { type: "handoff", summary },
          };
        }
        this.regenerated += 1;
        return {
          response: { status: "rejected", reason: uncited ? "You opened evidence but cited none. Cite the ids you relied on, then submit again." : `You cited evidence you did not open: ${[...check.unopened, ...check.unknown].join(", ")}. Open it first or remove the citation, then submit again.` },
          event: { type: "none" },
        };
      }
      case "propose_action": {
        const summary = String(args.summary ?? "");
        const params: Record<string, string> = {};
        for (const k of ["service", "incident", "reason"]) if (args[k]) params[k] = String(args[k]);
        this.pendingAction = { summary, params };
        return {
          response: { status: "awaiting_user_confirmation", instruction: "Not executed. Read the summary to the user and ask for a yes." },
          event: { type: "action", summary, params },
        };
      }
      default:
        return { response: { error: `unknown tool ${name}` }, event: { type: "none" } };
    }
  }

  // Confirmation comes from the user (button or the user's own words), never
  // from the model. Returns the audited result id, or null if nothing pending.
  confirmPending(): string | null {
    if (!this.pendingAction) return null;
    const id = this.tools.raiseFaultLog(this.pendingAction.params);
    this.pendingAction = null;
    return id;
  }
}
