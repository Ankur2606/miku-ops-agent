// Best effort limiter. Netlify function instances are short lived and not
// shared, so this caps abuse per warm instance. The Google side quota is the
// hard ceiling. Not a substitute for real auth.
const hits = new Map();
export function limited(ip, bucket, max, windowMs) {
  const now = Date.now();
  const k = bucket + ":" + ip;
  const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(k, arr); return true; }
  arr.push(now); hits.set(k, arr);
  if (hits.size > 5000) hits.clear();
  return false;
}
export function ipOf(req) {
  return req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
}
export const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });
export function sameOrigin(req) {
  const o = req.headers.get("origin");
  if (!o) return true;
  const host = req.headers.get("host") || "";
  try { return new URL(o).host === host; } catch { return false; }
}
