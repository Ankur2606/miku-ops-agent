import { createHmac, timingSafeEqual } from "node:crypto";
import { FunctionTool } from "@google/adk";
import { z } from "zod";
import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
import { ToolBox } from "../../../../packages/harness/src/tools.ts";
import { memoryCorpus } from "../../../../packages/harness/src/corpus-source.ts";
import { LiveToolHandler } from "../../../../packages/harness/src/live-tools.ts";
import { corpusData } from "../../src/corpus-data.ts";

// Server side tool execution for the browser Gemini Live path.
// The Live model (in the browser, ephemeral token) declares the tools; each call lands here,
// runs as a Google ADK FunctionTool over the ToolBox, behind the same router gate and citation gate.
// Stateless: the turn state travels as an HMAC signed blob, so the client cannot forge opened evidence.
const sign = (b64, key) => createHmac("sha256", "miku-live-state:" + key).update(b64).digest("base64url");
const pack = (st, key) => { const b = Buffer.from(JSON.stringify(st)).toString("base64url"); return b + "." + sign(b, key); };
const unpack = (s, key) => {
  const [b, sig] = String(s || "").split("."); if (!b || !sig) return null;
  const want = Buffer.from(sign(b, key)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return JSON.parse(Buffer.from(b, "base64url").toString());
};
const EMPTY = { turn: 0, opened: [], strikes: 0, regenerated: 0, rejections: [], utterance: "", decision: null };

export default async (req) => {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return json({ configured: !!key, engine: "google-adk-js function tools" });
  if (req.method !== "POST" || !key) return json({ error: "unavailable" }, 503);
  if (limited(ipOf(req), "lt", 120, 60_000)) return json({ error: "rate limit" }, 429);
  let body; try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const name = String(body.name || ""), args = body.args && typeof body.args === "object" ? body.args : {};
  let st = body.state ? unpack(body.state, key) : { ...EMPTY };
  if (!st) return json({ error: "bad state" }, 400);
  if (Number(body.turn) !== st.turn) st = { ...EMPTY, turn: Number(body.turn) || 0 };
  const t0 = Date.now();
  try {
    const handler = new LiveToolHandler(new ToolBox(memoryCorpus(corpusData)));
    handler.importState(st);
    if (body.decision && typeof body.decision.route === "string") handler.setDecision({ route: body.decision.route, injection: Number(body.decision.injection) || 0 });
    if (typeof body.utterance === "string" && body.utterance) handler.importState({ ...handler.exportState(), utterance: body.utterance.slice(0, 400) });
    let result = null;
    const mk = (n, schema) => new FunctionTool({ name: n, description: n, parameters: schema, execute: async (a) => { result = handler.handle(n, a); return result.response; } });
    const adk = {
      search_evidence: mk("search_evidence", z.object({ query: z.string() })),
      open_evidence: mk("open_evidence", z.object({ id: z.string() })),
      submit_answer: mk("submit_answer", z.object({ text: z.string(), citations: z.array(z.string()) })),
      propose_action: mk("propose_action", z.object({ summary: z.string(), service: z.string().optional(), incident: z.string().optional(), reason: z.string().optional() })),
    };
    const tool = adk[name];
    if (!tool) return json({ response: { error: `unknown tool ${name}` }, event: { type: "none" }, state: pack(handler.exportState(), key), stateData: handler.exportState(), ms: Date.now() - t0 });
    // The router gate lives inside handler.handle, so a refused call never reaches retrieval.
    await tool.runAsync({ args, toolContext: {} });
    return json({ response: result.response, event: result.event, state: pack(handler.exportState(), key), stateData: handler.exportState(), ms: Date.now() - t0, via: "adk-function-tool" });
  } catch (e) {
    console.log(JSON.stringify({ evt: "live_tool_error", name, msg: String(e.message || e).slice(0, 120) }));
    return json({ error: "tool error" }, 502);
  }
};
