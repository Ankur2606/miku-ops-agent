import type { CostSnapshot } from "./types.ts";

// Rate card per 1M tokens (USD), aligned with the deck's public preview
// numbers for the Live API. Text rates are a conservative stand-in until
// the real billable meters are wired to the API response.
const RATES = {
  audioInputPerSecond: 3 / 1_000_000 / 25, // ~$3 per 1M audio input tokens, ~25 tokens/s
  audioOutputPerSecond: 12 / 1_000_000 / 25,
  inputPerToken: 0.3 / 1_000_000,
  outputPerToken: 2.5 / 1_000_000,
};

export class CostMeter {
  private t0 = Date.now();
  private firstByteAt: number | null = null;
  private inputTokens = 0;
  private outputTokens = 0;
  private audioIn = 0;
  private audioOut = 0;

  markFirstByte(): void {
    if (this.firstByteAt === null) this.firstByteAt = Date.now();
  }
  addInputTokens(n: number): void {
    this.inputTokens += n;
  }
  addOutputTokens(n: number): void {
    this.outputTokens += n;
  }
  addAudioInputSeconds(s: number): void {
    this.audioIn += s;
  }
  addAudioOutputSeconds(s: number): void {
    this.audioOut += s;
  }
  snapshot(): CostSnapshot {
    const usd =
      this.inputTokens * RATES.inputPerToken +
      this.outputTokens * RATES.outputPerToken +
      this.audioIn * RATES.audioInputPerSecond +
      this.audioOut * RATES.audioOutputPerSecond;
    return {
      elapsedMs: Date.now() - this.t0,
      msToFirstByte: this.firstByteAt === null ? null : this.firstByteAt - this.t0,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      audioInputSeconds: this.audioIn,
      audioOutputSeconds: this.audioOut,
      estimatedUsd: Math.round(usd * 1e6) / 1e6,
    };
  }
}
