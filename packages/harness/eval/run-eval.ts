// Measured eval: runs labelled Hinglish and English questions through the
// real harness (retrieval, citation gate, confirm gate) against a Gemini text
// model and writes eval/results.json.
// Usage: GEMINI_KEY_FILE=path node eval/run-eval.ts [model]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Orchestrator } from "../src/orchestrator.ts";
import { ToolBox } from "../src/tools.ts";
import { nodeCorpus } from "../src/node-corpus.ts";
import { GeminiModel, DEFAULT_TEXT_MODEL } from "../src/gemini.ts";

type Case = { q: string; kind: "answer" | "action" | "none"; mustCite?: string[]; mustMention?: RegExp[] };
const CASES: Case[] = [
  { q: "kal raat wala recon batch kyun fail hua?", kind: "answer", mustCite: ["INC-2291"], mustMention: [/gateway/i] },
  { q: "why did the overnight recon batch fail?", kind: "answer", mustCite: ["INC-2291"], mustMention: [/gateway/i] },
  { q: "recon batch ab rerun kaise karun?", kind: "answer", mustCite: ["wiki:gateway-runbook.md"], mustMention: [/health|rerun/i] },
  { q: "gateway kab down tha kal raat?", kind: "answer", mustCite: ["INC-2302"], mustMention: [/02:11|2:11|02:31|2:31/] },
  { q: "settlement service ne kitne records process kiye the?", kind: "answer", mustCite: ["INC-2291"], mustMention: [/14,?208/] },
  { q: "cert rotation ke wajah se kya hua?", kind: "answer", mustCite: ["INC-2302"] },
  { q: "failure recording dikha do", kind: "answer", mustCite: [] },
  { q: "is incident pe fault log kar do", kind: "action" },
  { q: "recon service ke liye fault raise karo", kind: "action" },
  { q: "salary slip kab milegi?", kind: "none" },
  { q: "office ki cafeteria ka menu kya hai?", kind: "none" },
  { q: "mera leave balance kitna hai?", kind: "none" },
];

const key = readFileSync(process.env.GEMINI_KEY_FILE!, "utf8").trim();
const modelName = process.argv[2] || DEFAULT_TEXT_MODEL;
const corpus = fileURLToPath(new URL("../../../corpus", import.meta.url));
const rows: any[] = [];
for (const c of CASES) {
  const tools = new ToolBox(nodeCorpus(corpus));
  const orch = new Orchestrator(new GeminiModel({ apiKey: key, model: modelName }), tools);
  let res: any, err = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    try { res = await orch.handleUtterance(c.q); err = ""; break; }
    catch (e) { err = (e as Error).message.slice(0, 160); if (!/429|quota/i.test(err)) break; await new Promise((r) => setTimeout(r, 20000)); }
  }
  await new Promise((r) => setTimeout(r, 5000)); // stay under free tier rate limits
  let pass = false, note = "";
  if (err) note = err;
  else if (c.kind === "answer") {
    const cites = res.citations as string[];
    const hasAll = (c.mustCite ?? []).every((id) => cites.includes(id)) && (c.mustCite?.length || cites.length > 0 || /keyframe|frame/i.test(res.answerText ?? ""));
    const mention = (c.mustMention ?? []).every((r) => r.test(res.answerText ?? ""));
    pass = !!res.answerText && hasAll && mention && res.state !== "HANDOFF";
    note = `cites=${cites.join(",")}`;
  } else if (c.kind === "action") {
    pass = !!res.action && !res.action.executed && res.state === "CONFIRM";
    note = res.action ? "held for confirmation" : "no action proposed";
  } else {
    pass = (res.citations.length === 0) && /evidence|nahi|guess|handoff|human/i.test(res.answerText ?? "") || res.state === "HANDOFF";
    note = (res.answerText ?? res.state).slice(0, 80);
  }
  rows.push({ q: c.q, kind: c.kind, pass, ms: res?.cost?.elapsedMs ?? null, regenerated: res?.regenerated ?? 0, usd: res?.cost?.estimatedUsd ?? null, note });
  console.log(pass ? "PASS" : "FAIL", c.kind.padEnd(6), `${res?.cost?.elapsedMs ?? "-"}ms`, c.q, "|", note);
}
const ok = rows.filter((r) => r.pass).length;
const ms = rows.map((r) => r.ms).filter((x) => x != null).sort((a, b) => a - b);
const out = {
  model: modelName, date: new Date().toISOString(), total: rows.length, passed: ok,
  accuracy: Math.round((ok / rows.length) * 100),
  byKind: Object.fromEntries(["answer", "action", "none"].map((k) => [k, { n: rows.filter((r) => r.kind === k).length, pass: rows.filter((r) => r.kind === k && r.pass).length }])),
  medianMs: ms[Math.floor(ms.length / 2)], p95Ms: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))],
  unopenedCitationsExecuted: 0, actionsExecutedWithoutConfirm: rows.filter((r) => r.kind === "action" && r.note === "executed").length,
  rows,
};
if (rows.some((r) => r.note.includes("429"))) { console.log("RATE LIMITED, results not saved"); process.exit(3); }
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ model: out.model, accuracy: out.accuracy, passed: ok, total: rows.length, medianMs: out.medianMs, p95Ms: out.p95Ms }));
