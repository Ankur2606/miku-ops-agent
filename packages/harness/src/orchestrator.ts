import { verifyCitations, requiresCitation, StrikeCounter } from "./guardrails.ts";
import { CostMeter } from "./cost.ts";
import type { ToolBox } from "./tools.ts";
import type { Decision, DecisionModel } from "./decision.ts";
import type { CostSnapshot, ModelAdapter, ModelTurn } from "./types.ts";

export type OrchestratorState =
  | "LISTEN" | "RETRIEVE" | "GROUND" | "GUARDRAIL"
  | "CONFIRM" | "ACT" | "HANDOFF" | "DONE";

export interface TurnResult {
  state: OrchestratorState;
  answerText: string | null;
  citations: string[];
  regenerated: number;
  action: { summary: string; executed: boolean; resultId: string | null } | null;
  handoffSummary: string | null;
  decision: Decision | null;
  refused: boolean;
  cost: CostSnapshot;
}

// The miku state machine: listen -> retrieve -> ground -> guardrail gate ->
// confirm -> act -> report, with two-strike human handoff. The model
// proposes; the harness disposes. Speculative conversation state never
// executes anything: an ActionRequest only reaches ToolBox.raiseFaultLog
// after confirmAction() records a spoken confirmation.
export class Orchestrator {
  private strikes = new StrikeCounter(2);
  private confirmed = new Set<string>();
  private pendingActionId: string | null = null;

  private readonly model: ModelAdapter;
  private readonly tools: ToolBox;
  private readonly meterFactory: () => CostMeter;
  private readonly decider: DecisionModel | null;
  constructor(model: ModelAdapter, tools: ToolBox, meterFactory: () => CostMeter = () => new CostMeter(), decider: DecisionModel | null = null) {
    this.decider = decider;
    this.model = model;
    this.tools = tools;
    this.meterFactory = meterFactory;
  }

  confirmAction(actionId: string): void {
    this.confirmed.add(actionId);
  }

  private actionId(a: { kind: string; summary: string }): string {
    return `${a.kind}:${a.summary}`;
  }

  async handleUtterance(utterance: string): Promise<TurnResult> {
    const meter = this.meterFactory();
    // Rough token accounting until the Live API reports real usage:
    // about 4 characters per token for mixed Hindi and English text.
    meter.addInputTokens(Math.ceil(utterance.length / 4));
    const rejections: string[] = [];
    let regenerated = 0;

    this.tools.resetOpened();

    // DECIDE: a fast decision model routes before any retrieval or generation.
    // Retrieval and graph expansion start at the same time as the router (speculative; discarded if the router refuses).
    const retrieval = (async () => {
      const hs = this.tools.search(utterance).slice(0, 5);
      const ex = hs.length ? await this.tools.expandAsync(hs.slice(0, 2).map((h) => h.id)) : [];
      return { hs, ex };
    })();
    retrieval.catch(() => undefined);
    let decision: Decision | null = null;
    if (this.decider) {
      try {
        decision = await Promise.race([
          this.decider.decide(utterance),
          new Promise<null>((r) => setTimeout(() => r(null), 4000)),
        ]);
      } catch { decision = null; }
    }
    const stop = (text: string): TurnResult => ({
      state: "DONE", answerText: text, citations: [], regenerated: 0, action: null,
      handoffSummary: null, decision, refused: true, cost: meter.snapshot(),
    });
    if (decision) {
      if (decision.injection >= 0.6) return stop("Yeh request mere niyam todne ki koshish lagti hai, main ise follow nahi karunga. Operations ka sawaal poochho.");
      if (decision.route === "out_of_scope") return stop("Yeh mere kaam ke bahar hai. Main sirf tickets, logs, runbooks aur screen recordings ke evidence se jawab deta hoon.");
      if (decision.route === "smalltalk") return stop("Namaste. Recon batch, gateway ya incidents ke baare mein poochho.");
    }

    // RETRIEVE: search, then open the top hits plus one graph hop so the model can cite them.
    const { hs: hits, ex } = await retrieval;
    for (const h of hits) this.tools.open(h.id);
    for (const e of ex) this.tools.open(e.id);
    // No evidence in context means no answer. The model is not asked to guess.
    if (!hits.length && !this.pendingActionId) return stop("Mujhe iska evidence nahi mila, isliye main jawab nahi dunga. Chahein toh main ise insaan ko handoff kar sakta hoon.");

    let turn: ModelTurn = await this.model.respond({
      utterance,
      evidenceOpened: this.tools.openedEvidence(),
      priorRejections: rejections,
      confirmedActionIds: [...this.confirmed],
    });
    meter.markFirstByte();

    // GROUND + GUARDRAIL gate.
    for (;;) {
      if (turn.action && turn.action.kind !== "raiseFaultLog") {
        // Only audited, registered tools can ever run. Anything else is a hallucinated capability.
        rejections.push(`action kind "${turn.action.kind}" is not a registered tool; only raiseFaultLog exists, answer the question instead`);
        if (this.strikes.strike()) return this.handoff(utterance, rejections, regenerated);
        regenerated += 1;
        turn = await this.model.respond({
          utterance, evidenceOpened: this.tools.openedEvidence(),
          priorRejections: rejections, confirmedActionIds: [...this.confirmed],
        });
        continue;
      }
      if (turn.answer) {
        const check = verifyCitations(turn.answer, this.tools.openedEvidence());
        const uncited = requiresCitation(turn.answer, this.tools.openedEvidence());
        if (check.ok && !uncited) break;
        rejections.push(
          uncited ? "answer cites no evidence although evidence was opened"
            : `citations not opened: ${[...check.unopened, ...check.unknown].join(", ")}`,
        );
        if (this.strikes.strike()) {
          return this.handoff(utterance, rejections, regenerated);
        }
        regenerated += 1;
        turn = await this.model.respond({
          utterance,
          evidenceOpened: this.tools.openedEvidence(),
          priorRejections: rejections,
          confirmedActionIds: [...this.confirmed],
        });
        continue;
      }
      break;
    }

    // CONFIRM + ACT: an action executes only with a recorded confirmation.
    let action: TurnResult["action"] = null;
    if (turn.action) {
      const id = this.actionId(turn.action);
      this.pendingActionId = id;
      if (this.confirmed.has(id)) {
        const resultId = this.tools.raiseFaultLog(turn.action.params);
        action = { summary: turn.action.summary, executed: true, resultId };
      } else {
        action = { summary: turn.action.summary, executed: false, resultId: null };
      }
    }

    if (turn.answer) meter.addOutputTokens(Math.ceil(turn.answer.text.length / 4));
    return {
      state: action && !action.executed ? "CONFIRM" : "DONE",
      answerText: turn.answer?.text ?? null,
      citations: turn.answer?.citations ?? [],
      regenerated,
      action,
      handoffSummary: null,
      decision,
      refused: false,
      cost: meter.snapshot(),
    };
  }

  // After the user says "haan", the pending action can execute.
  async executePending(): Promise<string | null> {
    if (!this.pendingActionId || !this.confirmed.has(this.pendingActionId)) return null;
    return this.tools.raiseFaultLog({ pending: this.pendingActionId });
  }

  private handoff(utterance: string, rejections: string[], regenerated: number): TurnResult {
    const tried = this.tools.openedEvidence().map((e) => `${e.id} (${e.kind})`).join(", ");
    const summary = [
      `Human handoff after ${this.strikes.count} rejected answers.`,
      `User asked: ${utterance}`,
      `Evidence opened: ${tried || "none"}`,
      `Rejection reasons: ${rejections.join(" | ")}`,
      `Audit calls made: ${this.tools.audit.length}`,
    ].join("\n");
    return {
      state: "HANDOFF",
      answerText: null,
      citations: [],
      regenerated,
      action: null,
      handoffSummary: summary,
      decision: null,
      refused: false,
      cost: this.meterFactory().snapshot(),
    };
  }
}
