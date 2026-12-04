export type EvidenceKind = "ticket" | "log" | "wiki" | "keyframe";

export interface Evidence {
  id: string;
  kind: EvidenceKind;
  title: string;
  uri: string;
  snippet: string;
  opened: boolean;
}

export interface Answer {
  text: string;
  citations: string[];
}

export interface ActionRequest {
  kind: string;
  summary: string;
  params: Record<string, string>;
}

export interface ModelTurn {
  answer?: Answer;
  action?: ActionRequest;
}

export interface ModelAdapter {
  respond(input: {
    utterance: string;
    evidenceOpened: Evidence[];
    priorRejections: string[];
    confirmedActionIds: string[];
  }): Promise<ModelTurn>;
}

export interface AuditEntry {
  ts: string;
  tool: string;
  args: Record<string, string>;
  resultIds: string[];
}

export interface CostSnapshot {
  elapsedMs: number;
  msToFirstByte: number | null;
  inputTokens: number;
  outputTokens: number;
  audioInputSeconds: number;
  audioOutputSeconds: number;
  estimatedUsd: number;
}
