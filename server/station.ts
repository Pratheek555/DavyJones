import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { makeEpisode, samples } from "../shared/episodes.js";
import {
  CHAT_HISTORY_LIMIT,
  type AgentMessage,
  type ChatMessage,
  type Editorial,
  type Episode,
  type Evidence,
  type StationSnapshot,
} from "../shared/types.js";
import {
  challenge,
  chooseDraft,
  objectives,
  memorySchema,
  memoryLimit,
  roles,
  type Memory,
  type Role,
  type Work,
} from "./agents.js";
import { openingDebate } from "./opener.js";
import { EditFeed } from "./feed.js";
import { produce as produceEditorial, scoutDomain } from "./newsroom.js";
import { safeTitle, safeTopics, titleKey, Wiki } from "./wiki.js";

type QueueState =
  | "proposed"
  | "researching"
  | "writing"
  | "validating"
  | "synthesizing"
  | "ready"
  | "playing"
  | "archived"
  | "failed"
  | "rejected";
type Item = {
  id: string;
  topics: [string, string];
  votes: number;
  state: QueueState;
  error?: string;
  episode?: Episode;
  editorial?: Editorial;
  automatic?: boolean;
  work?: Work;
};
type Checkpoint = {
  sequence: number;
  episode: Episode;
  sampleIndex: number;
  startedAtMs: number;
  heldMs: number;
  state: StationSnapshot["state"];
  playingItem?: string;
  queue: Item[];
  history: Episode[];
  attemptedPairs?: string[];
  memory?: Partial<Record<Role, Memory[]>>;
  retryAt?: number;
  failures?: number;
  lastError?: string;
};

const standby: Episode = {
  id: "ident",
  topics: ["Davy Jones", "Station ident"],
  headline: "Station standby",
  origin: "sample",
  writer: "authored",
  evidence: [],
  cues: [
    {
      id: "ident",
      shot: "studio",
      speaker: "none",
      kind: "correction",
      text: "Davy Jones is on standby.",
      startMs: 0,
      durationMs: 60000,
      evidenceIds: [],
    },
  ],
};
const pairKey = (topics: [string, string]) =>
  JSON.stringify(topics.map(titleKey).sort());
const AGENT_HISTORY_LIMIT = 200;

function editorialDecision(episode: Episode) {
  const decision = episode.editorial;
  if (!decision)
    return `Prepare the ${episode.cues.length}-cue script for ${episode.topics.join(" × ")}.`;
  return [decision.reason, decision.pitches[0]].filter(Boolean).join("\n");
}

function scriptReview(episode: Episode) {
  const line = episode.cues?.find((cue) => cue.shot === "cutaway")?.text;
  return [`Check timing and evidence for ${episode.topics.join(" × ")}.`, line]
    .filter(Boolean)
    .join("\n");
}

function buildWalkthrough() {
  const sample = samples[0]!;
  const draft = produceEditorial(sample);
  if (!draft || !verifyEpisode(draft, sample)) return;
  const title = sample.topics.join(" × ");
  return {
    title,
    steps: [
      {
        from: "Scout",
        to: "Researcher",
        message: `Start with the archived pair ${title} and look for a shared link.`,
      },
      {
        from: "Researcher",
        to: "Showrunner",
        message: sample.evidence
          .map((edge) => `${edge.from} → ${edge.to}`)
          .join("\n"),
      },
      { from: "Showrunner", to: "Skeptic", message: editorialDecision(draft) },
      {
        from: "Skeptic",
        to: "Director",
        message:
          challenge(draft, []) ??
          "Pitch reviewed. Check the format against the lineup.",
      },
      {
        from: "Director",
        to: "Editor",
        message:
          "No competing cases in this example. Select the strongest draft.",
      },
      { from: "Editor", to: "Writer", message: draft.editorial!.pitches[0]! },
      { from: "Writer", to: "Verifier", message: scriptReview(draft) },
      {
        from: "Verifier",
        to: "Director",
        message: `The example passed timing and evidence ID checks. ${draft.cues.length} cues, ${Math.round(duration(draft) / 1000)}s. It stays out of the live queue.`,
      },
    ],
  };
}

let walkthrough: ReturnType<typeof buildWalkthrough>;
const active = (item: Item) =>
  !["archived", "rejected", "failed"].includes(item.state);
export const duration = (episode: Episode) =>
  Math.max(1, ...episode.cues.map((cue) => cue.startMs + cue.durationMs));

const editorialSchema = z.object({
  score: z.number().finite(),
  format: z.string(),
  pitches: z.array(z.string()),
  reason: z.string(),
});

const episodeSchema = z.object({
  id: z.string(),
  topics: z.tuple([z.string(), z.string()]),
  headline: z.string(),
  origin: z.enum(["sample", "researched"]),
  writer: z.enum(["authored", "template", "openai"]),
  editorial: editorialSchema.optional(),
  evidence: z.array(
    z.object({
      id: z.string(),
      from: z.string(),
      to: z.string(),
      revisionId: z.number().int().positive(),
      sourceUrl: z.url(),
      scope: z.enum(["body", "page-link", "snapshot"]),
      excerpt: z.string().optional(),
    }),
  ),
  cues: z
    .array(
      z.object({
        id: z.string(),
        shot: z.enum([
          "studio",
          "board",
          "reveal",
          "cutaway",
          "skeptic",
          "verdict",
        ]),
        speaker: z.enum(["host", "skeptic", "none"]),
        kind: z.enum(["question", "evidence", "fiction", "correction"]),
        text: z.string().max(400),
        evidenceIds: z.array(z.string()),
        startMs: z.number().nonnegative(),
        durationMs: z.number().positive(),
        audioUrl: z.string().optional(),
      }),
    )
    .min(1),
});

function validWork(work: Work, id: string) {
  const assignment = work.assignment;
  if (
    !assignment ||
    !roles.includes(assignment.role) ||
    typeof assignment.message !== "string" ||
    typeof assignment.from !== "string" ||
    !Number.isFinite(assignment.at)
  )
    return false;
  for (const ep of [
    work.template,
    work.draft,
    work.prepared,
    work.original,
    work.cleared,
  ]) {
    if (ep && (ep.id !== id || !episodeSchema.safeParse(ep).success))
      return false;
  }
  if (assignment.role === "Scout" || assignment.role === "Researcher")
    return true;
  if (!work.template) return false;
  if (
    work.cleared &&
    (assignment.role !== "Director" ||
      !verifyEpisode(work.cleared, work.template))
  )
    return false;
  return (
    assignment.role === "Showrunner" ||
    assignment.role === "Editor" ||
    !!work.draft
  );
}

function verifyEpisode(
  candidate: unknown,
  template: Episode,
  fallbackEditorial?: Editorial,
): Episode | null {
  const parsed = episodeSchema.safeParse(candidate);
  if (!parsed.success) return null;
  const ids = new Set(template.evidence.map((edge) => edge.id));
  const cuesValid =
    parsed.data.cues.every(
      (cue, index, cues) =>
        cue.evidenceIds.every((id) => ids.has(id)) &&
        (index === 0
          ? cue.startMs === 0
          : cue.startMs >=
            cues[index - 1]!.startMs + cues[index - 1]!.durationMs),
    ) && duration(parsed.data) <= 120_000;
  if (!cuesValid) return null;
  const editorial = parsed.data.editorial ?? fallbackEditorial;
  return {
    ...template,
    headline: parsed.data.headline,
    writer: parsed.data.writer,
    cues: parsed.data.cues,
    ...(editorial ? { editorial } : {}),
  };
}

function researchedEpisode(
  id: string,
  topics: [string, string],
  evidence: Evidence[],
) {
  const episode = makeEpisode(id, topics, evidence);
  const [left, right] = topics;
  const last = evidence.at(-1)!;
  const first = evidence[0]!;
  const common =
    evidence.length === 2 &&
    first.from === left &&
    last.from === right &&
    first.to === last.to;
  const describe = (edge: Evidence) =>
    `${edge.to} is linked from ${edge.from}.`;
  const reveal = episode.cues.find((cue) => cue.shot === "reveal")!;
  const board = episode.cues.find((cue) => cue.shot === "board")!;
  const verdict = episode.cues.find((cue) => cue.shot === "verdict")!;
  episode.headline = `${left} × ${right}`;
  board.text = `Start with ${left}. We checked the Wikipedia links between it and ${right}.`;
  reveal.text = common
    ? `${first.to}. Both Wikipedia pages link there.`
    : evidence.slice(0, 2).map(describe).join(" ");
  if (reveal.text.length > 400 || evidence.length > 2)
    reveal.text = describe(first);
  if (evidence.length > 2) {
    reveal.evidenceIds = [first.id];
    const extra = evidence.slice(1).map((edge) => ({
      ...reveal,
      id: `reveal-${edge.id}`,
      text: describe(edge),
      evidenceIds: [edge.id],
    }));
    episode.cues.splice(episode.cues.indexOf(reveal) + 1, 0, ...extra);
    for (const cue of [reveal, ...extra]) cue.durationMs = 6500;
    let offset = 0;
    for (const cue of episode.cues) {
      cue.startMs = offset;
      offset += cue.durationMs;
    }
  }
  const theory = episode.cues.find((cue) => cue.kind === "fiction")!;
  theory.text = theory.text.replace(
    /^Our theory\? Our theory\? /,
    "Our theory? ",
  );
  verdict.text = `${["One real link", "Two real links", "Three real links", "Four real links"][evidence.length - 1]}. Zero evidence for that theory. What should we investigate next?`;
  return episode;
}

export class StationError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type StationQueueView = {
  automatic?: boolean;
  agent?: Role;
  airAt?: number;
  id: string;
  topics: [string, string];
  votes: number;
  state: QueueState;
  error?: string;
  voted: boolean;
  editorial?: Editorial;
};

export type StationOptions = {
  path: string;
  database?: StationDatabase;
  backgroundTask?: (task: Promise<void>) => void;
  wikiUserAgent?: string;
  now?: () => number;
  live?: boolean;
  demo?: boolean;
  fetch?: typeof fetch;
  prepare?: (
    episode: Episode,
    report: (
      from: string,
      to: string,
      message: string,
      creative?: boolean,
    ) => void,
    recentLines: string[],
    signal: AbortSignal,
    houseScript: boolean,
  ) => Promise<Episode>;
  produce?: (
    episode: Episode,
    recent: Episode[],
    excludeFormat?: string,
    recentFormats?: string[],
  ) => Episode | null;
  concurrency?: number;
  bufferSize?: number;
};

export type StationDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    get: (
      ...params: (string | number)[]
    ) => Record<string, unknown> | undefined;
    all: (...params: (string | number)[]) => Record<string, unknown>[];
    run: (...params: (string | number)[]) => void;
  };
  close: () => void;
  transactionSync?: (callback: () => void) => void;
};

export class Station {
  private db: StationDatabase;
  private data: Checkpoint;
  private wiki: Wiki;
  private feed: EditFeed;
  private listeners = new Set<() => void>();
  private chatListeners = new Set<(message: ChatMessage) => void>();
  private timer?: ReturnType<typeof setInterval>;
  private activeTasks = new Map<string, Promise<void>>();
  private writers = new Map<string, AbortController>();
  private discovering = false;
  private suggestionFailures = 0;
  private closed = false;
  private nextSuggestionAt = 0;
  private sampleChecks?: Promise<void>;
  private closing = new AbortController();
  private sampleStatus = new Map<
    string,
    "present" | "missing" | "unavailable"
  >();
  private readonly now: () => number;
  private readonly live: boolean;
  private readonly demo: boolean;
  private readonly prepare: NonNullable<StationOptions["prepare"]>;
  private readonly produce: NonNullable<StationOptions["produce"]>;
  private readonly concurrency: number;
  private readonly bufferSize: number;
  private readonly backgroundTask?: StationOptions["backgroundTask"];

  constructor(options: StationOptions) {
    this.now = options.now ?? Date.now;
    this.demo = options.demo ?? false;
    this.live = options.live ?? false;
    this.prepare = options.prepare ?? (async (episode) => episode);
    this.produce = options.produce ?? produceEditorial;
    this.backgroundTask = options.backgroundTask;
    this.concurrency = Math.max(
      1,
      Math.min(
        4,
        Math.trunc(
          options.concurrency ??
            (Number(process.env.STATION_PREPARE_CONCURRENCY) || 2),
        ),
      ),
    );
    this.bufferSize = Math.max(
      1,
      Math.min(
        8,
        Math.trunc(
          options.bufferSize ?? (Number(process.env.STATION_READY_BUFFER) || 3),
        ),
      ),
    );
    if (options.database) {
      this.db = options.database;
    } else {
      if (options.path !== ":memory:")
        mkdirSync(dirname(options.path), { recursive: true });
      this.db = new DatabaseSync(options.path);
      this.db.exec("PRAGMA journal_mode = WAL");
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS checkpoint (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, cached_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS votes (item TEXT NOT NULL, session TEXT NOT NULL, PRIMARY KEY (item, session));
      CREATE TABLE IF NOT EXISTS submissions (client TEXT NOT NULL, submitted_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS submissions_time ON submissions(submitted_at);
      CREATE TABLE IF NOT EXISTS agent_messages (
        id INTEGER PRIMARY KEY, sent_at INTEGER NOT NULL, sender TEXT NOT NULL,
        recipient TEXT NOT NULL, message TEXT NOT NULL, case_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS library (id TEXT PRIMARY KEY, body TEXT NOT NULL, last_aired INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS library_rotation ON library(last_aired);
      CREATE TABLE IF NOT EXISTS chat_cases (message_id INTEGER PRIMARY KEY, case_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chat (
        id INTEGER PRIMARY KEY, session TEXT NOT NULL, author TEXT NOT NULL,
        text TEXT NOT NULL, sent_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS case_archive (
        position INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, body TEXT NOT NULL
      );
    `);
    const freshCheckpoint = (): Checkpoint => ({
      sequence: 0,
      episode: this.demo ? openingDebate() : samples[0]!,
      sampleIndex: 0,
      startedAtMs: this.now(),
      heldMs: 0,
      state: "playing",
      queue: [],
      history: [],
      attemptedPairs: [],
    });
    const saved = this.db
      .prepare("SELECT body FROM checkpoint WHERE id = 1")
      .get();
    if (saved) {
      try {
        const parsed = JSON.parse(String(saved.body)) as Checkpoint;
        const validCurrent =
          parsed &&
          typeof parsed === "object" &&
          Array.isArray(parsed.queue) &&
          Array.isArray(parsed.history) &&
          (parsed.episode?.id === "ident" ||
            episodeSchema.safeParse(parsed.episode).success);
        this.data = validCurrent
          ? parsed
          : {
              ...freshCheckpoint(),
              lastError: "Recovered from invalid station checkpoint.",
            };
      } catch {
        this.data = {
          ...freshCheckpoint(),
          lastError: "Recovered from corrupted station checkpoint.",
        };
      }
    } else {
      this.data = freshCheckpoint();
    }
    this.recoverCheckpoint();
    this.nextSuggestionAt = Number.isFinite(this.data.retryAt)
      ? Math.min(this.now() + 30_000, this.data.retryAt!)
      : 0;
    this.suggestionFailures = Number.isSafeInteger(this.data.failures)
      ? this.data.failures!
      : 0;
    this.writeTransaction(() => this.backfillArchive());
    if (
      this.data.state === "playing" &&
      this.now() - this.data.startedAtMs >= duration(this.data.episode)
    ) {
      this.advance();
    }
    if (!this.db.prepare("SELECT id FROM agent_messages LIMIT 1").get())
      this.reportRotation();
    this.wiki = new Wiki(
      options.fetch,
      {
        get: (key) => {
          if (this.closed) return;
          const row = this.db
            .prepare("SELECT body FROM cache WHERE key = ?")
            .get(key);
          return row ? JSON.parse(String(row.body)) : undefined;
        },
        set: (key, value) => {
          if (this.closed) return;
          this.db
            .prepare("INSERT OR REPLACE INTO cache VALUES (?, ?, ?)")
            .run(key, JSON.stringify(value), this.now());
          this.db.exec(
            "DELETE FROM cache WHERE key IN (SELECT key FROM cache ORDER BY cached_at DESC LIMIT -1 OFFSET 2000)",
          );
        },
      },
      options.wikiUserAgent,
    );
    this.feed = new EditFeed(this.wiki, this.live);
    this.persist();
  }

  private recoverCheckpoint() {
    const memory = this.data.memory;
    this.data.memory = {};
    for (const role of roles) {
      const notes = memory?.[role];
      if (!Array.isArray(notes)) continue;
      this.data.memory[role] = notes.slice(0, memoryLimit).flatMap((note) => {
        const parsed = memorySchema.safeParse(note);
        return parsed.success ? [parsed.data] : [];
      });
    }
    this.data.history = this.data.history
      .filter((ep) => episodeSchema.safeParse(ep).success)
      .slice(0, 20);
    this.data.attemptedPairs = [
      ...new Set(
        (this.data.attemptedPairs ?? []).filter(
          (entry): entry is string => typeof entry === "string",
        ),
      ),
    ].slice(-120);
    const seenIds = new Set<string>();
    const seenActivePairs = new Set<string>();
    const cleaned: Item[] = [];
    for (const item of this.data.queue) {
      if (
        !item ||
        typeof item.id !== "string" ||
        seenIds.has(item.id) ||
        !Array.isArray(item.topics) ||
        item.topics.length !== 2
      )
        continue;
      seenIds.add(item.id);
      if (item.episode) {
        const parsedEp = episodeSchema.safeParse(item.episode);
        if (parsedEp.success) {
          item.episode = parsedEp.data;
          item.editorial ??= parsedEp.data.editorial;
        } else {
          delete item.episode;
        }
      }
      if (
        item.editorial &&
        !editorialSchema.safeParse(item.editorial).success
      ) {
        delete item.editorial;
      }
      if (item.work && !validWork(item.work, item.id)) {
        item.state = "failed";
        item.error = "Discarded an invalid saved agent assignment.";
        delete item.work;
      }
      if (
        !item.work &&
        ["researching", "writing", "validating", "synthesizing"].includes(
          item.state,
        )
      ) {
        item.state = "proposed";
        delete item.error;
      } else if (item.state === "ready" && !item.episode) {
        item.state = "proposed";
        delete item.error;
      } else if (
        item.state === "playing" &&
        item.id !== this.data.playingItem
      ) {
        item.state = "archived";
      }
      if (active(item)) {
        const key = pairKey(item.topics);
        if (seenActivePairs.has(key)) continue;
        seenActivePairs.add(key);
      }
      if (item.state === "proposed") item.work ??= this.intake(item);
      if (!active(item) || item.state === "playing" || item.state === "ready")
        delete item.work;
      cleaned.push(item);
    }
    this.data.queue = cleaned;
  }

  start() {
    if (this.timer) return;
    this.discovering = true;
    this.feed.start();
    if (this.live) this.sampleChecks = this.checkSamples();
    this.tick();
    this.timer = setInterval(() => this.tick(), 200);
    this.timer.unref();
  }

  async close() {
    this.closed = true;
    this.closing.abort();
    clearInterval(this.timer);
    this.feed.close();
    this.listeners.clear();
    this.chatListeners.clear();
    await Promise.allSettled([...this.activeTasks.values(), this.sampleChecks]);
    this.db.close();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeChat(listener: (message: ChatMessage) => void) {
    this.chatListeners.add(listener);
    return () => this.chatListeners.delete(listener);
  }

  private intake(item: Item): Work {
    return {
      assignment: {
        role: "Scout",
        from: item.automatic ? "Station" : "Audience",
        at: this.now(),
        message: `Investigate ${item.topics.join(" × ")}.`,
      },
    };
  }

  private remember(role: Role, note: Memory) {
    const memory = (this.data.memory ??= {});
    memory[role] = [note, ...this.recall(role)].slice(0, memoryLimit);
  }

  private recall(role: Role) {
    return this.data.memory?.[role] ?? [];
  }

  agentDesk() {
    return {
      agents: roles.map((role) => ({
        role,
        objective: objectives[role],
        memory: this.recall(role),
        inbox: this.data.queue.flatMap((item) =>
          item.work?.assignment.role === role
            ? [
                {
                  ...item.work.assignment,
                  caseId: item.id,
                  busy: this.activeTasks.has(item.id),
                },
              ]
            : [],
        ),
      })),
      messages: this.agentMessages(),
      walkthrough: (walkthrough ??= buildWalkthrough()),
      cases: Object.fromEntries([
        ...samples.map((ep) => [ep.id, ep.topics.join(" × ")]),
        ...this.data.queue.map((item) => [item.id, item.topics.join(" × ")]),
      ]),
      liveResearch: this.live,
      inProgress: this.activeTasks.size,
      ready: this.sorted("ready").length,
      target: this.bufferSize,
      retrySeconds: Math.max(
        0,
        Math.ceil((this.nextSuggestionAt - this.now()) / 1000),
      ),
    };
  }

  agentMessages(): AgentMessage[] {
    return this.db
      .prepare(
        `SELECT id, sent_at AS at, sender AS "from", recipient AS "to",
                message, case_id AS caseId
         FROM agent_messages ORDER BY id DESC LIMIT ?`,
      )
      .all(AGENT_HISTORY_LIMIT) as AgentMessage[];
  }

  private handoff(caseId: string, from: string, to: string, message: string) {
    const row = this.db
      .prepare(
        `INSERT INTO agent_messages (sent_at, sender, recipient, message, case_id)
         VALUES (?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(this.now(), from, to, message.slice(0, 1200), caseId);
    this.db
      .prepare("DELETE FROM agent_messages WHERE id <= ?")
      .run(Number(row!.id) - AGENT_HISTORY_LIMIT);
  }

  private reportRotation() {
    const { episode, playingItem, state } = this.data;
    const title = episode.topics.join(" × ");
    const source = episode.origin === "sample" ? "archive" : "newsroom";
    const status = state === "playing" ? "On air" : "Paused";
    const decision = `${status} from the ${source}: ${title}. ${this.live ? "Check the ready queue for openings." : "Live research is off. Keep the archive in rotation."}`;
    const caseId = playingItem ?? episode.id;
    this.handoff(caseId, "Director", "Scout", decision);
    this.remember("Director", {
      caseId,
      decision,
      topics: episode.topics,
      format: episode.editorial?.format,
      at: this.now(),
    });
  }

  chatHistory(): ChatMessage[] {
    return this.db
      .prepare(
        "SELECT id, author, text, sent_at AS sentAt, case_id AS caseId FROM chat LEFT JOIN chat_cases ON message_id = id ORDER BY id DESC LIMIT ?",
      )
      .all(CHAT_HISTORY_LIMIT)
      .reverse()
      .map((row) =>
        row.caseId
          ? row
          : {
              id: row.id,
              author: row.author,
              text: row.text,
              sentAt: row.sentAt,
            },
      ) as ChatMessage[];
  }

  addChatMessage(session: string, text: string): ChatMessage {
    const sentAt = this.now();
    const previous = this.db
      .prepare(
        "SELECT sent_at FROM chat WHERE session = ? ORDER BY id DESC LIMIT 1",
      )
      .get(session);
    if (previous && sentAt - Number(previous.sent_at) < 1000)
      throw new StationError(
        429,
        "Wait a second before sending another message.",
      );
    const message = this.storeChat(session, text, sentAt);
    for (const listener of this.chatListeners) listener(message);
    return message;
  }

  private storeChat(
    session: string,
    text: string,
    sentAt: number,
    caseId?: string,
  ): ChatMessage {
    const author =
      "Guest " + createHash("sha256").update(session).digest("hex").slice(0, 6);
    const inserted = this.db
      .prepare(
        "INSERT INTO chat (session, author, text, sent_at) VALUES (?, ?, ?, ?) RETURNING id",
      )
      .get(session, author, text, sentAt);
    const id = Number(inserted?.id);
    this.db
      .prepare("DELETE FROM chat WHERE id <= ?")
      .run(id - CHAT_HISTORY_LIMIT);
    this.db
      .prepare("DELETE FROM chat_cases WHERE message_id <= ?")
      .run(id - CHAT_HISTORY_LIMIT);
    if (caseId)
      this.db.prepare("INSERT INTO chat_cases VALUES (?, ?)").run(id, caseId);
    return { id, author, text, sentAt, ...(caseId && { caseId }) };
  }

  private persist() {
    this.data.retryAt = this.nextSuggestionAt;
    this.data.failures = this.suggestionFailures;
    this.db
      .prepare("INSERT OR REPLACE INTO checkpoint VALUES (1, ?)")
      .run(JSON.stringify(this.data));
  }

  private archiveEpisode(
    episode: Episode,
    status: "ready" | "aired" = "aired",
  ) {
    if (episode.origin !== "researched") return;
    const { id, topics, headline, origin, writer, evidence, cues } = episode;
    const entry: Episode = {
      id,
      topics,
      headline,
      origin,
      writer,
      evidence,
      cues,
      caseFileStatus: status,
    };
    this.db
      .prepare(
        `INSERT INTO case_archive (id, body) VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET body = excluded.body WHERE ? = 'aired'`,
      )
      .run(id, JSON.stringify(entry), status);
  }

  private decodeArchiveEpisode(body: unknown): Episode | undefined {
    try {
      const data = JSON.parse(String(body));
      const parsed = episodeSchema.safeParse(data);
      if (parsed.success) {
        return {
          ...parsed.data,
          caseFileStatus: data.caseFileStatus === "ready" ? "ready" : "aired",
        };
      }
    } catch {}
  }

  private backfillArchive() {
    const { episode, history, queue } = this.data;
    const ordered = [...history].reverse();
    const known = new Set([...ordered, episode].map((entry) => entry.id));
    const withdrawn = new Set(
      queue
        .filter(
          (item) =>
            item.state === "rejected" && item.episode?.origin === "researched",
        )
        .map((item) => item.episode!.id),
    );
    const archiveIfPublic = (entry: Episode) => {
      if (!withdrawn.has(entry.id)) this.archiveEpisode(entry);
    };
    for (const id of withdrawn)
      this.db.prepare("DELETE FROM case_archive WHERE id = ?").run(id);
    // The upstream rotation library may contain episodes that aged out of history.
    for (const row of this.db
      .prepare("SELECT body FROM library ORDER BY last_aired, id")
      .all()) {
      const entry = this.decodeArchiveEpisode(row.body);
      if (entry && !known.has(entry.id)) archiveIfPublic(entry);
    }
    // Queue-only cases lack a saved broadcast order. Retain their queue order
    // ahead of the cases whose order is preserved in history.
    for (const item of queue) {
      if (
        item.state === "archived" &&
        item.episode &&
        !known.has(item.episode.id)
      )
        archiveIfPublic(item.episode);
    }
    for (const entry of ordered) archiveIfPublic(entry);
    archiveIfPublic(episode);
    // Cases already approved by the upstream Director may predate this archive.
    for (const item of queue) {
      if (item.state === "ready" && item.episode && !withdrawn.has(item.episode.id))
        this.archiveEpisode(item.episode, "ready");
    }
  }

  private publish() {
    this.data.sequence++;
    this.persist();
    this.notify();
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }

  private async checkSamples() {
    for (const episode of samples) {
      for (const edge of episode.evidence) {
        if (this.closed) return;
        this.sampleStatus.set(
          `${episode.id}:${edge.id}`,
          await this.wiki.checkSample(edge, this.closing.signal),
        );
      }
    }
  }

  sourceStatus(id: string) {
    const episode = this.case(id);
    if (!episode || episode.origin !== "sample") return {};
    return Object.fromEntries(
      episode.evidence.map((edge) => [
        edge.id,
        this.sampleStatus.get(`${id}:${edge.id}`) ?? "unchecked",
      ]),
    );
  }

  health() {
    return {
      wikipedia: this.live ? "enabled" : "disabled",
      feed: this.feed.status,
      recentEdits: this.feed.recent.length,
      sampleEvidenceUnavailable: [...this.sampleStatus.values()].filter(
        (status) => status !== "present",
      ).length,
    };
  }

  case(id: string) {
    if (this.data.episode.id === id) return this.data.episode;
    const published = this.publicCase(id);
    if (!published) return;
    const { caseFileStatus, ...episode } = published;
    return episode;
  }

  publicCase(id: string) {
    if (id === "ident") return;
    const sample = samples.find((episode) => episode.id === id);
    if (sample) return sample;
    const row = this.db
      .prepare("SELECT body FROM case_archive WHERE id = ?")
      .get(id);
    return row ? this.decodeArchiveEpisode(row.body) : undefined;
  }

  caseFiles(before?: unknown): { episodes: Episode[]; next: number | null } {
    let cursor: number | undefined;
    if (before !== undefined) {
      if (
        typeof before === "number" ||
        (typeof before === "string" && /^[1-9]\d*$/.test(before))
      )
        cursor = Number(before);
      if (cursor === undefined || !Number.isSafeInteger(cursor) || cursor < 1)
        throw new StationError(400, "Invalid case files cursor.");
    }
    const pageSize = 50;
    const rows =
      cursor === undefined
        ? this.db
            .prepare(
              "SELECT position, body FROM case_archive ORDER BY position DESC LIMIT ?",
            )
            .all(pageSize + 1)
        : this.db
            .prepare(
              "SELECT position, body FROM case_archive WHERE position < ? ORDER BY position DESC LIMIT ?",
            )
            .all(cursor, pageSize + 1);
    const page = rows.slice(0, pageSize);
    return {
      episodes: page.flatMap(
        (row) => this.decodeArchiveEpisode(row.body) ?? [],
      ),
      next: rows.length > pageSize ? Number(page.at(-1)!.position) : null,
    };
  }

  private sorted(state: QueueState) {
    return this.data.queue
      .filter(
        (item) =>
          item.state === state && (state !== "ready" || Boolean(item.episode)),
      )
      .sort((a, b) => {
        const autoDiff =
          Number(Boolean(a.automatic)) - Number(Boolean(b.automatic));
        if (autoDiff !== 0) return autoDiff;
        const voteDiff = b.votes - a.votes;
        if (voteDiff !== 0) return voteDiff;
        if (a.automatic && b.automatic) {
          const scoreA = a.editorial?.score ?? a.episode?.editorial?.score ?? 0;
          const scoreB = b.editorial?.score ?? b.episode?.editorial?.score ?? 0;
          if (scoreB !== scoreA) return scoreB - scoreA;
        }
        return 0;
      });
  }

  snapshot(session = "") {
    const {
      sequence,
      startedAtMs,
      state,
      episode,
      heldMs,
      history,
      lastError,
    } = this.data;
    const airtimes = new Map<string, number>();
    let slot = startedAtMs + duration(episode);
    const ready = this.sorted("ready").map((item) => {
      if (state === "playing") airtimes.set(item.id, slot);
      slot += duration(item.episode!);
      return item.episode!;
    });
    const repeats = ready.length < 2 ? this.reruns(2 - ready.length) : [];
    const rotation = Array.from(
      { length: samples.length },
      (_, index) =>
        samples[(this.data.sampleIndex + index + 1) % samples.length]!,
    );
    const next = [
      ...new Map(
        [
          ...ready,
          ...repeats,
          ...rotation.filter((item) => item.id !== episode.id),
        ].map((case_) => [case_.id, case_]),
      ).values(),
    ].slice(0, 2);
    const votes = new Set(
      this.db
        .prepare("SELECT item FROM votes WHERE session = ?")
        .all(session)
        .map((row) => row.item),
    );
    const queue = this.data.queue
      .filter((item) => !item.automatic || active(item))
      .map((item) => ({
        ...this.view(item, votes.has(item.id)),
        automatic: !!item.automatic,
        agent: item.work?.assignment.role,
        airAt: airtimes.get(item.id),
      }));
    return {
      sequence,
      startedAtMs,
      state,
      episode: state === "standby" ? standby : episode,
      serverNowMs: this.now(),
      heldMs: state === "held" ? heldMs : undefined,
      nextCaseIds: next.map((case_) => case_.id),
      queue,
      next,
      history,
      lastError,
      health: this.health(),
    } satisfies StationSnapshot & Record<string, unknown>;
  }

  private view(item: Item, voted: boolean): StationQueueView {
    const { id, topics, votes, state, error } = item;
    const editorial = item.editorial ?? item.episode?.editorial;
    return editorial
      ? { id, topics, votes, state, error, voted, editorial }
      : { id, topics, votes, state, error, voted };
  }

  private rememberPair(topics: [string, string]) {
    const key = pairKey(topics);
    const list = (this.data.attemptedPairs ?? []).filter(
      (entry) => entry !== key,
    );
    list.push(key);
    if (list.length > 120) list.splice(0, list.length - 120);
    this.data.attemptedPairs = list;
  }

  private recentEpisodes(excludeId?: string): Episode[] {
    const ready = this.sorted("ready")
      .filter((item) => item.id !== excludeId && Boolean(item.episode))
      .map((item) => item.episode!)
      .reverse();
    const current =
      this.data.episode.id !== "ident" && this.data.episode.id !== excludeId
        ? [this.data.episode]
        : [];
    const seen = new Set<string>();
    const out: Episode[] = [];
    for (const ep of [...ready, ...current, ...this.data.history]) {
      if (!ep || ep.id === excludeId || seen.has(ep.id)) continue;
      seen.add(ep.id);
      out.push(ep);
      if (out.length >= 20) break;
    }
    return out;
  }

  private abortable<T>(promise: Promise<T>): Promise<T> {
    if (this.closing.signal.aborted) {
      return Promise.reject(new Error("Station stopped"));
    }
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new Error("Station stopped"));
      this.closing.signal.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (value) => {
          this.closing.signal.removeEventListener("abort", onAbort);
          resolve(value);
        },
        (error) => {
          this.closing.signal.removeEventListener("abort", onAbort);
          reject(error);
        },
      );
    });
  }

  submit(topics: [string, string], client: string, session: string) {
    topics = topics.map((title) =>
      title
        .normalize("NFKC")
        .replace(/[_\s]+/g, " ")
        .trim(),
    ) as [string, string];
    if (topics.some((title) => !safeTitle(title)))
      throw new StationError(
        400,
        "Enter two valid, safe Wikipedia article titles.",
      );
    if (titleKey(topics[0]) === titleKey(topics[1]))
      throw new StationError(400, "Enter two different titles.");
    const key = pairKey(topics);
    const duplicate = this.data.queue.find(
      (item) => active(item) && pairKey(item.topics) === key,
    );
    const cutoff = this.now() - 60_000;
    this.db
      .prepare("DELETE FROM submissions WHERE submitted_at <= ?")
      .run(cutoff);
    const recent = this.db
      .prepare("SELECT count(*) AS count FROM submissions WHERE client = ?")
      .get(client);
    if (Number(recent?.count) >= 5)
      throw new StationError(
        429,
        "Too many submissions. Try again in a minute.",
      );
    if (duplicate) {
      let highlight: ChatMessage | undefined;
      this.transaction(() => {
        duplicate.automatic = false;
        this.db
          .prepare("INSERT INTO submissions VALUES (?, ?)")
          .run(client, this.now());
        highlight = this.storeChat(
          session,
          topics.join(" × "),
          this.now(),
          duplicate.id,
        );
      });
      if (highlight)
        for (const listener of this.chatListeners) listener(highlight);
      return this.view(
        duplicate,
        Boolean(
          this.db
            .prepare("SELECT 1 FROM votes WHERE item = ? AND session = ?")
            .get(duplicate.id, session),
        ),
      );
    }
    if (this.data.queue.filter(active).length >= 25) {
      const evictable = this.data.queue.findIndex(
        (entry) =>
          entry.automatic &&
          entry.state === "proposed" &&
          !this.activeTasks.has(entry.id),
      );
      if (evictable >= 0) {
        this.data.queue.splice(evictable, 1);
      } else {
        throw new StationError(
          429,
          "The queue is full. Try again after the next case.",
        );
      }
    }
    const item: Item = {
      id: randomUUID(),
      topics,
      votes: 0,
      state: "proposed",
    };
    const sample = samples.find((episode) => pairKey(episode.topics) === key);
    if (!this.live) {
      if (sample) {
        item.episode = sample;
        item.editorial = sample.editorial;
        item.state = "ready";
      } else {
        item.state = "failed";
        item.error = `Wikipedia lookup is offline. Try ${samples.map((episode) => episode.topics.join(" + ")).join(", ")}.`;
      }
    }
    let highlight: ChatMessage | undefined;
    this.transaction(() => {
      this.db
        .prepare("INSERT INTO submissions VALUES (?, ?)")
        .run(client, this.now());
      if (this.live) item.work = this.intake(item);
      this.data.queue.push(item);
      highlight = this.storeChat(
        session,
        topics.join(" × "),
        this.now(),
        item.id,
      );
      if (!this.live) {
        this.handoff(
          item.id,
          "Scout",
          "Director",
          item.episode
            ? `Audience requested ${topics.join(" × ")}. The archived episode is ready.`
            : `No archive match for ${topics.join(" × ")}. Live research is off.`,
        );
      }
      this.prune();
    });
    if (highlight)
      for (const listener of this.chatListeners) listener(highlight);
    this.schedule(this.discovering);
    return this.view(item, false);
  }

  vote(id: string, session: string) {
    const item = this.data.queue.find((entry) => entry.id === id);
    if (!item) throw new StationError(404, "Queue item not found.");
    if (!active(item) || item.state === "playing")
      throw new StationError(409, "This case is no longer open for voting.");
    if (
      this.db
        .prepare("SELECT 1 FROM votes WHERE item = ? AND session = ?")
        .get(id, session)
    )
      return this.view(item, true);
    this.transaction(() => {
      this.db.prepare("INSERT INTO votes VALUES (?, ?)").run(id, session);
      item.votes++;
    });
    return this.view(item, true);
  }

  private writeTransaction(write: () => void) {
    if (this.db.transactionSync) {
      this.db.transactionSync(write);
      return;
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      write();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private transaction(run: () => void) {
    const before = structuredClone(this.data);
    try {
      this.writeTransaction(() => {
        run();
        this.data.sequence++;
        this.persist();
      });
    } catch (error) {
      this.data = before;
      throw error;
    }
    this.notify();
  }

  private prune() {
    const finished = this.data.queue
      .filter((item) => !active(item))
      .slice(0, -30);
    const removed = new Set(finished.map((item) => item.id));
    this.data.queue = this.data.queue.filter((item) => !removed.has(item.id));
    for (const id of removed)
      this.db.prepare("DELETE FROM votes WHERE item = ?").run(id);
  }

  producer(
    action:
      "opener" | "skip" | "hold" | "resume" | "reject" | "standby" | "cut",
    id?: string,
  ) {
    switch (action) {
      case "opener": {
        this.transaction(() => {
          const playing = this.data.queue.find(
            (item) => item.id === this.data.playingItem,
          );
          if (playing) playing.state = "ready";
          this.data.playingItem = undefined;
          this.data.episode = openingDebate();
          this.archiveEpisode(this.data.episode);
          this.data.startedAtMs = this.now();
          this.data.heldMs = 0;
          this.data.state = "playing";
          this.reportRotation();
        });
        return;
      }
      case "skip":
        this.advance();
        this.schedule(this.discovering);
        return;
      case "hold":
        if (this.data.state !== "playing") return;
        this.data.heldMs = Math.max(0, this.now() - this.data.startedAtMs);
        this.data.state = "held";
        break;
      case "resume":
        if (this.data.state === "playing") return;
        this.data.startedAtMs = this.now() - this.data.heldMs;
        this.data.state = "playing";
        break;
      case "cut":
      case "standby":
        if (this.data.state === "standby") return;
        if (this.data.state === "playing")
          this.data.heldMs = Math.max(0, this.now() - this.data.startedAtMs);
        this.data.state = "standby";
        break;
      case "reject": {
        const item = this.data.queue.find((entry) => entry.id === id);
        if (!item) throw new StationError(404, "Queue item not found.");
        this.transaction(() => {
          const playing =
            item.state === "playing" ||
            (item.episode?.origin === "researched" &&
              item.episode.id === this.data.episode.id);
          item.state = "rejected";
          delete item.work;
          this.db
            .prepare("DELETE FROM library WHERE id = ?")
            .run(item.episode?.id ?? item.id);
          if (item.episode?.origin === "researched") {
            const withdrawnId = item.episode.id;
            this.db
              .prepare("DELETE FROM case_archive WHERE id = ?")
              .run(withdrawnId);
            this.data.history = this.data.history.filter(
              ({ id }) => id !== withdrawnId,
            );
          }
          item.error = "Rejected by the producer.";
          this.handoff(
            item.id,
            "Director",
            "Scout",
            `The producer pulled ${item.topics.join(" × ")} from the queue.`,
          );
          this.rememberPair(item.topics);
          if (playing) this.advancePlayback();
        });
        this.writers.get(item.id)?.abort();
        this.schedule(this.discovering);
        return;
      }
    }
    this.publish();
  }

  private reruns(limit: number) {
    if (!this.demo) return [];
    return this.db
      .prepare(
        "SELECT body FROM library WHERE id <> ? ORDER BY last_aired LIMIT ?",
      )
      .all(this.data.episode.id, limit)
      .flatMap((row) => {
        try {
          const parsed = episodeSchema.safeParse(JSON.parse(String(row.body)));
          return parsed.success ? [parsed.data] : [];
        } catch {
          return [];
        }
      });
  }

  private advance() {
    this.transaction(() => this.advancePlayback());
  }

  private advancePlayback() {
    const { episode, playingItem, history } = this.data;
    const withdrawn = this.data.queue.some(
      (item) =>
        item.episode?.id === episode.id &&
        item.state === "rejected" &&
        item.episode.origin === "researched",
    );
    if (episode.id !== "ident" && !withdrawn) {
      this.archiveEpisode(episode);
      this.rememberPair(episode.topics);
      this.data.history = [
        episode,
        ...history.filter((entry) => entry.id !== episode.id),
      ].slice(0, 20);
    }
    const prior = this.data.queue.find((item) => item.id === playingItem);
    if (prior && prior.state !== "rejected") prior.state = "archived";
    const queued = this.sorted("ready")[0];
    const repeat = !queued && this.reruns(1)[0];
    if (
      this.demo &&
      episode.origin === "researched" &&
      episode.id !== "debate" &&
      !withdrawn
    ) {
      this.db
        .prepare("INSERT OR REPLACE INTO library VALUES (?, ?, ?)")
        .run(episode.id, JSON.stringify(episode), this.now());
    }
    if (queued?.episode) {
      queued.state = "playing";
      this.data.episode = queued.episode;
    } else if (repeat) {
      this.data.episode = repeat;
    } else {
      this.data.sampleIndex = (this.data.sampleIndex + 1) % samples.length;
      if (samples[this.data.sampleIndex]?.id === episode.id)
        this.data.sampleIndex = (this.data.sampleIndex + 1) % samples.length;
      this.data.episode = samples[this.data.sampleIndex]!;
    }
    this.archiveEpisode(this.data.episode);
    this.data.playingItem = queued?.id;
    this.data.startedAtMs = this.now();
    this.data.state = "playing";
    this.data.heldMs = 0;
    this.reportRotation();
  }

  tick(allowDiscovery = true) {
    if (this.closed) return;
    this.discovering = allowDiscovery;
    if (
      this.data.state === "playing" &&
      this.now() - this.data.startedAtMs >= duration(this.data.episode)
    )
      this.advance();
    this.schedule(allowDiscovery);
  }

  nextBoundaryAt() {
    if (this.data.state === "playing")
      return this.data.startedAtMs + duration(this.data.episode);
  }

  refreshEditFeed() {
    return this.feed.poll();
  }

  private schedule(allowDiscovery: boolean) {
    if (this.closed || !this.live) return;
    const canScout = () =>
      allowDiscovery &&
      this.nextSuggestionAt <= this.now() &&
      this.data.queue.filter(active).length < 25 &&
      this.data.queue.filter((entry) => entry.work || entry.state === "ready")
        .length < this.bufferSize;
    while (this.activeTasks.size < this.concurrency) {
      const pending = this.data.queue.filter(
        (entry) => entry.work && !this.activeTasks.has(entry.id),
      );
      const ongoing = pending
        .filter((entry) => entry.state !== "proposed")
        .sort((a, b) => a.work!.assignment.at - b.work!.assignment.at);
      const proposed = this.sorted("proposed").find(
        (entry) => !this.activeTasks.has(entry.id),
      );
      const item =
        ongoing[0] ?? proposed ?? (canScout() ? this.suggest() : undefined);
      if (!item) break;
      this.launch(item);
    }
    if (
      canScout() &&
      !this.data.queue.some((entry) => entry.state === "proposed")
    )
      this.suggest();
  }

  private launch(item: Item) {
    const task = Promise.resolve()
      .then(() => this.runInbox(item))
      .finally(() => {
        this.activeTasks.delete(item.id);
        if (!this.closed) {
          this.schedule(!this.backgroundTask && this.discovering);
        }
      });
    this.activeTasks.set(item.id, task);
    this.backgroundTask?.(task);
  }

  private suggest() {
    const recent = [
      ...(this.data.episode.id !== "ident" ? [this.data.episode] : []),
      ...this.data.history,
    ];
    const recentPairs = new Set(recent.map((ep) => pairKey(ep.topics)));
    const queuedPairs = new Set(
      this.data.queue.map((item) => pairKey(item.topics)),
    );
    const attempted = new Set(this.data.attemptedPairs ?? []);
    const samplePairs = new Set(samples.map((ep) => pairKey(ep.topics)));

    const topicPenalty = new Map<string, number>();
    const addPenalty = (title: string, weight: number) => {
      const key = titleKey(title);
      topicPenalty.set(key, (topicPenalty.get(key) ?? 0) + weight);
    };
    for (const item of this.data.queue) {
      if (!active(item)) continue;
      addPenalty(item.topics[0], 100);
      addPenalty(item.topics[1], 100);
    }
    for (const note of this.recall("Scout").slice(0, 6)) {
      for (const topic of note.topics) addPenalty(topic, 4);
    }
    for (const [idx, ep] of recent.entries()) {
      const weight = idx === 0 ? 24 : idx < 5 ? 14 : 6;
      addPenalty(ep.topics[0], weight);
      addPenalty(ep.topics[1], weight);
    }

    const feedTitles = this.feed.recent
      .map((edit) => edit.title)
      .filter(safeTitle);
    const offset =
      safeTopics.length > 0
        ? (this.data.sequence + (this.data.attemptedPairs?.length ?? 0) * 7) %
          safeTopics.length
        : 0;
    const rotatedSafe = [
      ...safeTopics.slice(offset),
      ...safeTopics.slice(0, offset),
    ].filter(safeTitle);

    const byKey = new Map<
      string,
      { title: string; fromFeed: boolean; order: number }
    >();
    let order = 0;
    for (const title of feedTitles) {
      const key = titleKey(title);
      if (!byKey.has(key)) {
        byKey.set(key, { title, fromFeed: true, order: order++ });
      }
    }
    for (const title of rotatedSafe) {
      const key = titleKey(title);
      if (!byKey.has(key)) {
        byKey.set(key, { title, fromFeed: false, order: order++ });
      }
    }

    const candidates = [...byKey.values()]
      .map((candidate) => ({
        ...candidate,
        domain: scoutDomain(candidate.title),
      }))
      .sort((a, b) => {
        const scoreA =
          (topicPenalty.get(titleKey(a.title)) ?? 0) - (a.fromFeed ? 5 : 0);
        const scoreB =
          (topicPenalty.get(titleKey(b.title)) ?? 0) - (b.fromFeed ? 5 : 0);
        return scoreA - scoreB || a.order - b.order;
      });

    const pickPair = (strict: boolean): [string, string] | undefined => {
      let best: [string, string] | undefined;
      let bestCost = Number.POSITIVE_INFINITY;
      for (let i = 0; i < candidates.length; i++) {
        const left = candidates[i]!;
        const leftKey = titleKey(left.title);
        for (let j = i + 1; j < candidates.length; j++) {
          const right = candidates[j]!;
          const rightKey = titleKey(right.title);
          if (leftKey === rightKey) continue;
          const key = pairKey([left.title, right.title]);
          if (queuedPairs.has(key) || recentPairs.has(key)) continue;
          if (strict && (attempted.has(key) || samplePairs.has(key))) continue;
          let cost =
            (topicPenalty.get(leftKey) ?? 0) +
            (topicPenalty.get(rightKey) ?? 0) +
            (i + j) * 0.25;
          if (left.fromFeed !== right.fromFeed) cost -= 6;
          else if (left.fromFeed && right.fromFeed) cost -= 3;
          if (left.domain === right.domain) cost += 5;
          if (left.domain === "general") cost += 3;
          if (right.domain === "general") cost += 3;
          if (samplePairs.has(key)) cost += 40;
          if (attempted.has(key)) cost += 30;
          if (cost < bestCost) {
            bestCost = cost;
            best = [left.title, right.title];
          }
        }
      }
      return best;
    };

    const chosen = pickPair(true) ?? pickPair(false);
    if (!chosen) {
      this.nextSuggestionAt = this.now() + 30_000;
      return;
    }
    const item: Item = {
      id: randomUUID(),
      topics: chosen,
      votes: 0,
      state: "proposed",
      automatic: true,
    };
    item.work = this.intake(item);
    this.rememberPair(chosen);
    this.data.queue.push(item);
    this.prune();
    this.persist();
    return item;
  }

  private async runInbox(item: Item) {
    const work = item.work;
    if (!work || this.closed) return;
    const role = work.assignment.role;
    const stopped = () => this.closed || item.work !== work;
    const title = () => item.topics.join(" × ");
    const remember = (decision: string) => {
      const draft = work.cleared ?? work.draft;
      const note: Memory = {
        caseId: item.id,
        at: this.now(),
        decision: decision.slice(0, 450),
        topics: item.topics,
        format: draft?.editorial?.format,
        bridge: work.template?.evidence[0]?.to,
        premise:
          role === "Writer" || role === "Verifier"
            ? (work.cleared ?? work.prepared)?.cues.find(
                (c) => c.shot === "cutaway",
              )?.text
            : draft?.editorial?.pitches[0],
      };
      this.remember(role, note);
    };
    const send = (to: Role, message: string, state: QueueState = "writing") => {
      if (stopped()) return;
      this.transaction(() => {
        remember(message);
        this.handoff(item.id, role, to, message);
        work.assignment = { role: to, from: role, message, at: this.now() };
        item.state = state;
      });
    };
    const drop = (
      error: string,
      state: "failed" | "rejected",
      message = error,
    ) => {
      if (stopped()) return;
      this.transaction(() => {
        remember(message);
        this.handoff(item.id, role, "Scout", message);
        item.error = error;
        item.state = state;
        delete item.work;
        if (state === "failed") this.data.lastError = error;
        if (item.automatic && ++this.suggestionFailures >= 4) {
          const delay = Math.min(
            30000,
            1000 * 2 ** Math.min(5, this.suggestionFailures - 4),
          );
          this.nextSuggestionAt = Math.max(
            this.nextSuggestionAt,
            this.now() + delay,
          );
          this.handoff(
            item.id,
            "Scout",
            "Director",
            `Pausing discovery for ${delay / 1000}s after ${this.suggestionFailures} unsuccessful cases.`,
          );
        }
      });
    };
    try {
      switch (role) {
        case "Scout": {
          this.rememberPair(item.topics);
          const source = !item.automatic
            ? "Audience request"
            : this.feed.recent.some((edit) => item.topics.includes(edit.title))
              ? "Recent edits"
              : "Topic library";
          return send(
            "Researcher",
            `${source}: investigate ${title()} (${item.topics.map(scoutDomain).join(" / ")}).`,
            "researching",
          );
        }
        case "Researcher": {
          const archived =
            this.demo &&
            !item.automatic &&
            samples.find((ep) => pairKey(ep.topics) === pairKey(item.topics));
          const result =
            archived ||
            (await this.abortable(
              this.wiki.research(item.topics, this.recentEpisodes(item.id), {
                recentBridges: this.recall(role).flatMap((note) =>
                  note.bridge ? [note.bridge] : [],
                ),
              }),
            ));
          if (stopped()) return;
          this.rememberPair(result.topics);
          const duplicate = this.data.queue.find(
            (other) =>
              other !== item &&
              active(other) &&
              pairKey(other.topics) === pairKey(result.topics),
          );
          if (duplicate) {
            if (!item.automatic && duplicate.automatic) {
              duplicate.automatic = false;
              duplicate.votes += item.votes;
            }
            return drop(
              "Duplicate of an active case in the queue.",
              "rejected",
              `${title()} resolves to an existing case. Dropping the duplicate.`,
            );
          }
          item.topics = result.topics;
          work.template = researchedEpisode(
            item.id,
            result.topics,
            result.evidence,
          );
          const links = result.evidence
            .map((edge) => `${edge.from} → ${edge.to}`)
            .join(" · ");
          return send(
            "Showrunner",
            `${links}. Pitch a story grounded in these links.`,
          );
        }
        case "Showrunner": {
          const template = work.template!;
          const produced = this.produce(
            structuredClone(template),
            this.recentEpisodes(item.id),
            work.original?.editorial?.format,
            this.recall(role)
              .slice(0, 3)
              .flatMap((note) => (note.format ? [note.format] : [])),
          );
          if (!produced) {
            work.draft = work.original;
            return send(
              "Editor",
              "No viable new pitch. Review the available material.",
            );
          }
          const editorial = editorialSchema.safeParse(produced.editorial);
          const verified = verifyEpisode(
            produced,
            template,
            editorial.success ? editorial.data : undefined,
          );
          if (!verified)
            this.data.lastError =
              "Editorial output failed validation. Using the verified template.";
          work.draft = verified ?? work.original ?? template;
          return send("Skeptic", editorialDecision(work.draft));
        }
        case "Skeptic": {
          const issue = challenge(work.draft!, this.recall(role));
          if (issue && !work.revision) {
            work.original = work.draft;
            work.revision = "quality";
            return send("Showrunner", issue);
          }
          return send(
            "Director",
            issue
              ? "Revision limit reached. Compare both drafts."
              : "Pitch reviewed. Check the format against the lineup.",
          );
        }
        case "Director": {
          if (work.cleared) {
            const cleared = work.cleared;
            const decision = `Queued ${title()} for broadcast.`;
            return this.transaction(() => {
              remember(decision);
              item.episode = cleared;
              item.editorial = cleared.editorial;
              item.state = "ready";
              this.archiveEpisode(cleared, "ready");
              delete item.work;
              if (item.automatic) {
                this.suggestionFailures = 0;
                this.nextSuggestionAt = 0;
              }
            });
          }
          const format = work.draft?.editorial?.format;
          const previous = this.recall(role).find(
            (note) => note.caseId !== item.id,
          );
          if (!work.revision && format && previous?.format === format) {
            work.original = work.draft;
            work.revision = "variety";
            return send(
              "Showrunner",
              `We just used ${format}. Pitch another format before recording.`,
            );
          }
          return send(
            "Editor",
            "Select the strongest available version for the lineup.",
          );
        }
        case "Editor": {
          if (!work.draft)
            return drop(
              "Rejected by newsroom editorial review.",
              "rejected",
              `${title()} did not pass editorial review. Find another pair.`,
            );
          const draft = work.original
            ? chooseDraft(
                work.original,
                work.draft,
                work.revision,
                this.recall(role),
              )
            : work.draft;
          const decision = work.original
            ? draft === work.original
              ? "Kept original. "
              : "Accepted revision. "
            : "";
          work.draft = draft;
          delete work.original;
          item.editorial = draft.editorial;
          return send(
            "Writer",
            decision + editorialDecision(draft),
            "synthesizing",
          );
        }
        case "Writer": {
          const base = work.draft!;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          let warning = "";
          let prepared = base;
          if (this.demo && item.automatic) {
            warning =
              "House script. Reserving the writers’ room for audience requests. ";
          }
          if (work.writerStarted) {
            warning =
              "Interrupted preparation. Using the approved draft without repeating provider calls. ";
          } else {
            const writer = new AbortController();
            this.writers.set(item.id, writer);
            work.writerStarted = true;
            this.persist();
            try {
              prepared = await this.abortable(
                Promise.race([
                  this.prepare(
                    structuredClone(base),
                    (from, to, message, creative) => {
                      if (!stopped() && work.assignment.role === role)
                        this.handoff(
                          item.id,
                          from,
                          to,
                          creative ? "AI writers’ room · " + message : message,
                        );
                    },
                    this.recall(role).flatMap((note) =>
                      note.premise ? [note.premise] : [],
                    ),
                    AbortSignal.any([writer.signal, this.closing.signal]),
                    this.demo && !!item.automatic,
                  ),
                  new Promise<never>((_, reject) => {
                    timeout = setTimeout(
                      () => reject(new Error("Provider preparation timed out")),
                      // Allow the demo writer, Realtime and local fallback to finish in sequence.
                      this.demo && !item.automatic ? 215_000 : 125_000,
                    );
                  }),
                ]),
              );
            } catch {
              if (stopped()) return;
              warning =
                "Provider preparation failed. Using the verified template. ";
              this.data.lastError = warning.trim();
            } finally {
              writer.abort();
              this.writers.delete(item.id);
              clearTimeout(timeout);
            }
          }
          if (stopped()) return;
          const parsed = episodeSchema.safeParse(prepared);
          work.prepared = parsed.success ? parsed.data : undefined;
          return send(
            "Verifier",
            warning + scriptReview(work.prepared ?? base),
            "validating",
          );
        }
        case "Verifier": {
          const base = work.draft!;
          let verified = verifyEpisode(
            work.prepared,
            work.template!,
            base.editorial,
          );
          if (verified && base.editorial && verified.writer === "openai") {
            const spokenById = new Map(
              verified.cues.map((cue) => [cue.id, cue]),
            );
            let offset = 0;
            const restoredCues = base.cues.map((cue) => {
              const spoken = spokenById.get(cue.id);
              const keepVoice =
                spoken && spoken.text === cue.text && spoken.durationMs > 0;
              const durationMs = keepVoice ? spoken.durationMs : cue.durationMs;
              const nextCue = {
                ...cue,
                ...(keepVoice && spoken.audioUrl
                  ? { audioUrl: spoken.audioUrl }
                  : {}),
                startMs: offset,
                durationMs,
              };
              offset += durationMs;
              return nextCue;
            });
            verified = {
              ...base,
              cues: restoredCues,
              editorial: verified.editorial ?? base.editorial,
            };
          }
          const line = verified?.cues.find(
            (cue) => cue.shot === "cutaway",
          )?.text;
          if (
            line &&
            line !== base.cues.find((cue) => cue.shot === "cutaway")?.text &&
            this.recall(role).some(
              (note) =>
                note.premise === line &&
                pairKey(note.topics) !== pairKey(item.topics),
            )
          ) {
            this.handoff(
              item.id,
              role,
              "Writer",
              "Provider repeated a recent case’s dialogue. Restoring the approved draft.",
            );
            verified = base;
          }
          if (!verified) {
            this.data.lastError =
              "Provider output failed validation. Using the verified template.";
            this.handoff(item.id, role, "Writer", this.data.lastError);
          }
          const cleared = (work.cleared = verified ?? base);
          return send(
            "Director",
            `Cleared ${title()} for air. ${cleared.cues.length} cues, ${Math.round(duration(cleared) / 1000)}s.`,
            "validating",
          );
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Case preparation failed.";
      drop(message, "failed", `Dropped ${title()}. ${message}`);
    }
  }
}
