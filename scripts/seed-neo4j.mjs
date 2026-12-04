// Seeds Neo4j Aura through the Query API v2 from the KnowledgeGraph cypher.
// Env: NEO4J_QUERY_URL, NEO4J_USER, NEO4J_PASSWORD
import { ToolBox } from "../packages/harness/src/tools.ts";
import { nodeCorpus } from "../packages/harness/src/node-corpus.ts";
import { fileURLToPath } from "node:url";
const tools = new ToolBox(nodeCorpus(fileURLToPath(new URL("../corpus", import.meta.url))));
const stmts = tools.graph().toCypher().split("\n").filter((l) => l && !l.startsWith("//")).map((l) => l.replace(/;$/, ""));
const auth = "Basic " + Buffer.from(`${process.env.NEO4J_USER}:${process.env.NEO4J_PASSWORD}`).toString("base64");
let ok = 0;
for (const statement of stmts) {
  const r = await fetch(process.env.NEO4J_QUERY_URL, { method: "POST", headers: { "content-type": "application/json", authorization: auth }, body: JSON.stringify({ statement }) });
  if (!r.ok) { console.error("fail", r.status, statement.slice(0, 80)); process.exit(1); }
  ok++;
}
console.log("statements ok:", ok);
