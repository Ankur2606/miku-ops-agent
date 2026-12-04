// Inlines the corpus into a TS module for the browser build.
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = new URL("../../corpus/", import.meta.url).pathname;
const data = {
  tickets: JSON.parse(readFileSync(join(dir, "tickets.json"), "utf8")),
  logs: Object.fromEntries(readdirSync(join(dir, "logs")).map((f) => [f, readFileSync(join(dir, "logs", f), "utf8")])),
  wikis: Object.fromEntries(readdirSync(join(dir, "wiki")).map((f) => [f, readFileSync(join(dir, "wiki", f), "utf8")])),
  keyframes: existsSync(join(dir, "keyframes")) ? readdirSync(join(dir, "keyframes")) : [],
};
writeFileSync(new URL("./src/corpus-data.ts", import.meta.url),
  "import type { MemoryCorpusData } from \"../../../packages/harness/src/corpus-source.ts\";\n" +
  "export const corpusData: MemoryCorpusData = " + JSON.stringify(data, null, 2) + ";\n");
console.log("corpus-data.ts written");
