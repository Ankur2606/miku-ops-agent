import type { Answer, Evidence } from "./types.ts";

export interface CitationCheck {
  ok: boolean;
  unopened: string[];
  unknown: string[];
}

// The core miku rule: an answer may only cite evidence the model
// actually opened during this turn. Anything else is rejected so the
// orchestrator can regenerate. Two rejections route to a human.
export function verifyCitations(answer: Answer, opened: Evidence[]): CitationCheck {
  const byId = new Map(opened.map((e) => [e.id, e]));
  const unopened: string[] = [];
  const unknown: string[] = [];
  for (const id of answer.citations) {
    const ev = byId.get(id);
    if (!ev) unknown.push(id);
    else if (!ev.opened) unopened.push(id);
  }
  return { ok: unopened.length === 0 && unknown.length === 0, unopened, unknown };
}

export class StrikeCounter {
  private n = 0;
  private readonly max: number;
  constructor(max: number = 2) {
    this.max = max;
  }
  strike(): boolean {
    this.n += 1;
    return this.n >= this.max;
  }
  get count(): number {
    return this.n;
  }
}

// An answer that relies on opened evidence but cites none is as unverifiable
// as one that cites the wrong thing. Refusals (no evidence opened) pass.
export function requiresCitation(answer: Answer, opened: Evidence[]): boolean {
  return opened.some((e) => e.opened) && answer.citations.length === 0;
}
