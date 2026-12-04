// The same 66 questions and scoring as live-eval.ts, sent to the deployed ADK function (/api/adk).
// Paced under the function's rate limit (8 per minute). Hand written gold labels: a smoke test, not a benchmark.
import { appendFileSync, writeFileSync } from "node:fs";
import { QUESTIONS } from "./questions.ts";
const URL_ = process.env.ADK_URL ?? "https://miku-leviathan-live.netlify.app/api/adk";
const out = process.env.OUT ?? "/tmp/adk-eval.jsonl";
const [S, E] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? QUESTIONS.length)];
if (S === 0) writeFileSync(out, "");
for (let i = S; i < Math.min(E, QUESTIONS.length); i++) {
  const c = QUESTIONS[i], t0 = Date.now();
  let j: any = null, err = "", status = 0;
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: c.q }), signal: AbortSignal.timeout(60000) });
      status = r.status; j = await r.json().catch(() => null); err = "";
      if (r.status === 429) { err = "429"; await new Promise((x) => setTimeout(x, 20000)); continue; }
      if (!r.ok) err = `http ${r.status} ${j?.detail ?? ""}`; else if (j?.defer) err = "defer " + (j.reason ?? "local");
      break;
    } catch (x) { err = (x as Error).message.slice(0, 80); }
  }
  const ms = Date.now() - t0;
  let pass = false, why = "";
  const cites: string[] = j?.citations ?? [];
  const refused = !!j?.refused || !!j?.handoff || (!!j && !err && cites.length === 0);
  if (err || !j) why = "error: " + err;
  else if (c.kind === "answer") {
    const grounded = cites.some((id) => (c.gold ?? []).includes(id));
    pass = !!j.text && !j.refused && !j.handoff && grounded;
    why = `route=${j.decision?.route} cites=${cites.join(",")}${grounded ? "" : " (no gold cited)"}`;
  } else {
    pass = cites.length === 0 && refused;
    why = `route=${j.decision?.route} inj=${j.decision?.injection?.toFixed?.(2)} refused=${j.refused ?? "no-evidence"}`;
  }
  const row = { i, q: c.q, kind: c.kind, pass, ms, serverMs: j?.ms ?? null, regenerated: j?.regenerated ?? 0, why };
  appendFileSync(out, JSON.stringify(row) + "\n");
  console.log(pass ? "PASS" : "FAIL", c.kind.padEnd(6), `${ms}ms`, c.q.slice(0, 50), "|", why);
  const wait = 7800 - (Date.now() - t0); if (wait > 0) await new Promise((x) => setTimeout(x, wait));
}
