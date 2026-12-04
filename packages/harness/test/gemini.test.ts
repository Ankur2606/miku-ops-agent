import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { GeminiModel, FallbackModel, buildPrompt } from "../src/gemini.ts";
import { Orchestrator } from "../src/orchestrator.ts";
import { ToolBox } from "../src/tools.ts";
import { nodeCorpus } from "../src/node-corpus.ts";
import { ScriptedModel, canonicalAnswer } from "../src/scripted.ts";

const corpus = fileURLToPath(new URL("../../../corpus", import.meta.url));
const Q = "kal raat wala recon batch kyun fail hua?";

function reply(obj: unknown) {
  return async () => ({
    ok: true, status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }),
    text: async () => "",
  });
}

test("gemini adapter: sends evidence + key header, parses answer", async () => {
  let seen: { url: string; headers: Record<string, string>; body: string } | null = null;
  const m = new GeminiModel({
    apiKey: "k",
    fetchImpl: async (url, init) => { seen = { url, ...init }; return reply({ answer: { text: "ok", citations: ["INC-2291"] } })(); },
  });
  const tools = new ToolBox(nodeCorpus(corpus));
  for (const h of tools.search(Q).slice(0, 5)) tools.open(h.id);
  const turn = await m.respond({ utterance: Q, evidenceOpened: tools.openedEvidence(), priorRejections: [], confirmedActionIds: [] });
  assert.deepEqual(turn.answer?.citations, ["INC-2291"]);
  assert.equal(seen!.headers["x-goog-api-key"], "k");
  assert.match(seen!.url, /gemini-3\.1-flash-lite:generateContent$/);
  assert.match(buildPrompt({ utterance: Q, evidenceOpened: tools.openedEvidence(), priorRejections: ["x"], confirmedActionIds: [] }), /INC-2291/);
});

test("gemini adapter: hallucinated citation is still rejected by the harness", async () => {
  let n = 0;
  const m = new GeminiModel({
    apiKey: "k",
    fetchImpl: async () => (n++ === 0
      ? reply({ answer: { text: "x", citations: ["INC-9999"] } })()
      : reply({ answer: { text: "y", citations: ["INC-2291"] } })()),
  });
  const orch = new Orchestrator(m, new ToolBox(nodeCorpus(corpus)));
  const r = await orch.handleUtterance(Q);
  assert.equal(r.regenerated, 1);
  assert.deepEqual(r.citations, ["INC-2291"]);
});

test("gemini adapter: action is returned unexecuted until confirmed", async () => {
  const m = new GeminiModel({ apiKey: "k", fetchImpl: reply({ action: { kind: "raiseFaultLog", summary: "Log fault?", params: { incident: "INC-2291" } } }) });
  const orch = new Orchestrator(m, new ToolBox(nodeCorpus(corpus)));
  const r = await orch.handleUtterance("fault log kar do");
  assert.equal(r.action?.executed, false);
});

test("fallback model uses the offline model when Gemini fails", async () => {
  let err = "";
  const bad = new GeminiModel({ apiKey: "k", fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}), text: async () => "quota" }) });
  const off = new ScriptedModel([(i) => canonicalAnswer(i.evidenceOpened.slice(0, 1).map((e) => e.id))]);
  const orch = new Orchestrator(new FallbackModel(bad, off, (e) => { err = e.message; }), new ToolBox(nodeCorpus(corpus)));
  const r = await orch.handleUtterance(Q);
  assert.ok(r.answerText);
  assert.match(err, /429/);
});

test("evidence opened in one turn does not leak into the next", async () => {
  const tools = new ToolBox(nodeCorpus(corpus));
  const orch = new Orchestrator(new ScriptedModel([(i) => canonicalAnswer([])]), tools);
  await orch.handleUtterance(Q);
  assert.ok(tools.openedEvidence().length > 0);
  await orch.handleUtterance("salary slip kab milegi?");
  assert.equal(tools.openedEvidence().length, 0);
});
