// Live API smoke test. Usage: GEMINI_KEY_FILE=path node scripts/live-smoke.ts [model] "question"
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LiveClient } from "../src/live-client.ts";
import { LiveToolHandler } from "../src/live-tools.ts";
import { ToolBox } from "../src/tools.ts";
import { nodeCorpus } from "../src/node-corpus.ts";

const key = readFileSync(process.env.GEMINI_KEY_FILE!, "utf8").trim();
const model = process.argv[2] || "gemini-3.8-live";
const q = process.argv[3] || "kal raat wala recon batch kyun fail hua?";
const corpus = fileURLToPath(new URL("../../../corpus", import.meta.url));
const tools = new ToolBox(nodeCorpus(corpus));
const handler = new LiveToolHandler(tools);
let audioBytes = 0; const t0 = Date.now(); let tFirst = 0;
const out: string[] = [];
const c = new LiveClient({ apiKey: key, model }, handler, {
  onAudio: (b) => { audioBytes += b.length; if (!tFirst) tFirst = Date.now() - t0; },
  onTranscript: (r, t) => { if (r === "miku") out.push(t); },
  onToolCall: (n, a) => console.log("TOOL", n, JSON.stringify(a).slice(0, 120)),
  onEvent: (e) => console.log("EVENT", JSON.stringify(e).slice(0, 300)),
  onUsage: (n) => console.log("TOKENS", n),
  onTurnComplete: () => { if (!audioBytes) return; console.log("TURN COMPLETE", { audioBytes, firstAudioMs: tFirst, spoken: out.join("") }); setTimeout(() => { c.close(); process.exit(0); }, 300); },
  onClose: (r) => console.log("CLOSE", r),
});
await c.connect();
console.log("connected", model);
c.sendText(q);
setTimeout(() => { console.log("TIMEOUT", { audioBytes }); process.exit(2); }, 60000);
