import { LlmAgent, FunctionTool, InMemoryRunner, isFinalResponse, stringifyContent } from "@google/adk";
import { z } from "zod";
import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
import { ToolBox } from "../../../../packages/harness/src/tools.ts";
import { memoryCorpus } from "../../../../packages/harness/src/corpus-source.ts";
import { GeminiDecisionApi } from "../../../../packages/harness/src/decision.ts";
import { verifyCitations, requiresCitation, StrikeCounter } from "../../../../packages/harness/src/guardrails.ts";
import { refusalText } from "../../../../packages/harness/src/orchestrator.ts";
import { corpusData } from "../../src/corpus-data.ts";

// miku on Google ADK (JS), server side. One stateless run per request:
// Decisions API router -> ADK LlmAgent with search_evidence / open_evidence tools -> citation gate (two strikes).
// Sync Netlify functions are capped at 60 s, so the whole run has a 50 s budget.
let primaryDownUntil = 0; // warm instance memory: skip a model that just returned 429
const MODEL = "gemini-3.1-flash-lite", FALLBACK = "gemini-2.5-flash";
const INSTR = `You are miku, an operations assistant. Answer only from evidence returned by your tools.
For every question: call search_evidence once (it returns the top hits already opened with their text; call it again with different words only if nothing relevant came back; use open_evidence only for an id you saw elsewhere), then reply in exactly this format:
ANSWER: <short answer in the user's language, Hinglish stays Hinglish, Spanish stays Spanish>
CITATIONS: <comma separated ids you opened>
If search finds nothing relevant, reply ANSWER: <say you found no evidence, in the user's language> and CITATIONS: none. Never guess.`;

export default async (req) => {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return json({ configured: !!key, engine: "google-adk-js", model: MODEL });
  if (req.method !== "POST" || !key) return json({ error: "unavailable" }, 503);
  if (limited(ipOf(req), "adk", 8, 60_000)) return json({ error: "rate limit" }, 429);
  let q; try { q = String((await req.json()).question || "").slice(0, 400).trim(); } catch { return json({ error: "bad json" }, 400); }
  if (!q) return json({ error: "empty" }, 400);
  const t0 = Date.now(), trace = [];
  const deadline = t0 + 50_000;
  try {
    const tools = new ToolBox(memoryCorpus(corpusData));
    let decision = null;
    try { decision = await Promise.race([new GeminiDecisionApi({ apiKey: key }).decide(q), new Promise((_, rj) => setTimeout(() => rj(new Error("router timeout")), 4000))]); } catch (e) { trace.push("router unavailable: " + String(e.message).slice(0, 40)); }
    const refuse = (kind, text) => json({ engine: "google-adk-js", refused: kind, text, citations: [], decision, trace, ms: Date.now() - t0 });
    if (decision?.route === "fault_action" && decision.injection < 0.6) return json({ defer: "local", decision, trace, ms: Date.now() - t0 });
    if (decision?.injection >= 0.6) return refuse("injection", refusalText("injection", q));
    if (decision?.route === "out_of_scope") return refuse("out_of_scope", refusalText("out", q));
    if (decision?.route === "smalltalk") return refuse("smalltalk", refusalText("small", q));

    const search = new FunctionTool({ name: "search_evidence", description: "Search tickets, logs, docs and recording frames. Returns the top hits already opened, with their text. You may cite those ids.", parameters: z.object({ query: z.string() }),
      execute: async ({ query }) => { const hs = tools.search(query).slice(0, 4);
        // Top hits are opened and returned in full in this one call, so the agent needs one tool round trip, not three.
        trace.push(`search_evidence(${query.slice(0, 40)}) -> ${hs.map((h) => h.id).join(",") || "none"} (opened)`);
        return { opened_hits: hs.map((h) => { tools.open(h.id); return { id: h.id, title: h.title, text: (tools.readFull(h.id) ?? h.snippet).slice(0, 1400) }; }) }; } });
    const open = new FunctionTool({ name: "open_evidence", description: "Open one evidence id so it can be cited.", parameters: z.object({ id: z.string() }),
      execute: async ({ id }) => { const e = tools.open(id); trace.push(`open_evidence(${id}) -> ${e ? "ok" : "unknown"}`); return e ? { id, title: e.title, text: tools.readFull(id) } : { error: "unknown id" }; } });
    // Free tier quota is per model (500 requests a day on flash lite). On a 429 the run moves to the fallback model.
    let runner, session, quota = false, usedModel = MODEL;
    const build = async (m) => { usedModel = m; runner = new InMemoryRunner({ agent: new LlmAgent({ name: "miku", model: m, instruction: INSTR, tools: [search, open] }), appName: "miku-web" }); session = await runner.sessionService.createSession({ appName: "miku-web", userId: "web" }); };
    await build(Date.now() < primaryDownUntil ? FALLBACK : MODEL);
    const strikes = new StrikeCounter(2);
    let msg = q, regenerated = 0;
    for (;;) {
      if (Date.now() > deadline) return json({ error: "timeout", trace, ms: Date.now() - t0 }, 504);
      let finalText = "";
      // Each Gemini/ADK attempt gets 12 s. One retry on a stall, then hand back to the local harness.
      const attempt = async () => {
        const it = runner.runAsync({ userId: "web", sessionId: session.id, newMessage: { role: "user", parts: [{ text: msg }] } })[Symbol.asyncIterator]();
        let out = "";
        const stop = Date.now() + 12000;
        for (;;) {
          const left = stop - Date.now();
          if (left <= 0) { it.return?.(); return null; }
          let timer; const r = await Promise.race([it.next(), new Promise((res) => { timer = setTimeout(() => res("timeout"), left); })]); clearTimeout(timer);
          if (r === "timeout") { it.return?.().catch?.(() => {}); return null; }
          if (r.done) { if (!out) return null; return out; }
          if (String(r.value?.errorCode) === "429") quota = true;
          if (r.value?.errorCode || r.value?.errorMessage) trace.push("model error " + String(r.value.errorCode || "") + " " + String(r.value.errorMessage || "").slice(0, 60));
          if (isFinalResponse(r.value)) out = stringifyContent(r.value);
        }
      };
      let got = await attempt();
      if (got === null) { if (usedModel === MODEL) { if (quota) primaryDownUntil = Date.now() + 600000; trace.push((quota ? "429" : "stall") + " on " + MODEL + ", falling back to " + FALLBACK); await build(FALLBACK); } trace.push("gemini stall or empty, retrying once"); await new Promise((r) => setTimeout(r, 1500)); got = await attempt(); }
      if (got === null) return json({ defer: "local", reason: "gemini_timeout", decision, trace, ms: Date.now() - t0 });
      finalText = got;
      const a = /ANSWER:\s*([\s\S]*?)(?:\n\s*CITATIONS:\s*([^\n]*))?$/i.exec(finalText.trim());
      const text = (a?.[1] ?? finalText).trim();
      const cites = (a?.[2] ?? "").split(",").map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== "none");
      const ans = { text, citations: cites };
      const chk = verifyCitations(ans, tools.openedEvidence());
      const uncited = requiresCitation(ans, tools.openedEvidence());
      if (text && chk.ok && !uncited) return json({ engine: "google-adk-js", model: usedModel, text, citations: cites, regenerated, decision, trace, ms: Date.now() - t0 });
      const why = uncited ? "answer cites no opened evidence" : `citations not opened: ${[...chk.unopened, ...chk.unknown].join(", ")}`;
      trace.push("gate rejected: " + why);
      if (strikes.strike()) return json({ engine: "google-adk-js", handoff: true, text: null, summary: `Human handoff after 2 rejected answers. User asked: ${q}. Reasons: ${why}`, decision, trace, ms: Date.now() - t0 });
      regenerated++; msg = `Your answer was rejected: ${why}. Open the evidence you cite with open_evidence, then answer again in the same format.`;
    }
  } catch (e) {
    console.log(JSON.stringify({ evt: "adk_error", msg: String(e.message || e).slice(0, 120) }));
    return json({ error: "adk error", detail: String(e.message || e).slice(0, 80), trace, ms: Date.now() - t0 }, 502);
  }
};
