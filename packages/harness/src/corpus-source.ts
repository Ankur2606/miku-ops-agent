// Pluggable corpus access so the same ToolBox runs under node (files on
// disk) and in the browser (corpus inlined at build time).
export interface CorpusSource {
  tickets(): Array<{ id: string; title: string; summary: string; status: string }>;
  listLogs(): string[];
  listWikis(): string[];
  listKeyframes(): string[];
  readLog(name: string): string;
  readWiki(name: string): string;
}

export interface MemoryCorpusData {
  tickets: Array<{ id: string; title: string; summary: string; status: string }>;
  logs: Record<string, string>;
  wikis: Record<string, string>;
  keyframes: string[];
}

export function memoryCorpus(data: MemoryCorpusData): CorpusSource {
  return {
    tickets: () => data.tickets,
    listLogs: () => Object.keys(data.logs),
    listWikis: () => Object.keys(data.wikis),
    listKeyframes: () => data.keyframes,
    readLog: (n) => data.logs[n],
    readWiki: (n) => data.wikis[n],
  };
}
