import type { Cue, Evidence } from "../shared/types";
import type { Editorial, QueueItem, Snapshot, ViewEpisode } from "./playback";

export type NormalizedEditorial = {
  score?: number;
  format?: string;
  pitches: string[];
  reason?: string;
};

export type ScoreMeta = {
  display: string;
  percent: number;
  tier: "strong" | "solid" | "borderline" | "low" | "unscored";
  label: string;
  raw?: string;
};

export type ShotKind = Cue["shot"];

export const PIPELINE_STAGES = [
  "proposed",
  "researching",
  "writing",
  "validating",
  "synthesizing",
  "ready",
] as const;

export const ACTIVE_QUEUE_STATES = new Set<string>(PIPELINE_STAGES);

export const SHOT_LABELS: Record<ShotKind, string> = {
  studio: "Tonight’s case",
  board: "The evidence",
  reveal: "Link found",
  cutaway: "Fictional theory",
  skeptic: "The skeptic",
  verdict: "The verdict",
};

export const SHOT_SHORT: Record<ShotKind, string> = {
  studio: "Studio",
  board: "Board",
  reveal: "Reveal",
  cutaway: "Theory",
  skeptic: "Skeptic",
  verdict: "Verdict",
};

export function safeLabel(e: { topics?: readonly string[] } | undefined): string {
  if (!e?.topics?.length) return "Untitled case";
  const parts = e.topics.map((t) => (typeof t === "string" ? t.trim() : "")).filter(Boolean);
  return parts.length ? parts.join(" × ") : "Untitled case";
}

export function normalizeEditorial(
  raw: Partial<Editorial> | null | undefined,
): NormalizedEditorial | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const score =
    typeof raw.score === "number" && Number.isFinite(raw.score)
      ? raw.score
      : undefined;
  const format =
    typeof raw.format === "string" && raw.format.trim()
      ? raw.format.trim()
      : undefined;
  const pitches = Array.isArray(raw.pitches)
    ? raw.pitches
        .filter((p): p is string => typeof p === "string")
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  const reason =
    typeof raw.reason === "string" && raw.reason.trim()
      ? raw.reason.trim()
      : undefined;
  if (score === undefined && !format && !pitches.length && !reason) {
    return undefined;
  }
  return { score, format, pitches, reason };
}

export function resolveQueueEditorial(
  item: QueueItem,
  snap: Snapshot,
): { editorial?: NormalizedEditorial; source: "queue" | "episode" | "none" } {
  const fromQueue = normalizeEditorial(item.editorial);
  if (fromQueue) return { editorial: fromQueue, source: "queue" };
  const match = [snap.episode, ...(snap.next ?? []), ...(snap.history ?? [])].find(
    (ep) => ep?.id === item.id,
  );
  const fromEp = normalizeEditorial(match?.editorial);
  if (fromEp) return { editorial: fromEp, source: "episode" };
  return { source: "none" };
}

export function scoreMeta(score: number | undefined): ScoreMeta {
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return {
      display: "—",
      percent: 0,
      tier: "unscored",
      label: "Unscored",
    };
  }
  const raw = String(score);
  let percent = 0;
  let display = raw;
  if (score < 0) {
    percent = 0;
    display = raw;
  } else if (score === 0) {
    percent = 0;
    display = "0";
  } else if (score < 1) {
    percent = score * 100;
    display = `${Math.round(percent)}%`;
  } else if (score <= 10) {
    percent = score * 10;
    display = `${Number.isInteger(score) ? score : score.toFixed(1)}/10`;
  } else {
    percent = Math.min(100, score);
    display = `${Math.round(score)}/100`;
  }
  const clamped = Math.max(0, Math.min(100, percent));
  const tier =
    clamped >= 80
      ? "strong"
      : clamped >= 60
        ? "solid"
        : clamped >= 40
          ? "borderline"
          : "low";
  const label =
    tier === "strong"
      ? "Strong"
      : tier === "solid"
        ? "Air-ready"
        : tier === "borderline"
          ? "Borderline"
          : "Weak";
  return { display, percent: clamped, tier, label, raw };
}

export function formatLabel(format: string | undefined): string {
  if (!format) return "Standard";
  return format
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatClock(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return new Date(safe).toISOString().slice(14, 19);
}

export function pipelineStageIndex(state: string): number {
  return (PIPELINE_STAGES as readonly string[]).indexOf(state);
}

export function episodeDuration(e: { cues?: Cue[] } | undefined): number {
  if (!e?.cues?.length) return 0;
  return e.cues.reduce(
    (t, c) =>
      Math.max(
        t,
        (Number.isFinite(c.startMs) ? c.startMs : 0) +
          (Number.isFinite(c.durationMs) ? c.durationMs : 0),
      ),
    0,
  );
}

export type CueBeatInfo = {
  cueIndex: number;
  totalCues: number;
  shotIndex: number;
  shotTotal: number;
  isRepeat: boolean;
  shotCounts: Partial<Record<ShotKind, number>>;
  revealedEdgeIds: Set<string>;
  activeEdgeIds: Set<string>;
};

export function getCueBeatInfo(
  e: ViewEpisode | undefined,
  c: Cue | undefined,
): CueBeatInfo {
  const cues = e?.cues ?? [];
  const evidence = e?.evidence ?? [];
  const shotCounts: Partial<Record<ShotKind, number>> = {};
  for (const cue of cues) {
    shotCounts[cue.shot] = (shotCounts[cue.shot] ?? 0) + 1;
  }
  const cueIndex = c ? cues.findIndex((x) => x.id === c.id) : -1;
  const totalCues = cues.length;
  let shotIndex = 1;
  const shotTotal = c ? (shotCounts[c.shot] ?? 1) : 1;
  if (c && cueIndex >= 0) {
    shotIndex = 0;
    for (let i = 0; i <= cueIndex; i++) {
      if (cues[i]?.shot === c.shot) shotIndex++;
    }
  }
  const isRepeat =
    cueIndex > 0 && c !== undefined && cues[cueIndex - 1]?.shot === c.shot;

  const revealedEdgeIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const allEdgeIds = evidence.map((edge) => edge.id);

  if (c) {
    if (c.shot === "verdict" || c.shot === "cutaway") {
      for (const id of allEdgeIds) revealedEdgeIds.add(id);
    } else if (c.shot === "reveal") {
      let sawExplicit = false;
      const limit = cueIndex >= 0 ? cueIndex : cues.length - 1;
      for (let i = 0; i <= limit; i++) {
        const cue = cues[i];
        if (cue?.shot !== "reveal") continue;
        if (cue.evidenceIds?.length) {
          for (const id of cue.evidenceIds) {
            if (allEdgeIds.includes(id)) {
              revealedEdgeIds.add(id);
              sawExplicit = true;
            }
          }
        }
      }
      if (!sawExplicit || (!c.evidenceIds?.length && allEdgeIds.length)) {
        for (const id of allEdgeIds) revealedEdgeIds.add(id);
      }
      if (c.evidenceIds?.length) {
        for (const id of c.evidenceIds) {
          if (allEdgeIds.includes(id)) activeEdgeIds.add(id);
        }
      } else {
        for (const id of allEdgeIds) activeEdgeIds.add(id);
      }
    }
  }

  return {
    cueIndex: Math.max(0, cueIndex),
    totalCues,
    shotIndex,
    shotTotal,
    isRepeat,
    shotCounts,
    revealedEdgeIds,
    activeEdgeIds,
  };
}

export type BoardChain = {
  nodes: string[];
  edges: (Evidence | undefined)[];
};

export function buildBoardChain(e: ViewEpisode): BoardChain {
  const topics = e.topics ?? [];
  const evidence = e.evidence ?? [];
  if (!evidence.length) {
    const nodes = topics.filter((t) => typeof t === "string" && t.trim());
    return {
      nodes: nodes.length ? nodes : ["Topic A", "Topic B"],
      edges: [],
    };
  }
  const nodes: string[] = [topics[0] ?? evidence[0]!.from];
  const edges: (Evidence | undefined)[] = [];
  for (const edge of evidence) {
    const prev = nodes.at(-1);
    const next = edge.from === prev ? edge.to : edge.from;
    nodes.push(next);
    edges.push(edge);
  }
  return { nodes, edges };
}

export function isNodeRevealed(
  index: number,
  chain: BoardChain,
  mode: "hidden" | "progressive" | "all",
  revealedEdgeIds: Set<string>,
): boolean {
  if (mode === "all") return true;
  if (index === 0 || index === chain.nodes.length - 1) return true;
  if (mode === "hidden") return false;
  const leftEdge = chain.edges[index - 1];
  const rightEdge = chain.edges[index];
  if (leftEdge && revealedEdgeIds.has(leftEdge.id)) return true;
  if (rightEdge && revealedEdgeIds.has(rightEdge.id)) return true;
  return false;
}
