import type { AuditEntry, Evidence } from "./types.ts";
import type { CorpusSource } from "./corpus-source.ts";
import { KnowledgeGraph } from "./graph.ts";

// Mock MCP tool servers over the local corpus. Every call is written to an
// audit trail, mirroring the deck: tools are intent-token validated and
// audited in production; here the audit trail is the verifiable artifact.
//
// Retrieval is cross-language: Hindi and Hinglish terms are normalised to
// the same concept keys as their English counterparts, so a Hinglish
// question matches English sources.
const CONCEPTS: Record<string, string[]> = {
  recon: ["recon", "reconciliation", "रिकन", "रीकन", "reconcile"],
  fail: ["fail", "failed", "failure", "failing", "फेल", "ruka", "ruk", "रुक", "रूक", "fail_hua", "nakam", "declined", "decline"],
  batch: ["batch", "बैच"],
  gateway: ["gateway", "गेटवे", "ingress"],
  settlement: ["settlement", "सेटलमेंट"],
  night: ["night", "raat", "रात", "kal", "कल", "overnight"],
  why: ["why", "kyun", "kyu", "क्यों", "क्यूं"],
  rerun: ["rerun", "runbook", "restart", "दोबारा", "dobara"],
  debit: ["debit", "debited", "kata", "kat", "kata_gaya", "कट", "deducted", "deduct"],
  reversal: ["reversal", "reverse", "reversed", "refund", "wapas", "vapas", "वापस", "रिफंड", "lautana", "return"],
  tat: ["tat", "turnaround", "timeline", "kitne", "kitna", "deadline", "t+1", "t+5", "din", "दिन", "days"],
  compensation: ["compensation", "muavza", "muavja", "मुआवज़ा", "मुआवजा", "penalty", "100", "harjana", "per_day"],
  upi: ["upi", "vpa", "bhim", "collect", "gpay", "phonepe"],
  timeout: ["timeout", "time-out", "timed", "slow", "atka", "atak", "अटक", "pending", "unavailable"],
  limit: ["limit", "limits", "seema", "सीमा", "z7", "z8", "u03", "u16", "exceeded", "cap"],
  fraud: ["fraud", "risk", "dhokha", "k1", "59", "suspected", "blocked"],
  balance: ["balance", "insufficient", "z9", "paisa_nahi", "funds"],
  pin: ["pin", "mpin", "zm", "z6", "otp"],
  merchant: ["merchant", "dukan", "dukaan", "confirmation"],
  wallet: ["wallet", "ppi", "prepaid"],
  atm: ["atm", "cash", "nikla", "dispense", "dispensed"],
  imps: ["imps", "neft", "transfer", "beneficiary", "credited"],
  nach: ["nach", "mandate", "emi", "autopay", "revoke", "revoked"],
  escalate: ["escalate", "escalation", "human", "insaan", "handoff", "agent", "call", "callback"],
  payout: ["payout", "payouts", "duplicate", "double", "idempotency", "idempotent"],
  fault: ["fault", "faultlog", "raise", "file", "log", "ticket", "incident", "complaint", "shikayat"],
  recording: ["grabaciones", "grabación", "grabacion", "recording", "recordings", "recorded", "video", "videos", "frame", "frames", "keyframe", "screen", "रिकॉर्डिंग"],
  stats: ["nodos", "datos", "cuantos", "cuántos", "node", "nodes", "edges", "count", "total", "kitne", "kitni", "graph", "corpus", "documents", "docs", "sources", "size", "data"],
  postmortem: ["postmortem", "outage", "rollback", "incident"],
};

const STOP = new Set(["matlab", "meaning", "mean", "means", "kya", "hai", "hain", "ka", "ki", "ke", "ko", "se", "me", "mein", "mai", "main", "the", "a", "an", "is", "are", "of", "to", "and", "in", "on", "for", "what", "how", "hua", "hui", "tha", "thi", "kaise", "ye", "yeh", "wo", "woh", "aur", "ya", "toh", "bhi", "nahi", "please", "bata", "batao", "do", "de", "kar", "karo", "ho", "gaya", "gayi", "mera", "meri", "mere", "humara", "kab"]);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9+_\-]+|[\u0900-\u097f]+/g) ?? []).map((t) => t.replace(/^[-_+]+|[-_]+$/g, "")).filter((t) => t.length > 0 && !STOP.has(t));
}

const WORD2CONCEPT = new Map<string, string[]>();
for (const [k, words] of Object.entries(CONCEPTS)) for (const w of words) {
  const arr = WORD2CONCEPT.get(w) ?? []; arr.push(k); WORD2CONCEPT.set(w, arr);
}

function conceptKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const t of tokenize(text)) for (const k of WORD2CONCEPT.get(t) ?? []) keys.add(k);
  return keys;
}

// Terms used for scoring: raw tokens plus concept tokens, so Hinglish and
// English wording meet in the middle.
function terms(text: string): string[] {
  const toks = tokenize(text);
  const out: string[] = [...toks];
  for (const t of toks) if (t.length > 4 && t.endsWith("s") && !t.endsWith("ss")) { out.push(t.slice(0, -1)); }
  for (const t of toks) if (/[-_]/.test(t)) for (const p of t.split(/[-_]+/)) if (p.length > 1) { out.push(p); toks.push(p); }
  for (const t of toks) for (const k of WORD2CONCEPT.get(t) ?? []) out.push(`c:${k}`);
  return out;
}

export class ToolBox {
  readonly audit: AuditEntry[] = [];
  private evidence = new Map<string, Evidence>();
  private bodies = new Map<string, string>();
  private tf = new Map<string, Map<string, number>>();
  private df = new Map<string, number>();
  private avgLen = 1;
  private lens = new Map<string, number>();

  private readonly corpus: CorpusSource;
  constructor(corpus: CorpusSource) {
    this.corpus = corpus;
    this.indexCorpus();
  }

  private indexCorpus(): void {
    const tickets = this.corpus.tickets();
    for (const t of tickets) {
      this.evidence.set(t.id, {
        id: t.id, kind: "ticket", title: `${t.id}: ${t.title}`,
        uri: `ticketing://tickets/${t.id}`, snippet: t.summary, opened: false,
      });
    }
    for (const f of this.corpus.listLogs()) {
      const body = this.corpus.readLog(f);
      const id = `log:${f}`;
      this.evidence.set(id, {
        id, kind: "log", title: `Service log ${f}`,
        uri: `logs://${f}`, snippet: body.split("\n").slice(0, 3).join(" | "), opened: false,
      });
    }
    for (const f of this.corpus.listWikis()) {
      const body = this.corpus.readWiki(f);
      const id = `wiki:${f}`;
      this.evidence.set(id, {
        id, kind: "wiki", title: body.split("\n")[0].replace(/^#\s*/, ""),
        uri: `wiki://${f}`, snippet: body.split("\n").slice(2, 4).join(" "), opened: false,
      });
    }
    try {
      for (const f of this.corpus.listKeyframes()) {
        const id = `keyframe:${f}`;
        this.evidence.set(id, {
          id, kind: "keyframe", title: `Screen recording frame ${f}`,
          uri: `video://keyframes/${f}`, snippet: `Keyframe ${f} from the recon failure screen recording`, opened: false,
        });
      }
    } catch { /* keyframes are optional until the video is built */ }
    // Computed facts about the loaded corpus, so count questions are answerable with a citation.
    const g0 = KnowledgeGraph.build([...this.evidence.values()], (id) => {
      if (id.startsWith("log:")) return this.corpus.readLog(id.slice(4));
      if (id.startsWith("wiki:")) return this.corpus.readWiki(id.slice(5));
      return "";
    });
    const st = g0.stats(), nEv = this.evidence.size;
    const by = (k: string) => [...this.evidence.values()].filter((e) => e.kind === k).length;
    this.evidence.set("stats:corpus", {
      id: "stats:corpus", kind: "wiki", title: "Corpus statistics (computed from the loaded data)", uri: "stats://corpus", opened: false,
      snippet: `Corpus statistics, computed at load: the in memory knowledge graph has ${st.nodes} nodes (${nEv} evidence nodes plus ${st.nodes - nEv} concept nodes) and ${st.edges} MENTIONS edges. Evidence nodes: ${by("ticket")} tickets, ${by("log")} service logs, ${by("wiki")} docs and runbooks, ${by("keyframe")} screen recording frames. The hosted Neo4j copy may differ slightly.`,
    });
    this.buildIndex();
  }

  private graphCache: KnowledgeGraph | null = null;
  graph(): KnowledgeGraph {
    if (!this.graphCache) {
      this.graphCache = KnowledgeGraph.build([...this.evidence.values()].filter((e) => !e.id.startsWith("stats:")), (id) => {
        if (id.startsWith("log:")) return this.corpus.readLog(id.slice(4));
        if (id.startsWith("wiki:")) return this.corpus.readWiki(id.slice(5));
        return "";
      });
    }
    return this.graphCache;
  }

  // Optional remote graph (Neo4j through /api/graph). Returns related evidence ids or null on failure.
  remoteRelated: ((id: string) => Promise<string[] | null>) | null = null;
  graphSource: "memory" | "neo4j" = "memory";

  async expandAsync(ids: string[], limit = 2): Promise<Evidence[]> {
    if (this.remoteRelated) {
      try {
        const out: Evidence[] = [];
        const seen = new Set(ids);
        const timeout = new Promise<null>((r) => setTimeout(() => r(null), 2500));
        const all = await Promise.all(ids.map((id) => Promise.race([this.remoteRelated!(id), timeout])));
        for (const rel of all) {
          if (rel === null) throw new Error("remote graph unavailable");
          for (const r of rel) {
            const e = this.evidence.get(r);
            if (e && !seen.has(r) && out.length < limit) { seen.add(r); out.push(e); }
          }
        }
        this.graphSource = "neo4j";
        this.record("graphExpand", { from: ids.join(","), via: "neo4j" }, out.map((e) => e.id));
        return out;
      } catch { /* fall back to the in memory graph */ }
    }
    this.graphSource = "memory";
    return this.expand(ids, limit);
  }

  // Graph hop: evidence linked to these hits through shared concepts.
  expand(ids: string[], limit = 2): Evidence[] {
    const g = this.graph();
    const seen = new Set(ids);
    const out: Evidence[] = [];
    for (const id of ids) {
      for (const r of g.related(id)) {
        if (seen.has(r.id) || out.length >= limit) continue;
        const e = this.evidence.get(r.id);
        if (e) { seen.add(r.id); out.push(e); }
      }
    }
    this.record("graphExpand", { from: ids.join(",") }, out.map((e) => e.id));
    return out;
  }

  private record(tool: string, args: Record<string, string>, resultIds: string[]): void {
    this.audit.push({ ts: new Date().toISOString(), tool, args, resultIds });
  }


  private buildIndex(): void {
    for (const t of this.corpus.tickets()) this.bodies.set(t.id, `${t.title}. ${t.summary} ${((t as any).tags ?? []).join(" ")} ${(t as any).service ?? ""}`);
    for (const f of this.corpus.listLogs()) this.bodies.set(`log:${f}`, this.corpus.readLog(f));
    for (const f of this.corpus.listWikis()) this.bodies.set(`wiki:${f}`, this.corpus.readWiki(f));
    for (const [id, e] of this.evidence) if (e.kind === "keyframe" || id.startsWith("stats:")) this.bodies.set(id, `${e.title} ${e.snippet}`);
    let total = 0;
    for (const [id, body] of this.bodies) {
      const m = new Map<string, number>();
      const ts = terms(`${id} ${body}`);
      for (const t of ts) m.set(t, (m.get(t) ?? 0) + 1);
      this.tf.set(id, m); this.lens.set(id, ts.length); total += ts.length;
      for (const t of m.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = total / Math.max(1, this.bodies.size);
  }

  // Best passage of a document for a query: highest term overlap window of lines.
  private passage(id: string, qTerms: Set<string>, max = 700): string {
    const body = this.bodies.get(id) ?? "";
    const lines = body.split(/\n+/).filter((l) => l.trim());
    if (lines.length <= 3 && body.length <= max) return body.replace(/\s+/g, " ").trim();
    let best = 0, bestScore = -1;
    for (let i = 0; i < lines.length; i++) {
      const sc = terms(lines[i]).filter((t) => qTerms.has(t)).length;
      if (sc > bestScore) { bestScore = sc; best = i; }
    }
    const head = (lines[0] ?? "").slice(0, 160);
    let out = best === 0 ? "" : head + " | ";
    for (let i = best; i < lines.length && out.length < max; i++) out += lines[i] + " ";
    return out.replace(/\s+/g, " ").trim().slice(0, max);
  }

  search(query: string): Evidence[] {
    const qTerms = terms(query);
    const qSet = new Set(qTerms);
    const rawCount = new Set(qTerms.filter((t) => !t.startsWith("c:"))).size;
    const N = this.bodies.size, k1 = 1.4, bb = 0.35;
    const scored: Array<{ e: Evidence; score: number }> = [];
    for (const [id, m] of this.tf) {
      let score = 0, matched = 0;
      for (const t of qSet) {
        const f = m.get(t); if (!f) continue;
        matched++;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const len = this.lens.get(id) ?? 1;
        const w = t.startsWith("c:") ? 0.6 : 1;
        score += w * idf * ((f * (k1 + 1)) / (f + k1 * (1 - bb + bb * (len / this.avgLen))));
      }
      const e = this.evidence.get(id);
      // One generic word is not evidence: require two distinct query words unless the query is a single term.
      const need = Math.min(2, rawCount);
      if (e && score > 0 && matched >= need) scored.push({ e, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0]?.score ?? 0;
    // Relevance floor: drop weak tails and anything that only matched on very common terms.
    const out = scored.filter((s) => s.score >= Math.max(1.2, top * 0.2)).slice(0, 10).map((s) => s.e);
    for (const e of out) if (this.bodies.has(e.id)) e.snippet = this.passage(e.id, qSet);
    this.record("search", { query }, out.map((e) => e.id));
    return out;
  }

  open(id: string): Evidence | null {
    const e = this.evidence.get(id);
    if (e) e.opened = true;
    this.record("open", { id }, e ? [id] : []);
    return e ?? null;
  }

  readFull(id: string): string | null {
    const e = this.evidence.get(id);
    if (!e) return null;
    e.opened = true;
    this.record("readFull", { id }, [id]);
    if (id.startsWith("log:")) return this.corpus.readLog(id.slice(4));
    if (id.startsWith("wiki:")) return this.corpus.readWiki(id.slice(5));
    return e.snippet;
  }

  // Consequential action. Only ever called by the orchestrator after the
  // spoken confirmation gate has passed.
  raiseFaultLog(params: Record<string, string>): string {
    const faultId = `FAULT-${Math.floor(1000 + Math.random() * 9000)}`;
    this.record("raiseFaultLog", params, [faultId]);
    return faultId;
  }

  // Restore opened state (no audit entry), used when a stateless server replays a turn.
  markOpened(ids: string[]): void { this.resetOpened(); for (const id of ids) { const e = this.evidence.get(id); if (e) e.opened = true; } }

  // Evidence is opened per turn: a new question starts with nothing opened.
  resetOpened(): void {
    for (const e of this.evidence.values()) e.opened = false;
  }

  openedEvidence(): Evidence[] {
    return [...this.evidence.values()].filter((e) => e.opened);
  }

  byId(id: string): Evidence | undefined {
    return this.evidence.get(id);
  }
}
