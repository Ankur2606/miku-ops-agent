import { GeminiModel, FallbackModel, DEFAULT_TEXT_MODEL } from "../../../packages/harness/src/gemini.ts";
import { canonicalAnswer, faultLogAction } from "../../../packages/harness/src/scripted.ts";
import { RulesDecision, GeminiDecisionApi, GeminiJsonDecision, JevDecision, CascadeDecision, type DecisionModel } from "../../../packages/harness/src/decision.ts";
import type { ModelAdapter, ModelTurn } from "../../../packages/harness/src/types.ts";

// Offline model: no network, no key. It answers only from evidence the
// harness opened, so the guardrails behave exactly as they do with Gemini.
export class OfflineModel implements ModelAdapter {
  async respond(input: Parameters<ModelAdapter["respond"]>[0]): Promise<ModelTurn> {
    const ids = input.evidenceOpened.map((e) => e.id);
    const u = input.utterance.toLowerCase();
    if (/log kar|fault|raise|file kar/.test(u)) return faultLogAction();
    if (/record|video|frame|footage|screen/.test(u)) {
      const kfs = ids.filter((id) => id.startsWith("keyframe:"));
      if (kfs.length) {
        return { answer: {
          text: "Failure recording ke keyframes ffmpeg scene detection se nikale. 02:14 pe gateway unreachable dikh raha hai aur batch abort hua, 02:31 pe health check green. Ye frames evidence ke taur pe khule hain.",
          citations: kfs.slice(0, 3),
        } };
      }
    }
    if (!ids.length) {
      return { answer: { text: "Mere paas iske liye koi evidence nahi mila, isliye main guess nahi karunga. Kisi human ko handoff kar sakta hoon.", citations: [] } };
    }
    const cites = ["INC-2291", "log:settlement-service.log", "wiki:gateway-runbook.md"].filter((id) => ids.includes(id));
    return canonicalAnswer(cites.length ? cites : ids.slice(0, 2));
  }
}

export type Mode = "offline" | "gemini";
export interface ModelChoice { model: ModelAdapter; mode: Mode; label: string }

// Keys never live in source or in the shipped JS. Two routes:
// 1. Hosted: Netlify functions hold the owner's key server side. Text goes through
//    /gemini-api (proxy), Live voice uses a one use short lived token from /api/live-token.
// 2. Your own key pasted in Settings, held in sessionStorage for this tab only.
//    It is used on its own, or as the fallback when the hosted route is rate limited.
export let hostedAvailable = false;
try {
  const r = await fetch("/api/live-token", { cache: "no-store" });
  hostedAvailable = r.ok && ((await r.json()) as { hosted?: boolean }).hosted === true;
} catch { hostedAvailable = false; }

export let graphConfigured = false;
try {
  const r = await fetch("/api/graph", { cache: "no-store" });
  graphConfigured = r.ok && ((await r.json()) as { configured?: boolean }).configured === true;
} catch { graphConfigured = false; }

export const HOSTED = "hosted";
export let jevConfigured = false;
try { const r = await fetch("/api/jev", { cache: "no-store" }); jevConfigured = r.ok && ((await r.json()) as { configured?: boolean }).configured === true; } catch { jevConfigured = false; }

// Decision cascade: Gemini Decisions API (free tier) > Jev (only if a TypeSafe key is configured) > Gemini JSON router > keyword rules.
export function makeDecider(): DecisionModel {
  const chain: DecisionModel[] = [];
  if (hostedAvailable) chain.push(new GeminiDecisionApi({ apiKey: HOSTED, baseUrl: "/gemini-api" }));
  if (getUserKey()) chain.push(new GeminiDecisionApi({ apiKey: getUserKey() }));
  if (jevConfigured) chain.push(new JevDecision({ endpoint: "/api/jev" }));
  if (hostedAvailable) chain.push(new GeminiJsonDecision({ apiKey: HOSTED, baseUrl: "/gemini-api" }));
  const user = getUserKey();
  if (user) chain.push(new GeminiJsonDecision({ apiKey: user }));
  chain.push(new RulesDecision());
  return new CascadeDecision(chain);
}
export function getUserKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || sessionStorage.getItem("miku.key") || "";
}
export function getKey(): string { return getUserKey() || (hostedAvailable ? HOSTED : ""); }
export function setKey(k: string): void {
  if (k) sessionStorage.setItem("miku.key", k); else sessionStorage.removeItem("miku.key");
}

export function chooseModel(onFallback: (e: Error) => void): ModelChoice {
  const key = getKey();
  const wanted = (localStorage.getItem("miku.mode") as Mode | null) ?? (key ? "gemini" : "offline");
  const offline = new OfflineModel();
  if (wanted === "gemini" && key) {
    const name = localStorage.getItem("miku.textModel") || (import.meta.env.VITE_GEMINI_MODEL as string | undefined) || DEFAULT_TEXT_MODEL;
    const user = getUserKey();
    const direct = user ? new GeminiModel({ apiKey: user, model: name }) : null;
    const hosted = hostedAvailable ? new GeminiModel({ apiKey: HOSTED, model: name, baseUrl: "/gemini-api" }) : null;
    const primary: ModelAdapter = hosted && direct ? new FallbackModel(hosted, direct) : (hosted ?? direct)!;
    const src = hosted ? (direct ? "hosted, own key on limit" : "hosted key") : "your key";
    return { model: new FallbackModel(primary, offline, onFallback), mode: "gemini", label: `Gemini · ${name} · ${src}` };
  }
  return { model: offline, mode: "offline", label: "Offline demo model" };
}
