import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { buildCaseReports } from "../shared/case-reports.js";
import { samples } from "../shared/episodes.js";
import { mountStation } from "./http.js";
import { installProviders, prepare as providerPrepare } from "./providers.js";
import { duration, Station } from "./station.js";

test("five distinct samples and 30 minutes of accelerated coherent station playback", async () => {
  let now = 0;
  const station = new Station({ path: ":memory:", now: () => now });
  try {
    const played: string[] = [];
    for (let index = 0; now < 30 * 60_000; index++) {
      const snap = station.snapshot();
      played.push(snap.episode.id);
      assert.equal(snap.sequence, index);
      assert.equal(snap.startedAtMs, now);
      assert.equal(snap.nextCaseIds[0], samples[(index + 1) % 5]!.id);
      for (const [previous, next] of snap.episode.cues
        .slice(1)
        .map((cue, i) => [snap.episode.cues[i]!, cue] as const)) {
        assert.ok(previous.startMs + previous.durationMs <= next.startMs);
      }
      now += duration(snap.episode);
      station.tick();
    }
    assert.deepEqual(played.slice(0, 6), [
      "001",
      "002",
      "003",
      "004",
      "005",
      "001",
    ]);
    assert.equal(station.snapshot().history.length, 5);
  } finally {
    await station.close();
  }
});

test("offline submissions deduplicate reversed pairs, persist votes and play the verified sample", async () => {
  const path = await mkdtemp(join(tmpdir(), "davyjones-"));
  let now = 1000;
  const options = { path: join(path, "test.sqlite"), now: () => now };
  let station = new Station(options);
  try {
    const item = station.submit([" penguin ", "Volcano"], "client", "viewer");
    assert.equal(item.state, "ready");
    assert.equal(
      station.submit(["volcano", "Penguin"], "client", "viewer").id,
      item.id,
    );
    assert.equal(station.vote(item.id, "viewer").votes, 1);
    assert.equal(station.vote(item.id, "viewer").votes, 1);
    assert.equal(station.vote(item.id, "viewer2").votes, 2);
    assert.match(
      station.submit(["Bicycle", "Paper"], "client", "viewer").error!,
      /offline/,
    );
    await station.close();
    station = new Station(options);
    assert.equal(station.snapshot("viewer").queue[0]?.voted, true);
    assert.equal(station.snapshot("viewer3").queue[0]?.voted, false);
    now += duration(station.snapshot().episode);
    station.tick();
    const snapshot = station.snapshot();
    assert.equal(snapshot.queue[0]?.state, "playing");
    assert.equal(snapshot.episode.id, "002");
    assert.deepEqual(
      snapshot.episode.evidence.map((edge) => [edge.to, edge.revisionId]),
      [
        ["Antarctica", 1388707675],
        ["Antarctica", 1390785106],
      ],
    );
  } finally {
    await station.close();
    await rm(path, { recursive: true, force: true });
  }
});

test("HTTP rejects unauthorized producer access, publishes authoritative SSE snapshots and supports cut, hold, resume, skip, reject", async () => {
  let now = 1000;
  const station = new Station({ path: ":memory:", now: () => now });
  const app = express();
  mountStation(app, station, "server-secret");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api`;
  const events = new AbortController();
  try {
    const post = (route: string, data: unknown, authorization?: string) =>
      fetch(base + route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authorization ? { Authorization: authorization } : {}),
        },
        body: JSON.stringify(data),
      });
    const action = (value: string, id?: string) =>
      post("/producer", { action: value, id }, "Bearer server-secret");
    assert.equal((await post("/producer", { action: "skip" })).status, 401);
    assert.equal(
      (await post("/submit", { topics: ["Coffee", "coffee"] })).status,
      400,
    );
    const submitted = await post("/submit", { topics: ["Penguin", "Volcano"] });
    assert.equal(submitted.status, 202);
    assert.match(submitted.headers.get("set-cookie")!, /HttpOnly/i);
    const { id } = await submitted.json();
    const response = await fetch(base + "/events", { signal: events.signal });
    const viewer = await fetch(base + "/events", { signal: events.signal });
    const read = response.body!.getReader();
    const read2 = viewer.body!.getReader();
    const snap = async (reader = read) => {
      const raw = new TextDecoder().decode((await reader.read()).value);
      return JSON.parse(
        raw
          .split("\n")
          .find((line) => line.startsWith("data: "))!
          .slice(6),
      );
    };
    assert.deepEqual(await snap(), await snap(read2));
    now += 400;
    await action("hold");
    assert.equal((await snap()).heldMs, 400);
    now += 10_000;
    assert.equal((await action("cut")).status, 200);
    assert.equal((await snap()).episode.id, "ident");
    await action("resume");
    assert.equal((await snap()).startedAtMs, now - 400);
    assert.equal(
      (await (await action("reject", id)).json()).queue[0].state,
      "rejected",
    );
    await action("skip");
    const fresh = await fetch(base + "/events", {
      signal: events.signal,
      headers: { "Last-Event-ID": "0" },
    });
    const reconnected = await snap(fresh.body!.getReader());
    assert.equal(reconnected.episode.id, "002");
    assert.equal(reconnected.sequence, station.snapshot().sequence);
    assert.equal((await fetch(base + "/cases/002/sources")).status, 200);
  } finally {
    events.abort();
    server.close();
    server.closeAllConnections();
    await station.close();
  }
});

test("invalid preparation falls back to the verified case and invokes the provider once across viewers", async () => {
  let calls = 0;
  let now = 1000;
  const mockFetch: typeof fetch = async (input) => {
    const query = new URL(String(input)).searchParams;
    if (query.has("oldid"))
      return Response.json({
        parse: { links: [{ title: "Antarctica", ns: 0 }] },
      });
    const titles = query.get("titles")!.split("|");
    return Response.json({
      query: {
        pages: titles.map((title, index) => ({
          title,
          revisions: [{ revid: index + 1 }],
        })),
      },
    });
  };
  const station = new Station({
    path: ":memory:",
    live: true,
    now: () => now,
    fetch: mockFetch,
    prepare: async (episode) => {
      calls++;
      episode.cues[0]!.evidenceIds = ["fabricated-link"];
      return episode;
    },
  });
  try {
    const item = station.submit(["Penguin", "Volcano"], "client", "viewer");
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        stop();
        reject(new Error("Preparation did not finish"));
      }, 1000);
      const stop = station.subscribe(() => {
        const current = station
          .snapshot("viewer")
          .queue.find((entry) => entry.id === item.id);
        if (current?.state !== "ready" && current?.state !== "failed") return;
        stop();
        clearTimeout(timer);
        resolve();
      });
    });
    assert.equal(station.snapshot("viewer").queue[0]?.state, "ready");
    assert.deepEqual(
      station.snapshot("viewer2").next,
      station.snapshot("viewer").next,
    );
    assert.match(station.snapshot().lastError!, /failed validation/);
    now += duration(station.snapshot().episode);
    station.tick();
    assert.equal(station.snapshot().episode.id, item.id);
    assert.equal(calls, 1);
    assert.ok(
      station
        .snapshot()
        .episode.cues.some((cue) => cue.text.startsWith("Antarctica.")),
    );
    assert.ok(
      station
        .snapshot()
        .episode.cues.every(
          (cue) => !cue.evidenceIds.includes("fabricated-link"),
        ),
    );
  } finally {
    await station.close();
  }
});

function createWikiMock(options?: {
  failTitles?: Set<string>;
  redirects?: Record<string, string>;
  bridgeFor?: (title: string) => string;
}): typeof fetch {
  let nextRev = 100;
  const revToTitle = new Map<number, string>();
  const titleToRev = new Map<string, number>();
  return async (input) => {
    const query = new URL(String(input)).searchParams;
    if (query.get("list") === "recentchanges") {
      return Response.json({ query: { recentchanges: [] } });
    }
    if (query.get("list") === "prefixsearch") {
      return Response.json({ query: { prefixsearch: [] } });
    }
    if (query.get("list") === "backlinks") {
      return Response.json({ query: { backlinks: [] } });
    }
    if (query.has("oldid")) {
      const rev = Number(query.get("oldid"));
      const title = revToTitle.get(rev) ?? "Unknown";
      if (options?.failTitles?.has(title)) {
        return Response.json({ parse: { title, links: [] } });
      }
      const bridge = options?.bridgeFor?.(title) ?? "Observatory";
      if (query.get("prop") === "text") {
        return Response.json({
          parse: {
            text: `<p>Connected via <a href="/wiki/${encodeURIComponent(bridge)}">${bridge}</a>.</p>`,
          },
        });
      }
      return Response.json({
        parse: {
          title,
          links: [{ title: bridge, ns: 0 }],
        },
      });
    }
    const requested = (query.get("titles") ?? "").split("|").filter(Boolean);
    const redirects: { from: string; to: string }[] = [];
    const canonicalTitles = new Set<string>();
    for (const raw of requested) {
      const target = options?.redirects?.[raw] ?? raw;
      if (target !== raw) redirects.push({ from: raw, to: target });
      canonicalTitles.add(target);
    }
    const pages = [...canonicalTitles].map((title) => {
      if (options?.failTitles?.has(title)) {
        return { title, missing: true };
      }
      let revid = titleToRev.get(title);
      if (!revid) {
        revid = nextRev++;
        titleToRev.set(title, revid);
        revToTitle.set(revid, title);
      }
      return { title, revisions: [{ revid }] };
    });
    return Response.json({
      query: {
        ...(redirects.length ? { redirects } : {}),
        pages,
      },
    });
  };
}

test("research reaches public Case Files after Director approval and keeps its citations on air", async () => {
  let releaseWriter!: () => void;
  const writing = new Promise<void>((resolve) => {
    releaseWriter = resolve;
  });
  const station = new Station({
    path: ":memory:",
    live: true,
    now: () => 1000,
    fetch: createWikiMock({ bridgeFor: () => "Observatory" }),
    prepare: async (episode) => {
      await writing;
      return episode;
    },
  });
  const app = express();
  mountStation(app, station);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/case-files`;
    const item = station.submit(["Violin", "Lighthouse"], "a", "viewer");
    const detail = `${base}/${encodeURIComponent(item.id)}`;
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((entry) => entry.id === item.id)?.state ===
        "synthesizing",
      10_000,
    );
    assert.equal((await fetch(detail)).status, 404);
    assert.deepEqual((await (await fetch(base)).json()).episodes, []);

    releaseWriter();
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((entry) => entry.id === item.id)
          ?.state === "ready",
      10_000,
    );
    const response = await fetch(detail);
    assert.equal(response.status, 200);
    const { episode } = await response.json();
    assert.equal(episode.caseFileStatus, "ready");
    assert.equal(episode.origin, "researched");
    assert.equal(episode.evidence.length, 2);
    const report = buildCaseReports([episode]).find(({ id }) => id === item.id);
    assert.ok(report);
    assert.match(report.summary, /Observatory/);
    assert.deepEqual(
      report.sources.map(({ url }) => url),
      episode.evidence.map(
        ({ revisionId }: { revisionId: number }) =>
          `https://en.wikipedia.org/w/index.php?oldid=${revisionId}`,
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(episode),
      /"inbox"|"memory"|"assignment"/,
    );
    const { episodes: ready } = await (await fetch(base)).json();
    assert.deepEqual(ready, [episode]);

    station.producer("skip");
    assert.equal(station.snapshot().episode.id, item.id);
    const { episodes: aired } = await (await fetch(base)).json();
    assert.deepEqual(aired, [{ ...episode, caseFileStatus: "aired" }]);
  } finally {
    releaseWriter();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await station.close();
  }
});

async function waitForStation(
  station: Station,
  predicate: () => boolean,
  timeoutMs = 2000,
) {
  if (predicate()) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error("Timed out waiting for station condition"));
    }, timeoutMs);
    const check = () => {
      if (!predicate()) return;
      stop();
      clearTimeout(timer);
      resolve();
    };
    const stop = station.subscribe(check);
    check();
  });
}

test("newsroom produce runs before prepare, rejects null, retains editorial metadata through validation and exposes editorial on queue snapshot", async () => {
  let now = 2000;
  let prepareCalls = 0;
  let sawEditorialInPrepare = false;
  const station = new Station({
    path: ":memory:",
    live: true,
    now: () => now,
    fetch: createWikiMock({
      bridgeFor: (title) =>
        title === "Observatory" ? "Astronomy" : "Observatory",
    }),
    prepare: async (episode) => {
      prepareCalls++;
      sawEditorialInPrepare = Boolean(
        episode.editorial &&
        episode.editorial.score > 0 &&
        episode.editorial.pitches.length >= 3,
      );
      let start = 0;
      const cues = episode.cues.map((cue, idx) => {
        const durationMs = cue.durationMs + 100;
        const nextCue = {
          ...cue,
          audioUrl: `/audio/synth-${idx}.wav`,
          startMs: start,
          durationMs,
        };
        start += durationMs;
        return nextCue;
      });
      // Simulate a voice wrapper that omits `editorial` on the returned object:
      const stripped = { ...episode, cues };
      delete stripped.editorial;
      return stripped;
    },
  });
  try {
    const accepted = station.submit(
      ["Telescope", "Accordion"],
      "client-a",
      "viewer-a",
    );
    // Submitting the currently playing pair ("Formula One" x "Coffee") is rejected by newsroom.produce returning null:
    const rejected = station.submit(
      ["Formula One", "Coffee"],
      "client-a",
      "viewer-a",
    );
    await waitForStation(station, () => {
      const q = station.snapshot("viewer-a").queue;
      const a = q.find((entry) => entry.id === accepted.id);
      const r = q.find((entry) => entry.id === rejected.id);
      return a?.state === "ready" && r?.state === "rejected";
    });

    assert.equal(sawEditorialInPrepare, true);
    assert.equal(prepareCalls, 1);

    const snap = station.snapshot("viewer-a");
    const queuedAccepted = snap.queue.find((entry) => entry.id === accepted.id);
    const queuedRejected = snap.queue.find((entry) => entry.id === rejected.id);

    assert.ok(queuedAccepted?.editorial);
    assert.equal(typeof queuedAccepted.editorial.score, "number");
    assert.ok(queuedAccepted.editorial.format.length > 0);
    assert.ok(queuedAccepted.editorial.pitches.length >= 3);
    assert.ok(queuedAccepted.editorial.reason.length > 0);

    assert.equal(queuedRejected?.state, "rejected");
    assert.match(queuedRejected?.error ?? "", /editorial/i);
    assert.equal(queuedRejected?.editorial, undefined);
    const decision = station
      .agentMessages()
      .find((entry) => entry.caseId === rejected.id);
    assert.equal(decision?.from, "Editor");
    assert.equal(decision?.to, "Scout");
    assert.match(decision!.message, /did not pass editorial review/);

    const nextEpisode = snap.next.find((ep) => ep.id === accepted.id);
    assert.ok(nextEpisode?.editorial);
    assert.deepEqual(nextEpisode.editorial, queuedAccepted.editorial);
    assert.ok(
      nextEpisode.cues.every((cue) =>
        cue.audioUrl?.startsWith("/audio/synth-"),
      ),
    );
  } finally {
    await station.close();
  }
});

test("legacy paid OpenAI writer skips editorial episodes while preserving voice audio", async (t) => {
  const keys = [
    "PRODUCER_SECRET",
    "AVATAR_ENABLED",
    "PAID_REQUEST_LIMIT",
    "OPENAI_API_KEY",
    "WRITER_ENABLED",
    "VOICE_ENABLED",
  ] as const;
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  });
  Object.assign(process.env, {
    PRODUCER_SECRET: "editorial-secret",
    AVATAR_ENABLED: "false",
    PAID_REQUEST_LIMIT: "5",
    OPENAI_API_KEY: "fake-key",
    WRITER_ENABLED: "true",
    VOICE_ENABLED: "false",
  });

  const app = express();
  app.use(express.json());
  installProviders(app);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  const realFetch = global.fetch;
  let openAiCalls = 0;
  t.mock.method(global, "fetch", async () => {
    openAiCalls++;
    return Response.json({
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                theory: "Old paid writer overwrote the script.",
                skeptic: "Old paid skeptic overwrote the rebuttal.",
                evidenceIds: samples[0]!.evidence.map((e) => e.id),
              }),
            },
          ],
        },
      ],
    });
  });

  const leaseRes = await realFetch(
    `http://127.0.0.1:${address.port}/api/studio`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer editorial-secret",
        "Content-Type": "application/json",
      },
      body: "{}",
    },
  );
  assert.equal(leaseRes.status, 200);

  const editorialSample = {
    ...structuredClone(samples[1]!),
    origin: "researched" as const,
    writer: "template" as const,
    editorial: {
      score: 86,
      format: "heist",
      pitches: ["Pitch one", "Pitch two", "Pitch three"],
      reason: "Newsroom selected heist.",
    },
  };
  const out = await providerPrepare(editorialSample);
  assert.equal(openAiCalls, 0);
  assert.deepEqual(out, editorialSample);

  // Also verify Station's validation guard blocks any custom legacy writer returning writer="openai" from altering editorial script lines while keeping matching voice audio:
  const station = new Station({
    path: ":memory:",
    live: true,
    fetch: createWikiMock(),
    prepare: async (ep) => {
      const mutated = structuredClone(ep);
      mutated.writer = "openai";
      let offset = 0;
      for (const cue of mutated.cues) {
        cue.startMs = offset;
        if (cue.shot === "cutaway") {
          cue.text = "Our fictional theory? Tampered by legacy writer.";
        } else {
          cue.audioUrl = `/audio/${cue.id}.wav`;
        }
        offset += cue.durationMs;
      }
      return mutated;
    },
  });
  try {
    const item = station.submit(["Violin", "Lighthouse"], "client", "viewer");
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((q) => q.id === item.id)?.state ===
        "ready",
    );
    const readyEp = station.snapshot().next.find((ep) => ep.id === item.id)!;
    assert.equal(readyEp.writer, "template");
    assert.ok(readyEp.editorial);
    assert.ok(
      readyEp.cues.every((c) => !c.text.includes("Tampered by legacy writer")),
    );
    const revealCue = readyEp.cues.find((c) => c.shot === "reveal")!;
    assert.equal(revealCue.audioUrl, `/audio/${revealCue.id}.wav`);
  } finally {
    await station.close();
  }
});

test("bounded concurrent preparation, redirect duplicate rejection, proactive buffer replenishment and durable restart recovery", async () => {
  const dir = await mkdtemp(join(tmpdir(), "davyjones-newsroom-"));
  const dbPath = join(dir, "station.sqlite");
  let now = 5_000;

  let activePrepares = 0;
  let maxConcurrentPrepares = 0;
  const gates: (() => void)[] = [];
  const gateWaiters = new Set<() => void>();
  const waitForGates = async (count: number) => {
    if (gates.length >= count) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        gateWaiters.delete(check);
        reject(new Error(`Timed out waiting for ${count} prepare gates`));
      }, 2000);
      const check = () => {
        if (gates.length < count) return;
        gateWaiters.delete(check);
        clearTimeout(timer);
        resolve();
      };
      gateWaiters.add(check);
    });
  };

  const wikiMock = createWikiMock({
    failTitles: new Set(["Origami"]),
    redirects: { "Fiddle instrument": "Violin" },
    bridgeFor: () => "Venetian glass",
  });

  let station = new Station({
    path: dbPath,
    live: true,
    now: () => now,
    fetch: wikiMock,
    concurrency: 2,
    bufferSize: 3,
    prepare: async (ep) => {
      activePrepares++;
      maxConcurrentPrepares = Math.max(maxConcurrentPrepares, activePrepares);
      await new Promise<void>((resolve) => {
        gates.push(resolve);
        for (const notify of gateWaiters) notify();
      });
      activePrepares--;
      let offset = 0;
      return {
        ...ep,
        cues: ep.cues.map((c) => {
          const next = {
            ...c,
            audioUrl: `/audio/${ep.id}-${c.id}.wav`,
            startMs: offset,
          };
          offset += c.durationMs;
          return next;
        }),
      };
    },
  });

  try {
    // 1. Submit 3 audience requests + 1 redirect duplicate; concurrency must stay bounded at 2
    const s1 = station.submit(["Violin", "Lighthouse"], "c1", "v1");
    const s2 = station.submit(["Telescope", "Sundial"], "c1", "v2");
    const s3 = station.submit(["Bonsai", "Typewriter"], "c1", "v3");
    const dupAlias = station.submit(
      ["Fiddle instrument", "Lighthouse"],
      "c2",
      "v4",
    );

    await waitForGates(2);
    assert.equal(activePrepares, 2);
    assert.equal(maxConcurrentPrepares, 2);
    assert.equal(
      station.snapshot().queue.find((q) => q.id === s3.id)?.state,
      "proposed",
    );

    // Release first two gates -> s3 and dupAlias run; dupAlias resolves to Violin x Lighthouse and is rejected as duplicate
    gates.splice(0).forEach((release) => release());
    await waitForGates(1);
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((q) => q.id === dupAlias.id)?.state ===
          "rejected" &&
        station.snapshot().queue.filter((q) => q.state === "ready").length ===
          2,
    );
    assert.equal(maxConcurrentPrepares, 2);

    // Close station while s3 is mid-synthesis and s1 & s2 are durable "ready" in SQLite!
    await station.close();
    gates.splice(0).forEach((release) => release());
  } finally {
    gates.splice(0).forEach((release) => release());
    await station.close().catch(() => {});
  }

  // Advance clock past initial sample episode so restart immediately promotes durable ready episode
  now += 120_000;
  let postRestartPrepareCalls = 0;
  let rejectFirstAuto = true;
  station = new Station({
    path: dbPath,
    live: true,
    now: () => now,
    fetch: wikiMock,
    concurrency: 2,
    bufferSize: 3,
    produce: (ep, recent) => {
      // Simulate one editorial null rejection on an automatic suggestion to verify non-stalling recovery
      if (
        rejectFirstAuto &&
        !(
          (ep.topics[0] === "Bonsai" && ep.topics[1] === "Typewriter") ||
          (ep.topics[0] === "Violin" && ep.topics[1] === "Lighthouse") ||
          (ep.topics[0] === "Telescope" && ep.topics[1] === "Sundial")
        )
      ) {
        rejectFirstAuto = false;
        return null;
      }
      return {
        ...ep,
        editorial: {
          score: 80 + (recent.length % 10),
          format:
            recent[0]?.editorial?.format === "heist" ? "rivalry" : "heist",
          pitches: ["Pitch A", "Pitch B", "Pitch C"],
          reason: "Verified after restart",
        },
      };
    },
    prepare: async (ep) => {
      postRestartPrepareCalls++;
      return ep;
    },
  });

  try {
    const bootSnap = station.snapshot();
    // Durable ready item s1 immediately went on air without re-running prepare, preserving its editorial & voice audio!
    assert.deepEqual(bootSnap.episode.topics, ["Violin", "Lighthouse"]);
    assert.ok(bootSnap.episode.editorial);
    assert.ok(
      bootSnap.episode.cues.every((c) => c.audioUrl?.startsWith("/audio/")),
    );
    // Durable ready item s2 stayed ready in the buffer without re-running prepare!
    assert.equal(bootSnap.next[0]?.topics.join(" × "), "Telescope × Sundial");
    assert.ok(bootSnap.next[0]?.editorial);
    assert.equal(postRestartPrepareCalls, 0);

    // Tick triggers proactive replenishment + re-runs any interrupted item up to bufferSize = 3
    station.tick();
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.filter((q) => q.state === "ready").length >= 3,
      3000,
    );

    const filled = station.snapshot();
    const readyItems = filled.queue.filter((q) => q.state === "ready");
    assert.equal(readyItems.length, 3);
    const pairKeys = readyItems.map((q) =>
      JSON.stringify(q.topics.map((t) => t.toLowerCase()).sort()),
    );
    assert.equal(new Set(pairKeys).size, 3);
    assert.ok(readyItems.every((q) => Boolean(q.editorial)));
  } finally {
    await station.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("wikipedia research failures and corrupted checkpoints recover without blocking subsequent cases", async () => {
  const dir = await mkdtemp(join(tmpdir(), "davyjones-recover-"));
  const dbPath = join(dir, "station.sqlite");
  let now = 10_000;
  let failNetwork = true;

  const flakyWiki = createWikiMock({
    bridgeFor: () => "Observatory",
  });
  const station = new Station({
    path: dbPath,
    live: true,
    now: () => now,
    concurrency: 2,
    bufferSize: 2,
    fetch: async (input, init) => {
      if (failNetwork) throw new Error("Simulated Wikipedia outage");
      return flakyWiki(input, init);
    },
  });

  try {
    const failedSub = station.submit(["Owl", "Glass"], "client-1", "viewer-1");
    // Trigger proactive discovery during outage; consecutive failures should back off cleanly without hanging
    station.tick();
    await waitForStation(
      station,
      () =>
        station.snapshot("viewer-1").queue.find((q) => q.id === failedSub.id)
          ?.state === "failed",
    );

    // Restore network and submit a valid case; queue must not be blocked by prior failures
    failNetwork = false;
    const recovered = station.submit(["Kite", "Paper"], "client-1", "viewer-1");
    await waitForStation(
      station,
      () =>
        station.snapshot("viewer-1").queue.find((q) => q.id === recovered.id)
          ?.state === "ready",
    );
    const snap = station.snapshot("viewer-1");
    const readyItem = snap.queue.find((q) => q.id === recovered.id);
    assert.equal(readyItem?.state, "ready");
    assert.ok(readyItem?.editorial);
  } finally {
    await station.close();
  }

  // Corrupt the SQLite checkpoint row and verify Station recovers to a playable state on boot
  const { DatabaseSync } = await import("node:sqlite");
  const rawDb = new DatabaseSync(dbPath);
  const saved = rawDb
    .prepare("SELECT body FROM checkpoint WHERE id = 1")
    .get()!;
  const damaged = JSON.parse(String(saved.body));
  damaged.memory.Scout = [{ topics: null }];
  damaged.queue[0].state = "writing";
  damaged.queue[0].work = { assignment: { role: "Unknown" } };
  rawDb
    .prepare("UPDATE checkpoint SET body = ? WHERE id = 1")
    .run(JSON.stringify(damaged));
  const partial = new Station({ path: dbPath, now: () => now });
  assert.equal(
    partial.agentDesk().agents.find((agent) => agent.role === "Scout")?.memory
      .length,
    0,
  );
  assert.match(
    partial.snapshot().queue[0]!.error!,
    /invalid saved agent assignment/,
  );
  await partial.close();
  rawDb.prepare("UPDATE checkpoint SET body = ? WHERE id = 1").run("{broken");
  rawDb.close();

  const rebooted = new Station({ path: dbPath, now: () => now });
  try {
    const snap = rebooted.snapshot();
    assert.equal(snap.state, "playing");
    assert.equal(snap.episode.id, "001");
    assert.match(snap.lastError ?? "", /corrupted/i);
  } finally {
    await rebooted.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("agent handoffs follow an autonomous case from scouting through air and stay private across restarts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agent-messages-"));
  let now = 10_000;
  const options = {
    path: join(dir, "station.sqlite"),
    now: () => now,
    live: true,
    bufferSize: 1,
    fetch: createWikiMock({ bridgeFor: () => "Observatory" }),
  };
  let station = new Station({
    ...options,
    prepare: async (episode, report) => {
      report("Writer", "Editor", "Draft is ready for review.");
      return episode;
    },
  });
  try {
    station.tick();
    await waitForStation(station, () =>
      station.snapshot().queue.some((q) => q.state === "ready"),
    );
    const id = station.snapshot().next[0]!.id;
    now += duration(station.snapshot().episode);
    station.tick(false);
    assert.equal(station.snapshot().episode.id, id);
    const timeline = station
      .agentMessages()
      .filter((entry) => entry.caseId === id)
      .reverse();
    assert.deepEqual(
      timeline.map((entry) => [entry.from, entry.to]),
      [
        ["Scout", "Researcher"],
        ["Researcher", "Showrunner"],
        ["Showrunner", "Skeptic"],
        ["Skeptic", "Director"],
        ["Director", "Editor"],
        ["Editor", "Writer"],
        ["Writer", "Editor"],
        ["Writer", "Verifier"],
        ["Verifier", "Director"],
        ["Director", "Scout"],
      ],
    );
    assert.match(timeline[1]!.message, /Observatory/);
    assert.equal(timeline.at(-1)!.at, now);
    assert.doesNotMatch(
      JSON.stringify(station.snapshot()),
      /Draft is ready for review/,
    );
    assert.deepEqual(station.chatHistory(), []);
    const before = station.agentMessages();
    await station.close();
    station = new Station(options);
    assert.deepEqual(station.agentMessages(), before);
    for (let i = 0; i < 201; i++) station.producer("skip");
    const latest = station.agentMessages();
    assert.equal(latest.length, 200);
    assert.equal(
      station.agentDesk().agents.find((agent) => agent.role === "Director")
        ?.memory.length,
      12,
    );
    assert.equal(latest[0]!.id, before[0]!.id + 201);
    assert.equal(latest.at(-1)!.id, before[0]!.id + 2);
  } finally {
    await station.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("independent inboxes persist revisions and the director requests variety across restarts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "desk-inboxes-"));
  const options = {
    path: join(dir, "station.sqlite"),
    live: true,
    fetch: createWikiMock({ bridgeFor: () => "Observatory" }),
  };
  let preparations = 0;
  const produce: NonNullable<
    import("./station.js").StationOptions["produce"]
  > = (ep, _recent, exclude) => {
    const first = ep.topics.includes("Violin");
    const format = first === Boolean(exclude) ? "heist" : "rivalry";
    return {
      ...ep,
      editorial: {
        score: first && !exclude ? 67 : 93,
        format,
        pitches: [ep.id + format, "Second", "Third"],
        reason: "Mock pitch for " + format,
      },
    };
  };
  let started!: () => void;
  const writing = new Promise<void>((resolve) => {
    started = resolve;
  });
  let station = new Station({
    ...options,
    produce,
    prepare: async () => {
      preparations++;
      started();
      return new Promise(() => {});
    },
  });
  try {
    const first = station.submit(["Violin", "Lighthouse"], "a", "a");
    await writing;
    const desk = station.agentDesk();
    assert.equal(desk.agents.length, 8);
    assert.equal(
      desk.agents.find((a) => a.role === "Writer")?.inbox[0]?.busy,
      true,
    );
    assert.equal(
      desk.agents.find((a) => a.role === "Showrunner")?.memory.length,
      2,
    );
    assert.equal(
      desk.messages.filter((m) => m.from === "Skeptic" && m.to === "Showrunner")
        .length,
      1,
    );
    assert.ok(
      desk.messages.some((m) => m.message.includes("Accepted revision")),
    );
    assert.doesNotMatch(
      JSON.stringify(station.snapshot()),
      /"inbox"|"memory"|"assignment"|writerStarted/,
    );
    await station.close();
    station = new Station({
      ...options,
      produce,
      prepare: async (ep) => {
        preparations++;
        return ep;
      },
    });
    const recovered = station.agentDesk().agents;
    assert.equal(
      recovered.find((a) => a.role === "Writer")?.inbox[0]?.caseId,
      first.id,
    );
    assert.equal(
      recovered.find((a) => a.role === "Showrunner")?.memory.length,
      2,
    );
    station.tick(false);
    await waitForStation(
      station,
      () => station.snapshot().queue[0]?.state === "ready",
    );
    assert.equal(preparations, 1);
    assert.equal(station.snapshot().queue[0]?.editorial?.format, "heist");
    const other = station.submit(["Telescope", "Sundial"], "b", "b");
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((q) => q.id === other.id)?.state ===
        "ready",
    );
    assert.equal(preparations, 2);
    assert.ok(
      station
        .agentMessages()
        .some(
          (m) =>
            m.caseId === other.id &&
            m.from === "Director" &&
            m.to === "Showrunner",
        ),
    );
    assert.equal(
      station.snapshot().queue.find((q) => q.id === other.id)?.editorial
        ?.format,
      "rivalry",
    );
    assert.ok(
      station
        .agentDesk()
        .agents.every((a) => a.memory.length && !a.inbox.length),
    );
  } finally {
    await station.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("a slow writer does not block another case and rejection cancels its assignment", async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const station = new Station({
    path: ":memory:",
    live: true,
    concurrency: 2,
    fetch: createWikiMock({ bridgeFor: () => "Observatory" }),
    prepare: async (ep) => {
      if (ep.topics.includes("Violin")) await waiting;
      return ep;
    },
  });
  try {
    const slow = station.submit(["Violin", "Lighthouse"], "a", "a");
    const fast = station.submit(["Telescope", "Sundial"], "b", "b");
    await waitForStation(
      station,
      () =>
        station.snapshot().queue.find((q) => q.id === fast.id)?.state ===
        "ready",
    );
    const writer = () =>
      station.agentDesk().agents.find((a) => a.role === "Writer")!;
    assert.equal(writer().inbox[0]?.caseId, slow.id);
    station.producer("reject", slow.id);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(writer().inbox.length, 0);
    assert.equal(
      station.snapshot().queue.find((q) => q.id === slow.id)?.state,
      "rejected",
    );
    assert.ok(
      !station
        .agentMessages()
        .some((m) => m.caseId === slow.id && m.from === "Verifier"),
    );
  } finally {
    release();
    await station.close();
  }
});

test("demo takes live requests from pinned chat to the air and recovers the library", async () => {
  const dir = await mkdtemp(join(tmpdir(), "demo-live-"));
  let now = 100000;
  const options = {
    path: join(dir, "demo.sqlite"),
    live: true,
    demo: true,
    now: () => now,
    fetch: createWikiMock({ bridgeFor: () => "Observatory" }),
  };
  let station = new Station(options);
  try {
    const open = station.snapshot().episode;
    assert.equal(open.id, "debate");
    assert.ok(open.cues.every((c) => c.audioUrl));
    const events: string[] = [];
    station.subscribeChat((m) => events.push(m.text));
    const a = station.submit(["Penguin", "Volcano"], "a", "one");
    await waitForStation(
      station,
      () => station.snapshot().queue[0]?.state === "ready",
    );
    const b = station.submit(["Pizza", "Banana"], "b", "two");
    await waitForStation(
      station,
      () => station.snapshot().queue[1]?.state === "ready",
    );
    assert.deepEqual(events, ["Penguin × Volcano", "Pizza × Banana"]);
    assert.equal(station.chatHistory()[0]?.caseId, a.id);
    assert.ok(
      station
        .agentMessages()
        .some((m) => m.caseId === a.id && m.from === "Verifier"),
    );
    const slot = () =>
      station.snapshot().queue.find((q) => q.id === b.id)?.airAt;
    assert.equal(
      slot(),
      now + duration(open) + duration(station.snapshot().next[0]!),
    );
    station.vote(b.id, "viewer");
    assert.equal(slot(), now + duration(open));
    station.producer("hold");
    assert.equal(slot(), undefined);
    now += 18000;
    station.producer("resume");
    assert.equal(slot(), now + duration(open));
    now += duration(open);
    station.tick(false);
    assert.equal(station.snapshot().episode.id, b.id);
    station.producer("skip");
    assert.equal(station.snapshot().episode.id, a.id);
    await station.close();
    station = new Station(options);
    assert.equal(station.chatHistory()[1]?.caseId, b.id);
    station.producer("skip");
    assert.equal(station.snapshot().episode.id, b.id);
    station.producer("opener");
    assert.equal(station.snapshot().episode.id, "debate");
  } finally {
    await station.close();
    await rm(dir, { recursive: true, force: true });
  }
});
