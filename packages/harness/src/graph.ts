import type { Evidence } from "./types.ts";

// Knowledge graph over the corpus: evidence nodes joined by shared Concept
// nodes (service names, incident ids, domain terms). The in memory graph
// runs in the browser and in tests. The same nodes and edges are exported as
// Cypher so they can be loaded into Neo4j (see toCypher and
// netlify/functions/graph.mjs for the Neo4j HTTP query path).
const TERMS = ["recon", "settlement", "gateway", "certificate", "payout", "batch", "idempotency", "reversal", "rerun", "payment-gateway", "settlement-recon", "payouts", "upi", "imps", "nach", "mandate", "compensation", "tat", "timeout", "limit", "fraud", "wallet", "atm", "escalation", "postmortem", "merchant", "collect", "callback", "ppi"];

export interface GNode { id: string; kind: string; label: string }
export interface GEdge { from: string; to: string; rel: "MENTIONS" }

export class KnowledgeGraph {
  readonly nodes = new Map<string, GNode>();
  readonly edges: GEdge[] = [];
  private byConcept = new Map<string, Set<string>>();

  static build(evidence: Evidence[], fullText: (id: string) => string = (id) => id): KnowledgeGraph {
    const g = new KnowledgeGraph();
    for (const e of evidence) {
      g.nodes.set(e.id, { id: e.id, kind: e.kind, label: e.title });
      const hay = `${e.id} ${e.title} ${e.snippet} ${fullText(e.id)}`.toLowerCase();
      const found = new Set<string>(TERMS.filter((t) => hay.includes(t)));
      for (const m of hay.matchAll(/inc-\d{3,5}/g)) found.add(m[0].toUpperCase());
      // NPCI style response codes that appear in the text (U28, Z9, K1 ...).
      for (const m of hay.matchAll(/\b(u\d{2}|z[6-9a-z]|k1|x[bchiy]|y[def1]|u[tpbr]|b[1-6t]|59)\b/g)) if (/^(u\d{2}|z\w|k1|ut|up|ub|ir|xb|xc|xh|xi|xy|y\w|b\w|59)$/.test(m[0])) found.add(m[0].toUpperCase());
      for (const c of found) {
        const cid = `concept:${c}`;
        g.nodes.set(cid, { id: cid, kind: "concept", label: c });
        g.edges.push({ from: e.id, to: cid, rel: "MENTIONS" });
        if (!g.byConcept.has(cid)) g.byConcept.set(cid, new Set());
        g.byConcept.get(cid)!.add(e.id);
      }
    }
    return g;
  }

  // Evidence reachable through shared concepts, ranked by how many are shared.
  related(id: string, limit = 4): Array<{ id: string; via: string[] }> {
    const mine = this.edges.filter((e) => e.from === id).map((e) => e.to);
    const score = new Map<string, string[]>();
    for (const c of mine) for (const other of this.byConcept.get(c) ?? []) {
      if (other === id) continue;
      score.set(other, [...(score.get(other) ?? []), this.nodes.get(c)!.label]);
    }
    return [...score.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, limit).map(([i, via]) => ({ id: i, via }));
  }

  stats(): { nodes: number; edges: number } { return { nodes: this.nodes.size, edges: this.edges.length }; }

  toCypher(): string {
    const q = (s: string) => JSON.stringify(s);
    const lines: string[] = ["// miku knowledge graph seed. Run in Neo4j Aura (Query or cypher-shell).", "MATCH (n:MikuNode) DETACH DELETE n;"];
    for (const n of this.nodes.values()) lines.push(`MERGE (n:MikuNode {id: ${q(n.id)}}) SET n.kind = ${q(n.kind)}, n.label = ${q(n.label)};`);
    for (const e of this.edges) lines.push(`MATCH (a:MikuNode {id: ${q(e.from)}}), (b:MikuNode {id: ${q(e.to)}}) MERGE (a)-[:${e.rel}]->(b);`);
    return lines.join("\n");
  }
}
