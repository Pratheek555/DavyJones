import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { samples } from "../shared/episodes.js";
import { mountStation } from "./http.js";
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
