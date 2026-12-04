import { json } from "./_guard.mjs";
// Health check. Reports which services are configured and whether Neo4j answers, with counts. No secrets.
export default async () => {
  const t0 = Date.now();
  const out = { ok: true, ts: new Date().toISOString(), gemini: !!process.env.GEMINI_API_KEY, livekit: !!(process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_URL), neo4j: { configured: false } };
  const url = process.env.NEO4J_QUERY_URL, user = process.env.NEO4J_USER, pw = process.env.NEO4J_PASSWORD;
  if (url && user && pw) {
    out.neo4j.configured = true;
    try {
      const r = await fetch(url, {
        method: "POST", signal: AbortSignal.timeout(4000),
        headers: { "content-type": "application/json", accept: "application/json", authorization: "Basic " + Buffer.from(`${user}:${pw}`).toString("base64") },
        body: JSON.stringify({ statement: "MATCH (n:MikuNode) WITH count(n) AS nodes OPTIONAL MATCH ()-[r:MENTIONS]->() RETURN nodes, count(r) AS edges" }),
      });
      if (!r.ok) throw new Error("http " + r.status);
      const v = (await r.json())?.data?.values?.[0] ?? [];
      out.neo4j.reachable = true; out.neo4j.nodes = v[0]; out.neo4j.edges = v[1];
    } catch (e) { out.neo4j.reachable = false; out.ok = false; out.neo4j.error = String(e.message || e).slice(0, 60); }
  }
  out.ms = Date.now() - t0;
  console.log(JSON.stringify({ evt: "health", ok: out.ok, ms: out.ms, neo4j: out.neo4j.reachable ?? null }));
  return json(out, out.ok ? 200 : 503);
};
