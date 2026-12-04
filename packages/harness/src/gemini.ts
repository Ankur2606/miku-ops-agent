import type { ModelAdapter, ModelTurn } from "./types.ts";

// Real model adapter. Calls the Gemini generateContent REST endpoint with a
// JSON-schema response, so the model returns either a grounded answer with
// citations, or an action request. The harness (guardrails.ts, orchestrator.ts)
// is unchanged: it still rejects any citation the model did not open.
//
// Status: written against the public Gemini API shape and unit-tested with a
// mocked fetch. It has NOT been run against a live key yet. Set GEMINI_API_KEY
// (node) or paste a key in the web app (?model=gemini) to try it.

type Input = Parameters<ModelAdapter["respond"]>[0];
type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export interface GeminiOptions {
  apiKey: string;
  model?: string; // default DEFAULT_TEXT_MODEL
  fetchImpl?: FetchLike;
  baseUrl?: string;
}

// gemini-2.5-flash is deprecated: since Dec 1 2026 Google routes it to a
// different model. Pin a current, free-tier model instead (pricing and
// deprecations pages, checked Dec 4 2026).
export const DEFAULT_TEXT_MODEL = "gemini-3.1-flash-lite";
export const TEXT_MODELS = ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"];

const SYSTEM = `You are miku, a voice-first enterprise knowledge and decision agent for India's deskless workforce.
Reply in the user's language (Hinglish stays Hinglish), short enough to be spoken aloud.
Rules:
1. Answer ONLY from the evidence provided. Cite evidence by its exact id. Never cite an id that is not in the evidence list.
2. Only if the user explicitly asks you to log, raise or file a fault, return an action with kind "raiseFaultLog". Questions such as how to rerun or why something failed are answers, never actions. Never claim an action is done; a human must confirm first.
3. If a previous draft was rejected, fix the problem named in the rejection reasons.
Return JSON only.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    answer: {
      type: "OBJECT",
      properties: { text: { type: "STRING" }, citations: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["text", "citations"],
    },
    action: {
      type: "OBJECT",
      properties: {
        kind: { type: "STRING" },
        summary: { type: "STRING" },
        params: { type: "OBJECT", properties: {} },
      },
      required: ["kind", "summary"],
    },
  },
};

export function buildPrompt(input: Input): string {
  const ev = input.evidenceOpened
    .map((e) => `[${e.id}] (${e.kind}) ${e.title}\n${e.snippet}`)
    .join("\n\n");
  const rej = input.priorRejections.length
    ? `\n\nPrevious draft rejected: ${input.priorRejections.join("; ")}`
    : "";
  return `Evidence:\n${ev || "(none)"}\n\nUser: ${input.utterance}${rej}`;
}

export function parseTurn(raw: unknown): ModelTurn {
  const text = (raw as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("Gemini returned no text");
  const obj = JSON.parse(text.replace(/^```json\s*|```$/g, "")) as ModelTurn;
  if (obj.action) {
    return { action: { kind: obj.action.kind, summary: obj.action.summary, params: obj.action.params ?? {} } };
  }
  if (obj.answer) {
    return { answer: { text: obj.answer.text, citations: obj.answer.citations ?? [] } };
  }
  throw new Error("Gemini JSON had neither answer nor action");
}

export class GeminiModel implements ModelAdapter {
  private readonly opts: GeminiOptions;
  constructor(opts: GeminiOptions) {
    if (!opts.apiKey) throw new Error("GeminiModel needs an apiKey");
    this.opts = opts;
  }

  async respond(input: Input): Promise<ModelTurn> {
    const f = (this.opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike));
    const base = this.opts.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    const model = this.opts.model ?? DEFAULT_TEXT_MODEL;
    const init = {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.opts.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: buildPrompt(input) }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.2 },
      }),
    };
    // Timeout per attempt and up to 3 attempts on 429, 5xx or network errors, with backoff.
    let res: Awaited<ReturnType<FetchLike>> | null = null, lastErr: Error | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        res = await f(`${base}/models/${model}:generateContent`, { ...init, signal: AbortSignal.timeout(15000) } as never);
        if (res.ok || (res.status !== 429 && res.status < 500)) break;
        lastErr = new Error(`Gemini HTTP ${res.status}`);
      } catch (e) { lastErr = e as Error; res = null; }
      if (attempt < 3) await new Promise((r) => setTimeout(r, 500 * attempt));
    }
    if (!res) throw lastErr ?? new Error("Gemini request failed");
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return parseTurn(await res.json());
  }
}

// Falls back to the offline model when a call fails, so a demo never dies on
// a network or quota error. The fallback is reported through onFallback.
export class FallbackModel implements ModelAdapter {
  private readonly primary: ModelAdapter;
  private readonly fallback: ModelAdapter;
  private readonly onFallback: (err: Error) => void;
  constructor(primary: ModelAdapter, fallback: ModelAdapter, onFallback: (err: Error) => void = () => {}) {
    this.primary = primary; this.fallback = fallback; this.onFallback = onFallback;
  }
  async respond(input: Input): Promise<ModelTurn> {
    try { return await this.primary.respond(input); }
    catch (e) { this.onFallback(e as Error); return this.fallback.respond(input); }
  }
}
