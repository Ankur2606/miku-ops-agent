import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
export default async (req) => {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return json({ hosted: !!key });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!key) return json({ error: "hosted key not configured" }, 503);
  if (limited(ipOf(req), "l", 4, 600_000) || limited("all", "l", 60, 3_600_000))
    return json({ error: "hosted rate limit, use your own key" }, 429);
  const now = Date.now();
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ uses: 1, expireTime: new Date(now + 10 * 60_000).toISOString(), newSessionExpireTime: new Date(now + 60_000).toISOString() }),
  });
  if (!r.ok) return json({ error: "token mint failed" }, r.status === 429 ? 429 : 502);
  const t = await r.json();
  return json({ token: t.name, expiresInSec: 600 });
};
