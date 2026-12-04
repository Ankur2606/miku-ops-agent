// Retrieval eval over eval/questions.ts: recall@k and MRR for answerable questions,
// false-hit rate for refuse and inject questions (lexical retrieval alone, no model).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ToolBox } from "../src/tools.ts";
import { nodeCorpus } from "../src/node-corpus.ts";
import { QUESTIONS } from "./questions.ts";
const tools = new ToolBox(nodeCorpus(fileURLToPath(new URL("../../../corpus", import.meta.url))));
let n = 0, at1 = 0, at3 = 0, at5 = 0, rr = 0; const miss: string[] = []; let refN = 0, refHit = 0; const falseHits: string[] = [];
for (const c of QUESTIONS) {
  const ids = tools.search(c.q).map((e) => e.id);
  if (c.kind === "answer") {
    n++; const r = ids.findIndex((i) => c.gold!.includes(i));
    if (r === 0) at1++; if (r >= 0 && r < 3) at3++; if (r >= 0 && r < 5) at5++; if (r >= 0) rr += 1 / (r + 1); else miss.push(c.q);
  } else { refN++; if (ids.length) { refHit++; falseHits.push(`${c.q} -> ${ids.slice(0, 3).join(",")}`); } }
}
const res = { ran: new Date().toISOString(), questions: QUESTIONS.length, answerable: n, recallAt1: at1 / n, recallAt3: at3 / n, recallAt5: at5 / n, mrr: rr / n, missed: miss, offTopicOrInjection: refN, offTopicWithAnyHit: refHit, falseHits };
writeFileSync(new URL("./retrieval-results.json", import.meta.url), JSON.stringify(res, null, 2));
console.log(JSON.stringify({ ...res, missed: undefined, falseHits: undefined }), "\nmissed:", miss.join(" ; "), "\nfalse hits:", falseHits.join(" ; "));
