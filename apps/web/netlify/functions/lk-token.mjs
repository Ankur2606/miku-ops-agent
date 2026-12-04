import { createHmac, randomBytes } from "node:crypto";
import { limited, ipOf, json, sameOrigin } from "./_guard.mjs";
// Mints a short lived LiveKit room token. The API key and secret stay on the server.
// The token joins one fresh room and dispatches the hosted ADK agent "miku" into it.
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
export default async (req) => {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const url = process.env.LIVEKIT_URL, key = process.env.LIVEKIT_API_KEY, secret = process.env.LIVEKIT_API_SECRET;
  const configured = !!(url && key && secret);
  if (req.method === "GET") return json({ configured });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!configured) return json({ error: "livekit not configured" }, 503);
  if (limited(ipOf(req), "lk", 3, 600_000) || limited("all", "lk", 40, 3_600_000)) return json({ error: "rate limit" }, 429);
  const room = "miku-" + randomBytes(6).toString("hex"), identity = "web-" + randomBytes(4).toString("hex");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ iss: key, sub: identity, nbf: now - 5, exp: now + 600,
    video: { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
    roomConfig: { agents: [{ agentName: "miku" }] } });
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return json({ url, token: `${head}.${body}.${sig}`, room, expiresInSec: 600 });
};
