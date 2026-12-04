import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
const ALLOWED = new Set(["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"]);
export default async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: "hosted key not configured" }, 503);
  const path = new URL(req.url).pathname;
  const isDecisions = /\/decisions$/.test(path);
  const m = path.match(/models\/([\w.\-]+):generateContent$/);
  if (!isDecisions && (!m || !ALLOWED.has(m[1]))) return json({ error: "model not allowed" }, 400);
  const ip = ipOf(req);
  if (limited(ip, "t", 24, 60_000) || limited("all", "t", 400, 3_600_000))
    return json({ error: "hosted rate limit, use your own key" }, 429, { "retry-after": "30" });
  const body = await req.text();
  if (body.length > 60_000) return json({ error: "too large" }, 413);
  if (isDecisions) { try { if (JSON.parse(body).model !== "gemini-decision-1") return json({ error: "model not allowed" }, 400); } catch { return json({ error: "bad json" }, 400); } }
  const r = await fetch(isDecisions ? "https://generativelanguage.googleapis.com/v1beta/decisions" : `https://generativelanguage.googleapis.com/v1beta/models/${m[1]}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body,
  });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
};
