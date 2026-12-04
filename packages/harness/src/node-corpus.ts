import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { CorpusSource } from "./corpus-source.ts";

export function nodeCorpus(dir: string): CorpusSource {
  return {
    tickets: () => JSON.parse(readFileSync(join(dir, "tickets.json"), "utf8")),
    listLogs: () => readdirSync(join(dir, "logs")),
    listWikis: () => readdirSync(join(dir, "wiki")),
    listKeyframes: () =>
      existsSync(join(dir, "keyframes")) ? readdirSync(join(dir, "keyframes")) : [],
    readLog: (n) => readFileSync(join(dir, "logs", n), "utf8"),
    readWiki: (n) => readFileSync(join(dir, "wiki", n), "utf8"),
  };
}
