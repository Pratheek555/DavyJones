export type ChatMessage = {
  id: string;
  author: string;
  text: string;
  sentAt: number;
};
export type Evidence = {
  id: string;
  from: string;
  to: string;
  revisionId: number;
  sourceUrl: string;
  scope: "body" | "page-link" | "snapshot";
  excerpt?: string;
};
export type Cue = {
  id: string;
  shot: "studio" | "board" | "reveal" | "cutaway" | "skeptic" | "verdict";
  speaker: "host" | "skeptic" | "none";
  kind: "question" | "evidence" | "fiction" | "correction";
  text: string;
  evidenceIds: string[];
  startMs: number;
  durationMs: number;
  audioUrl?: string;
};
export type Episode = {
  id: string;
  topics: [string, string];
  headline: string;
  evidence: Evidence[];
  cues: Cue[];
  origin: "sample" | "researched";
  writer: "authored" | "template" | "openai";
};
export type StationSnapshot = {
  sequence: number;
  serverNowMs: number;
  startedAtMs: number;
  state: "playing" | "held" | "standby";
  episode: Episode;
  nextCaseIds: string[];
};
