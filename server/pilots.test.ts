import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeEpisode, samples } from "../shared/episodes.js";
import times from "../shared/times.json" with { type: "json" };
import { duration } from "./station.js";

const ORIGINAL_PADDING: Record<string, number> = {
  question: 1250,
  trail: 900,
  lead: 80,
  reveal: 2700,
  theory: 1250,
  skeptic: 1200,
  verdict: 1900,
};

const EXPECTED_SAMPLES = [
  {
    id: "001",
    topics: ["Formula One", "Coffee"],
    bridge: "Brazil",
    revisions: [1391908992, 1392147729],
  },
  {
    id: "002",
    topics: ["Penguin", "Volcano"],
    bridge: "Antarctica",
    revisions: [1388707675, 1390785106],
  },
  {
    id: "003",
    topics: ["Chocolate", "Ice cream"],
    bridge: "Mint chocolate chip",
    revisions: [1390883309, 1390807828],
  },
  {
    id: "004",
    topics: ["Formula One", "Chess"],
    bridge: "Baku",
    revisions: [1391908992, 1391507586],
  },
  {
    id: "005",
    topics: ["Pizza", "Banana"],
    bridge: "Fusarium",
    revisions: [1392386070, 1391390377],
  },
] as const;

test("offline pilots preserve sample order, evidence, original timings/audio and stay under 90s", () => {
  assert.deepEqual(
    samples.map((episode) => episode.id),
    EXPECTED_SAMPLES.map((entry) => entry.id),
  );

  const seenExchangeLines = new Set<string>();

  for (const [index, expected] of EXPECTED_SAMPLES.entries()) {
    const episode = samples[index]!;
    assert.equal(episode.origin, "sample");
    assert.equal(episode.writer, "authored");
    assert.deepEqual(episode.topics, expected.topics);
    assert.deepEqual(
      episode.evidence.map((edge) => ({
        id: edge.id,
        from: edge.from,
        to: edge.to,
        revisionId: edge.revisionId,
      })),
      [
        {
          id: "left-link",
          from: expected.topics[0],
          to: expected.bridge,
          revisionId: expected.revisions[0],
        },
        {
          id: "right-link",
          from: expected.topics[1],
          to: expected.bridge,
          revisionId: expected.revisions[1],
        },
      ],
    );

    const cueIds = episode.cues.map((cue) => cue.id);
    assert.equal(new Set(cueIds).size, cueIds.length);
    assert.deepEqual(cueIds.slice(0, 6), [
      "question",
      "trail",
      "lead",
      "reveal",
      "theory",
      "skeptic",
    ]);
    assert.equal(cueIds.at(-1), "verdict");

    const exchange = episode.cues.slice(6, -1);
    assert.ok(
      exchange.length >= 2,
      `Sample ${episode.id} should add host/skeptic exchange cues`,
    );
    assert.ok(exchange.some((cue) => cue.speaker === "host"));
    assert.ok(exchange.some((cue) => cue.speaker === "skeptic"));

    let expectedStart = 0;
    for (const [cueIndex, cue] of episode.cues.entries()) {
      assert.equal(cue.startMs, expectedStart);
      assert.ok(Number.isFinite(cue.durationMs) && cue.durationMs > 0);
      assert.ok(cue.text.trim().length > 0 && cue.text.length <= 400);

      const key = `${episode.id}-${cue.id}`;
      const isOriginal = cueIndex < 6 || cue.id === "verdict";
      if (isOriginal) {
        const recordedMs = (times as Record<string, number>)[key];
        assert.ok(
          typeof recordedMs === "number",
          `Missing duration for ${key}`,
        );
        assert.equal(
          cue.durationMs,
          recordedMs + ORIGINAL_PADDING[cue.id]!,
        );
        assert.equal(cue.audioUrl, `/voices/${key}.mp3`);
        assert.ok(
          existsSync(join(process.cwd(), "public", "voices", `${key}.mp3`)),
          `Missing audio file for ${key}`,
        );
      } else {
        assert.equal(cue.audioUrl, undefined);
        assert.equal((times as Record<string, number>)[key], undefined);
        assert.ok(!seenExchangeLines.has(cue.text));
        seenExchangeLines.add(cue.text);
        const words = cue.text.trim().split(/\s+/).length;
        assert.ok(
          cue.durationMs >= words * 410,
          `Exchange cue ${key} duration too short for speech`,
        );
      }

      expectedStart += cue.durationMs;
    }

    const skeptic = episode.cues[5]!;
    const verdict = episode.cues.at(-1)!;
    assert.ok(verdict.startMs > skeptic.startMs + skeptic.durationMs);
    assert.ok(
      duration(episode) < 90_000,
      `Sample ${episode.id} exceeds 90s (${duration(episode)}ms)`,
    );
  }
});

test("researched template episodes do not inherit pilot exchange lines", () => {
  const episode = makeEpisode("custom-case", ["Alpha", "Beta"], [
    {
      id: "left-link",
      from: "Alpha",
      to: "Gamma",
      revisionId: 100,
      sourceUrl: "https://en.wikipedia.org/w/index.php?oldid=100",
      scope: "page-link",
    },
    {
      id: "right-link",
      from: "Beta",
      to: "Gamma",
      revisionId: 200,
      sourceUrl: "https://en.wikipedia.org/w/index.php?oldid=200",
      scope: "page-link",
    },
  ]);
  assert.deepEqual(
    episode.cues.map((cue) => cue.id),
    ["question", "trail", "lead", "reveal", "theory", "skeptic", "verdict"],
  );
});
