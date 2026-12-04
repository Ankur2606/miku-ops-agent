import type { ModelAdapter, ModelTurn } from "./types.ts";

// A scripted stand-in for the Gemini Live model, used by tests and by the
// offline demo. It behaves the way the real model is expected to behave,
// including the failure mode the harness exists to catch: citing evidence
// it never opened. The real adapter (live/client.ts) implements the same
// ModelAdapter interface against the Gemini Live API.
export class ScriptedModel implements ModelAdapter {
  public calls = 0;
  private readonly script: Array<(input: Parameters<ModelAdapter["respond"]>[0]) => ModelTurn>;
  constructor(script: Array<(input: Parameters<ModelAdapter["respond"]>[0]) => ModelTurn>) {
    this.script = script;
  }

  async respond(input: Parameters<ModelAdapter["respond"]>[0]): Promise<ModelTurn> {
    const step = this.script[Math.min(this.calls, this.script.length - 1)];
    this.calls += 1;
    return step(input);
  }
}

// The canonical miku turn from the deck: "kal raat wala recon batch kyun
// fail hua?" answered in Hinglish with verified citations.
export function canonicalAnswer(citations: string[]): ModelTurn {
  return {
    answer: {
      text:
        "Kal raat ka settlement recon batch 2:14 AM pe ruka, kyunki payment gateway down tha. " +
        "Gateway 02:31 pe wapas healthy hai, to rerun ab possible hai. Runbook kehta hai pehle " +
        "gateway health confirm karo, phir same date ke saath rerun karo.",
      citations,
    },
  };
}

export function faultLogAction(): ModelTurn {
  return {
    action: {
      kind: "raiseFaultLog",
      summary: "Main recon service pe fault log kar raha hoon, INC-2291 ke against. Confirm?",
      params: { service: "settlement-recon", incident: "INC-2291", reason: "recon batch aborted: gateway unreachable 02:14" },
    },
  };
}
