import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
// Proxy to TypeSafe Jev (System One). The API key stays server side.
// GET reports whether a key is configured so the app can pick Jev or fall back.
export default async (req) => {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const key = process.env.TYPESAFE_API_KEY;
  if (req.method === "GET") return json({ configured: !!key });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!key) return json({ error: "jev not configured" }, 503);
  if (limited(ipOf(req), "j", 40, 60_000) || limited("all", "j", 2000, 3_600_000)) return json({ error: "rate limit" }, 429);
  const body = await req.text();
  if (body.length > 20_000) return json({ error: "too large" }, 413);
  let parsed; try { parsed = JSON.parse(body); } catch { return json({ error: "bad json" }, 400); }
  // Only the router shaped request is allowed through.
  if (!parsed?.questions?.route || typeof parsed.state !== "string") return json({ error: "unsupported request" }, 400);
  const r = await fetch("https://api.typesafe.ai/v1/systemone", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ ...parsed, model: "jev-latest" }),
  });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
};
