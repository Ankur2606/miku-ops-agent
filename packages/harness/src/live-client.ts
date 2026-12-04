import type { DecisionModel } from "./decision.ts";
import { LiveToolHandler, LIVE_SYSTEM, LIVE_TOOL_DECLARATIONS, type LiveEvent, type LiveState } from "./live-tools.ts";

// Gemini Live API client over the documented raw WebSocket protocol
// (BidiGenerateContent). Works with the browser or Node 22 global WebSocket.
// Audio in: 16 kHz 16 bit PCM. Audio out: 24 kHz 16 bit PCM.

export const LIVE_MODELS = ["gemini-3.8-live", "gemini-4-live"];
export const DEFAULT_LIVE_MODEL = "gemini-3.8-live";
const CONSTRAINED = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const ENDPOINT = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
const CONFIRM = /\b(haan|han|haa|yes|yep|kar do|karo|theek hai|ok|okay|confirm)\b/i;

export interface LiveHooks {
  onAudio?: (pcm24k: Uint8Array) => void;
  onInterrupted?: () => void;
  onTranscript?: (role: "user" | "miku", text: string) => void;
  onEvent?: (e: LiveEvent) => void;
  onExecuted?: (resultId: string) => void;
  onTurnComplete?: () => void;
  onDecision?: (route: string, injection: number) => void;
  onUsage?: (totalTokens: number) => void;
  onToolCall?: (name: string, args: Record<string, unknown>) => void;
  onClose?: (reason: string) => void;
}

export interface LiveOptions { apiKey?: string; accessToken?: string; model?: string; voice?: string }

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class LiveClient {
  private ws: WebSocket | null = null;
  private inputBuf = "";
  private outBuf = "";
  private evaluatedInput = false;
  private turnOpen = false;
  private readonly opts: LiveOptions;
  private readonly handler: LiveToolHandler;
  private readonly hooks: LiveHooks;
  decider: DecisionModel | null = null;
  // Optional server side tool execution (ADK FunctionTools behind /api/live-tool). Null result means fall back to local.
  remote: ((name: string, args: Record<string, unknown>, state: LiveState) => Promise<{ response: Record<string, unknown>; event: LiveEvent; state: LiveState } | null>) | null = null;
  // ask_agent: complex questions go to the server side ADK agent. Resolves to its verified result or null.
  askAgent: ((question: string) => Promise<{ text?: string | null; citations?: string[]; handoff?: boolean; summary?: string; refused?: string } | null>) | null = null;
  onRemote: ((ok: boolean) => void) | null = null;
  private decisionFor: Promise<void> | null = null;
  firstAudioAt: number | null = null;
  lastInputAt = 0;

  constructor(opts: LiveOptions, handler: LiveToolHandler, hooks: LiveHooks = {}) {
    this.opts = opts; this.handler = handler; this.hooks = hooks;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.opts.accessToken ? `${CONSTRAINED}?access_token=${encodeURIComponent(this.opts.accessToken)}` : `${ENDPOINT}?key=${encodeURIComponent(this.opts.apiKey ?? "")}`);
      this.ws = ws;
      let ready = false;
      ws.onopen = () => {
        ws.send(JSON.stringify({
          setup: {
            model: `models/${this.opts.model ?? DEFAULT_LIVE_MODEL}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.opts.voice ?? "Kore" } } },
            },
            systemInstruction: { parts: [{ text: LIVE_SYSTEM }] },
            tools: [{ functionDeclarations: LIVE_TOOL_DECLARATIONS }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        }));
      };
      ws.onmessage = async (ev: MessageEvent) => {
        const raw = typeof ev.data === "string" ? ev.data : ev.data instanceof Blob ? await ev.data.text() : new TextDecoder().decode(ev.data as ArrayBuffer);
        let msg: any;
        try { msg = JSON.parse(raw); } catch { return; }
        if (msg.setupComplete && !ready) { ready = true; resolve(); return; }
        this.onMessage(msg);
      };
      ws.onerror = () => { if (!ready) reject(new Error("Live API connection error")); };
      ws.onclose = (e: CloseEvent) => {
        if (!ready) reject(new Error(`Live API closed: ${e.code} ${e.reason}`.trim()));
        this.hooks.onClose?.(`${e.code} ${e.reason}`.trim());
      };
    });
  }

  private onMessage(msg: any): void {
    if (msg.usageMetadata?.totalTokenCount) this.hooks.onUsage?.(msg.usageMetadata.totalTokenCount);
    const sc = msg.serverContent;
    if (sc?.inputTranscription?.text) {
      if (!this.turnOpen) { this.turnOpen = true; this.inputBuf = ""; this.outBuf = ""; this.evaluatedInput = false; this.handler.newTurn(""); }
      this.inputBuf += sc.inputTranscription.text;
      this.lastInputAt = Date.now();
      this.hooks.onTranscript?.("user", this.inputBuf);
    }
    const responding = sc?.modelTurn || msg.toolCall || sc?.outputTranscription;
    if (responding && this.inputBuf && !this.evaluatedInput) {
      this.evaluatedInput = true;
      // The confirm gate listens to the USER's words, never the model's.
      if (this.handler.pendingAction && CONFIRM.test(this.inputBuf)) this.executePending();
    }
    if (sc?.interrupted) { this.outBuf = ""; this.turnOpen = false; this.hooks.onInterrupted?.(); }
    if (sc?.outputTranscription?.text) { this.outBuf += sc.outputTranscription.text; this.hooks.onTranscript?.("miku", this.outBuf); }
    for (const p of sc?.modelTurn?.parts ?? []) {
      if (p.inlineData?.data) {
        if (this.firstAudioAt === null) this.firstAudioAt = Date.now();
        this.hooks.onAudio?.(b64ToBytes(p.inlineData.data));
      }
    }
    if (msg.toolCall?.functionCalls) void this.runTools(msg.toolCall.functionCalls);
    if (sc?.turnComplete) {
      this.turnOpen = false;
      this.decisionFor = null;
      this.outBuf = "";
      this.hooks.onTurnComplete?.();
    }
  }

  // The router decides once per user turn, before any tool runs. On error or a 4 s timeout the tools run ungated.
  private async runTools(calls: any[]): Promise<void> {
    if (this.decider && !this.decisionFor && this.inputBuf) {
      const text = this.inputBuf;
      this.decisionFor = (async () => {
        try {
          const d = await Promise.race([this.decider!.decide(text), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
          this.handler.setDecision(d ? { route: d.route, injection: d.injection } : null);
          if (d) this.hooks.onDecision?.(d.route, d.injection);
        } catch { this.handler.setDecision(null); }
      })();
    }
    if (this.decisionFor) await this.decisionFor;
    const responses: Array<{ id: string; name: string; response: Record<string, unknown> }> = [];
    for (const fc of calls as any[]) {
      this.hooks.onToolCall?.(fc.name, fc.args ?? {});
      let out: { response: Record<string, unknown>; event: LiveEvent } | null = null;
      if (fc.name === "ask_agent") {
        out = this.handler.gateCheck("ask_agent");
        if (!out) {
          let r = null;
          try { r = this.askAgent ? await this.askAgent(String(fc.args?.question ?? "")) : null; } catch { r = null; }
          out = r ? this.handler.acceptAgentAnswer(r) : { response: { status: "unavailable", instruction: "The agent is unavailable. Use search_evidence and open_evidence yourself." }, event: { type: "none" } };
        }
      } else if (this.remote) {
        try {
          const r = await this.remote(fc.name, fc.args ?? {}, this.handler.exportState());
          if (r) { this.handler.importState(r.state); if (r.event.type === "action") this.handler.pendingAction = { summary: r.event.summary, params: r.event.params }; out = r; this.onRemote?.(true); }
        } catch { out = null; }
        if (!out) this.onRemote?.(false);
      }
      if (!out) out = this.handler.handle(fc.name, fc.args ?? {});
      if (out.event.type !== "none") this.hooks.onEvent?.(out.event);
      responses.push({ id: fc.id, name: fc.name, response: out.response });
    }
    this.ws?.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
  }

  // Also callable from the on screen Haan button.
  executePending(): string | null {
    const id = this.handler.confirmPending();
    if (id) {
      this.hooks.onExecuted?.(id);
      this.sendText(`[harness] The user confirmed. The fault was logged as ${id}. Tell the user briefly it is done.`, false);
    }
    return id;
  }

  sendText(text: string, isUser = true): void {
    if (isUser) { this.handler.newTurn(text); this.firstAudioAt = null; this.lastInputAt = Date.now(); this.inputBuf = text; this.evaluatedInput = true; this.turnOpen = false; this.decisionFor = null;
      if (this.handler.pendingAction && CONFIRM.test(text)) { this.executePending(); return; } }
    this.ws?.send(JSON.stringify({ realtimeInput: { text } }));
  }

  sendAudio(pcm16k: Uint8Array): void {
    let s = "";
    for (let i = 0; i < pcm16k.length; i++) s += String.fromCharCode(pcm16k[i]);
    this.ws?.send(JSON.stringify({ realtimeInput: { audio: { data: btoa(s), mimeType: "audio/pcm;rate=16000" } } }));
  }

  close(): void { this.ws?.close(); this.ws = null; }
}
