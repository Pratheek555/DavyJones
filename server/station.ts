import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { makeEpisode, samples } from "../shared/episodes.js";
import type { Episode, Evidence, StationSnapshot } from "../shared/types.js";
import { EditFeed } from "./feed.js";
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
  automatic?: boolean;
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
const active = (item: Item) =>
  !["archived", "rejected", "failed"].includes(item.state);
export const duration = (episode: Episode) =>
  Math.max(1, ...episode.cues.map((cue) => cue.startMs + cue.durationMs));

const episodeSchema = z.object({
  id: z.string(),
  topics: z.tuple([z.string(), z.string()]),
  headline: z.string(),
  origin: z.enum(["sample", "researched"]),
  writer: z.enum(["authored", "template", "openai"]),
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

export class Station {
  private db: DatabaseSync;
  private data: Checkpoint;
  private wiki: Wiki;
  private feed: EditFeed;
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setInterval>;
  private preparing = false;
  private closed = false;
  private nextSuggestionAt = 0;
  private pending?: Promise<void>;
  private sampleChecks?: Promise<void>;
  private closing = new AbortController();
  private sampleStatus = new Map<
    string,
    "present" | "missing" | "unavailable"
  >();
  private readonly now: () => number;
  private readonly live: boolean;
  private readonly prepare: (episode: Episode) => Promise<Episode>;

  constructor(options: {
    path: string;
    now?: () => number;
    live?: boolean;
    fetch?: typeof fetch;
    prepare?: (episode: Episode) => Promise<Episode>;
  }) {
    this.now = options.now ?? Date.now;
    this.live = options.live ?? false;
    this.prepare = options.prepare ?? (async (episode) => episode);
    if (options.path !== ":memory:")
      mkdirSync(dirname(options.path), { recursive: true });
    this.db = new DatabaseSync(options.path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS checkpoint (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, cached_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS votes (item TEXT NOT NULL, session TEXT NOT NULL, PRIMARY KEY (item, session));
      CREATE TABLE IF NOT EXISTS submissions (client TEXT NOT NULL, submitted_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS submissions_time ON submissions(submitted_at);
    `);
    const saved = this.db
      .prepare("SELECT body FROM checkpoint WHERE id = 1")
      .get();
    this.data = saved
      ? (JSON.parse(String(saved.body)) as Checkpoint)
      : {
          sequence: 0,
          episode: samples[0]!,
          sampleIndex: 0,
          startedAtMs: this.now(),
          heldMs: 0,
          state: "playing",
          queue: [],
          history: [],
        };
    if (
      this.data.state === "playing" &&
      this.now() - this.data.startedAtMs >= duration(this.data.episode)
    ) {
      this.advance();
    }
    for (const item of this.data.queue) {
      if (
        ["researching", "writing", "validating", "synthesizing"].includes(
          item.state,
        )
      )
        item.state = "proposed";
    }
    this.wiki = new Wiki(options.fetch, {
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
    });
    this.feed = new EditFeed(this.wiki, this.live);
    this.persist();
  }

  start() {
    if (this.timer) return;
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
    await Promise.all([this.pending, this.sampleChecks]);
    this.db.close();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persist() {
    this.db
      .prepare("INSERT OR REPLACE INTO checkpoint VALUES (1, ?)")
      .run(JSON.stringify(this.data));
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
    return [
      this.data.episode,
      ...this.data.history,
      ...this.data.queue.flatMap((item) =>
        item.episode ? [item.episode] : [],
      ),
      ...samples,
    ].find((episode) => episode.id === id);
  }

  private sorted(state: QueueState) {
    return this.data.queue
      .filter((item) => item.state === state)
      .sort(
        (a, b) =>
          Number(Boolean(a.automatic)) - Number(Boolean(b.automatic)) ||
          b.votes - a.votes,
      );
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
    const ready = this.sorted("ready").map((item) => item.episode!);
    const rotation = Array.from(
      { length: samples.length },
      (_, index) =>
        samples[(this.data.sampleIndex + index + 1) % samples.length]!,
    );
    const next = [
      ...new Map(
        [...ready, ...rotation.filter((item) => item.id !== episode.id)].map(
          (case_) => [case_.id, case_],
        ),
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
      .map((item) => this.view(item, votes.has(item.id)));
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

  private view(item: Item, voted: boolean) {
    const { id, topics, votes, state, error } = item;
    return { id, topics, votes, state, error, voted };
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
    if (duplicate) {
      if (duplicate.automatic) {
        duplicate.automatic = false;
        this.publish();
      }
      return this.view(
        duplicate,
        Boolean(
          this.db
            .prepare("SELECT 1 FROM votes WHERE item = ? AND session = ?")
            .get(duplicate.id, session),
        ),
      );
    }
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
    if (this.data.queue.filter(active).length >= 25)
      throw new StationError(
        429,
        "The queue is full. Try again after the next case.",
      );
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
        item.state = "ready";
      } else {
        item.state = "failed";
        item.error = `Wikipedia lookup is offline. Try ${samples.map((episode) => episode.topics.join(" + ")).join(", ")}.`;
      }
    }
    this.transaction(() => {
      this.db
        .prepare("INSERT INTO submissions VALUES (?, ?)")
        .run(client, this.now());
      this.data.queue.push(item);
      this.prune();
    });
    this.tick();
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

  private transaction(run: () => void) {
    const before = structuredClone(this.data);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      run();
      this.data.sequence++;
      this.persist();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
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
    action: "skip" | "hold" | "resume" | "reject" | "standby" | "cut",
    id?: string,
  ) {
    switch (action) {
      case "skip":
        this.advance();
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
        const playing = item.state === "playing";
        item.state = "rejected";
        item.error = "Rejected by the producer.";
        if (playing) {
          this.data.playingItem = undefined;
          this.advance();
          return;
        }
        break;
      }
    }
    this.publish();
  }

  private advance() {
    const { episode, playingItem, history } = this.data;
    this.data.history = [
      episode,
      ...history.filter((entry) => entry.id !== episode.id),
    ].slice(0, 20);
    const prior = this.data.queue.find((item) => item.id === playingItem);
    if (prior) prior.state = "archived";
    const queued = this.sorted("ready")[0];
    if (queued?.episode) {
      queued.state = "playing";
      this.data.episode = queued.episode;
    } else {
      this.data.sampleIndex = (this.data.sampleIndex + 1) % samples.length;
      if (samples[this.data.sampleIndex]?.id === episode.id)
        this.data.sampleIndex = (this.data.sampleIndex + 1) % samples.length;
      this.data.episode = samples[this.data.sampleIndex]!;
    }
    this.data.playingItem = queued?.id;
    this.data.startedAtMs = this.now();
    this.data.state = "playing";
    this.data.heldMs = 0;
    this.publish();
  }

  tick() {
    if (this.closed) return;
    if (
      this.data.state === "playing" &&
      this.now() - this.data.startedAtMs >= duration(this.data.episode)
    )
      this.advance();
    if (!this.live || this.preparing) return;
    let item: Item | undefined = this.sorted("proposed")[0];
    if (
      !item &&
      this.sorted("ready").length < 2 &&
      this.nextSuggestionAt <= this.now()
    )
      item = this.suggest();
    if (!item) return;
    this.preparing = true;
    this.pending = this.research(item).finally(() => {
      this.preparing = false;
    });
  }

  private suggest() {
    this.nextSuggestionAt = this.now() + 30_000;
    const used = new Set(
      [...this.data.history, this.data.episode].flatMap((episode) =>
        episode.topics.map(titleKey),
      ),
    );
    const titles = [
      ...new Set([
        ...this.feed.recent.map((edit) => edit.title),
        ...safeTopics,
      ]),
    ].sort(
      (a, b) => Number(used.has(titleKey(a))) - Number(used.has(titleKey(b))),
    );
    for (const [index, left] of titles.entries()) {
      const right = titles
        .slice(index + 1)
        .find(
          (title) =>
            titleKey(left) !== titleKey(title) &&
            !this.data.queue.some(
              (item) => pairKey(item.topics) === pairKey([left, title]),
            ),
        );
      if (!right) continue;
      const item: Item = {
        id: randomUUID(),
        topics: [left, right],
        votes: 0,
        state: "proposed",
        automatic: true,
      };
      this.data.queue.push(item);
      this.prune();
      return item;
    }
  }

  private async research(item: Item) {
    const state = (value: QueueState) => {
      if (this.closed || item.state === "rejected") return false;
      item.state = value;
      this.publish();
      return true;
    };
    try {
      if (!state("researching")) return;
      const result = await this.wiki.research(item.topics, this.data.history);
      if (!state("writing")) return;
      const template = researchedEpisode(
        item.id,
        result.topics,
        result.evidence,
      );
      let prepared = template;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let stop: (() => void) | undefined;
      try {
        prepared = await Promise.race([
          this.prepare(structuredClone(template)),
          new Promise<never>((_, reject) => {
            stop = () => reject(new Error("Station stopped"));
            this.closing.signal.addEventListener("abort", stop, { once: true });
            timeout = setTimeout(
              () => reject(new Error("Provider preparation timed out")),
              125_000,
            );
          }),
        ]);
      } catch {
        if (!this.closed && item.state !== "rejected")
          this.data.lastError =
            "Provider preparation failed. Using the verified template.";
      } finally {
        clearTimeout(timeout);
        if (stop) this.closing.signal.removeEventListener("abort", stop);
      }
      if (!state("validating")) return;
      const parsed = episodeSchema.safeParse(prepared);
      const ids = new Set(template.evidence.map((edge) => edge.id));
      const verified =
        parsed.success &&
        parsed.data.cues.every(
          (cue, index, cues) =>
            cue.evidenceIds.every((id) => ids.has(id)) &&
            (index === 0
              ? cue.startMs === 0
              : cue.startMs >=
                cues[index - 1]!.startMs + cues[index - 1]!.durationMs),
        ) &&
        duration(parsed.data) <= 120_000;
      if (!verified)
        this.data.lastError =
          "Provider output failed validation. Using the verified template.";
      item.episode = verified
        ? { ...template, writer: parsed.data.writer, cues: parsed.data.cues }
        : template;
      state("ready");
    } catch (error) {
      if (this.closed || item.state === "rejected") return;
      item.error =
        error instanceof Error ? error.message : "Case preparation failed.";
      this.data.lastError = item.error;
      state("failed");
    }
  }
}
