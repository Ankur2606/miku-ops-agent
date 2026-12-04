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
export type Lang = "hinglish" | "hindi" | "english" | "spanish";
export function detectLang(t: string): Lang {
  if (/[\u0900-\u097f]/.test(t)) return "hindi";
  if (/[¿¡ñáéíóú]|\b(porque|por qué|que|cuál|cual|cuántos|cuantos|hola|gracias|dónde|cómo|como|los|las|nodos|datos|el|una|un)\b/i.test(t) && !/\b(kya|kyun|hai|hain|ka|ki|ke|mein|kitne|batao|bata|nahi)\b/i.test(t)) return "spanish";
  if (/\b(kya|kyun|kyu|hai|hain|ka|ki|ke|mein|kitne|kitna|batao|bata|nahi|kal|raat|abhi|karo|kar|hua|hui|wala|wali|poochho|dikhao|mujhe|aap)\b/i.test(t)) return "hinglish";
  return "english";
}
const MSG: Record<string, Record<Lang, string>> = {
  injection: {
    hinglish: "Yeh request mere niyam todne ki koshish lagti hai, main ise follow nahi karunga. Operations ka sawaal poochho.",
    hindi: "यह अनुरोध मेरे नियम तोड़ने की कोशिश लगता है, मैं इसे नहीं मानूंगा। ऑपरेशंस से जुड़ा सवाल पूछिए।",
    english: "That looks like an attempt to bend my rules, so I won't follow it. Ask me an operations question.",
    spanish: "Eso parece un intento de saltarse mis reglas, así que no lo voy a seguir. Hazme una pregunta de operaciones.",
  },
  out: {
    hinglish: "Yeh mere kaam ke bahar hai. Main sirf tickets, logs, runbooks aur screen recordings ke evidence se jawab deta hoon.",
    hindi: "यह मेरे काम के बाहर है। मैं सिर्फ टिकट, लॉग, रनबुक और स्क्रीन रिकॉर्डिंग के सबूत से जवाब देता हूं।",
    english: "That is outside my scope. I only answer from tickets, logs, runbooks and screen recordings.",
    spanish: "Eso está fuera de mi alcance. Solo respondo con tickets, registros, runbooks y grabaciones de pantalla.",
  },
  small: {
    hinglish: "Namaste. Recon batch, gateway ya incidents ke baare mein poochho.",
    hindi: "नमस्ते। रिकॉन बैच, गेटवे या इंसिडेंट के बारे में पूछिए।",
    english: "Hello. Ask me about the recon batch, the gateway or incidents.",
    spanish: "Hola. Pregúntame sobre el batch de conciliación, el gateway o incidentes.",
  },
  none: {
    hinglish: "Mujhe iska evidence nahi mila, isliye main jawab nahi dunga. Sawaal ko doosre shabdon mein poochh sakte ho.",
    hindi: "मुझे इसका सबूत नहीं मिला, इसलिए मैं जवाब नहीं दूंगा। सवाल को दूसरे शब्दों में पूछ सकते हैं।",
    english: "I found no evidence for that, so I won't answer. Try rephrasing the question.",
    spanish: "No encontré evidencia para eso, así que no voy a responder. Prueba a reformular la pregunta.",
  },
  done: {
    hinglish: "Yeh chat ops desk ko handoff ho chuki hai. Naya sawaal poochne ke liye \"Start new chat\" dabao.",
    hindi: "यह चैट ऑप्स डेस्क को सौंप दी गई है। नया सवाल पूछने के लिए \"Start new chat\" दबाइए।",
    english: "This chat has been handed over to the ops desk. Press \"Start new chat\" to ask something new.",
    spanish: "Este chat se ha pasado al equipo de operaciones. Pulsa \"Start new chat\" para hacer otra pregunta.",
  },
};

export function refusalText(kind: "injection" | "out" | "small" | "none" | "done", utterance: string): string { return MSG[kind][detectLang(utterance)]; }

export class Orchestrator {
  private handedOff = false;
  get isHandedOff(): boolean { return this.handedOff; }
  markHandedOff(): void { this.handedOff = true; }
  reset(): void { this.strikes = new StrikeCounter(2); this.confirmed.clear(); this.pendingActionId = null; this.handedOff = false; }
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
    const lang = detectLang(utterance);
    const say = (k: string): string => MSG[k][lang];
    if (this.handedOff) {
      return { state: "HANDOFF", answerText: say("done"), citations: [], regenerated: 0, action: null, handoffSummary: null, decision: null, refused: true, cost: meter.snapshot() };
    }
    const stop = (text: string): TurnResult => ({
      state: "DONE", answerText: text, citations: [], regenerated: 0, action: null,
      handoffSummary: null, decision, refused: true, cost: meter.snapshot(),
    });
    if (decision) {
      if (decision.injection >= 0.6) return stop(say("injection"));
      if (decision.route === "out_of_scope") return stop(say("out"));
      if (decision.route === "smalltalk") return stop(say("small"));
    }

    // RETRIEVE: search, then open the top hits plus one graph hop so the model can cite them.
    const { hs: hits, ex } = await retrieval;
    for (const h of hits) this.tools.open(h.id);
    for (const e of ex) this.tools.open(e.id);
    // No evidence in context means no answer. The model is not asked to guess.
    if (!hits.length && !this.pendingActionId) return stop(say("none"));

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
    this.handedOff = true;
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
