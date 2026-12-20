import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import express from "express";
import { samples } from "../shared/episodes.js";
import type { Episode } from "../shared/types.js";
import { mountStation } from "./http.js";
import { Station } from "./station.js";

function episode(number: number): Episode {
  return {
    ...samples[0]!,
    id: `case-${number}`,
    topics: [`Topic ${number}`, "Coffee"],
    origin: "researched",
    writer: "template",
  };
}

function aired(number: number): Episode {
  return { ...episode(number), caseFileStatus: "aired" };
}

function ready(number: number): Episode {
  return { ...episode(number), caseFileStatus: "ready" };
}

function item(episode: Episode, state: string) {
  return { id: episode.id, topics: episode.topics, votes: 0, state, episode };
}

function seedCheckpoint(db: DatabaseSync, queue: ReturnType<typeof item>[]) {
  db.exec(
    "CREATE TABLE checkpoint (id INTEGER PRIMARY KEY, body TEXT NOT NULL)",
  );
  db.prepare("INSERT INTO checkpoint VALUES (1, ?)").run(
    JSON.stringify({
      sequence: 100,
      episode: samples[0],
      sampleIndex: 0,
      startedAtMs: 0,
      heldMs: 0,
      state: "playing",
      history: Array.from({ length: 20 }, (_, index) => episode(50 - index)),
      queue: [
        ...Array.from({ length: 30 }, (_, index) =>
          item(episode(index + 2), "archived"),
        ),
        ...queue,
      ],
    }),
  );
}

test("backfills retained broadcasts and keeps archived cases across playback and restarts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "davyjones-archive-"));
  const options = { path: join(directory, "station.sqlite"), now: () => 0 };
  const db = new DatabaseSync(options.path);
  seedCheckpoint(db, [
    item(episode(51), "ready"),
    item(episode(52), "ready"),
    item(episode(53), "ready"),
    item(episode(54), "rejected"),
    item({ ...samples[1]!, id: "sample-repeat" }, "archived"),
  ]);
  db.close();
  let station = new Station(options);
  try {
    const backfill = station.caseFiles();
    assert.deepEqual(
      backfill.episodes,
      [ready(53), ready(52), ready(51), ...Array.from({ length: 47 }, (_, index) => aired(50 - index))],
    );
    assert.ok(backfill.next);
    station.producer("skip");
    const first = station.caseFiles();
    assert.deepEqual(first.episodes.slice(0, 3), [ready(53), ready(52), aired(51)]);
    assert.equal(first.next, backfill.next);
    station.producer("skip");
    const page = station.caseFiles();
    assert.deepEqual(
      page.episodes,
      [ready(53), aired(52), aired(51), ...Array.from({ length: 47 }, (_, index) => aired(50 - index))],
    );
    assert.ok(page.next);

    station.producer("skip");
    const older = station.caseFiles(page.next);
    assert.deepEqual(older, { episodes: [aired(3), aired(2)], next: null });
    for (let index = 0; index < 10; index++) station.producer("skip");
    // Prune the oldest finished queue entries as well as rolling the history.
    for (let index = 0; index < 7; index++)
      station.submit(["Bicycle", "Paper"], `client-${index}`, "viewer");
    assert.equal(station.snapshot().history.length, 20);
    assert.ok(!station.snapshot().history.some(({ id }) => id === "case-2"));
    assert.ok(!station.snapshot().queue.some(({ id }) => id === "case-2"));
    assert.deepEqual(station.case("case-2"), episode(2));

    await station.close();
    station = new Station(options);
    assert.deepEqual(station.caseFiles(page.next), older);
    assert.equal(station.caseFiles().episodes[0]?.id, "case-53");
    assert.deepEqual(station.case("case-2"), episode(2));
  } finally {
    await station.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("serves case files cursors and older case sources over HTTP", async () => {
  const db = new DatabaseSync(":memory:");
  seedCheckpoint(db, [
    item(episode(51), "ready"),
    item(episode(52), "ready"),
    item(episode(53), "ready"),
  ]);
  const station = new Station({ path: ":memory:", database: db, now: () => 0 });
  station.producer("skip");
  station.producer("skip");
  const app = express();
  mountStation(app, station);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api`;
    const first = await fetch(`${base}/case-files`);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "no-store");
    const page = await first.json();
    assert.deepEqual(page, station.caseFiles());
    assert.equal(typeof page.next, "number");
    const older = await fetch(`${base}/case-files?before=${page.next}`);
    assert.equal(older.status, 200);
    assert.deepEqual(await older.json(), {
      episodes: [aired(3), aired(2)],
      next: null,
    });
    const direct = await fetch(`${base}/case-files/case-2`);
    assert.equal(direct.status, 200);
    assert.deepEqual(await direct.json(), { episode: aired(2) });
    const upcoming = await fetch(`${base}/case-files/case-53`);
    assert.deepEqual(await upcoming.json(), { episode: ready(53) });
    station.producer("reject", "case-53");
    for (const id of ["ident", "case-53", "missing"]) {
      assert.equal((await fetch(`${base}/case-files/${id}`)).status, 404);
    }
    for (const query of [
      "x",
      "",
      "0",
      "1.5",
      "9007199254740992",
      "1&before=2",
    ]) {
      const invalid = await fetch(`${base}/case-files?before=${query}`);
      assert.equal(invalid.status, 400);
      assert.deepEqual(await invalid.json(), {
        error: "Invalid case files cursor.",
      });
    }
    const sources = await fetch(`${base}/cases/case-2/sources`);
    assert.equal(sources.status, 200);
    assert.deepEqual((await sources.json()).evidence, episode(2).evidence);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await station.close();
  }
});
