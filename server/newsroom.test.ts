import assert from "node:assert/strict";
import { test } from "node:test";
import { makeEpisode, samples } from "../shared/episodes.js";
import type { Cue, Editorial, Episode, Evidence } from "../shared/types.js";
import { produce } from "./newsroom.js";
import { duration, Station } from "./station.js";

type EditorialEpisode = Episode & { editorial?: Editorial };

const VALID_SHOTS = new Set<Cue["shot"]>([
  "studio",
  "board",
  "reveal",
  "cutaway",
  "skeptic",
  "verdict",
]);
const VALID_SPEAKERS = new Set<Cue["speaker"]>(["host", "skeptic", "none"]);
const VALID_KINDS = new Set<Cue["kind"]>([
  "question",
  "evidence",
  "fiction",
  "correction",
]);

function makeEv(
  id: string,
  from: string,
  to: string,
  revisionId: number,
  scope: Evidence["scope"] = "body",
): Evidence {
  return {
    id,
    from,
    to,
    revisionId,
    scope,
    sourceUrl: `https://en.wikipedia.org/w/index.php?oldid=${revisionId}`,
  };
}

function makeMultiHopEpisode(
  id: string,
  topics: [string, string],
  evidence: Evidence[],
): Episode {
  const base = makeEpisode(id, topics, evidence);
  const reveal = base.cues.find((cue) => cue.shot === "reveal")!;
  const verdict = base.cues.find((cue) => cue.shot === "verdict")!;
  const describe = (edge: Evidence) => `${edge.to} is linked from ${edge.from}.`;
  reveal.text = describe(evidence[0]!);
  reveal.evidenceIds = [evidence[0]!.id];
  const extras: Cue[] = evidence.slice(1).map((edge) => ({
    ...reveal,
    id: `reveal-${edge.id}`,
    text: describe(edge),
    evidenceIds: [edge.id],
  }));
  base.cues.splice(base.cues.indexOf(reveal) + 1, 0, ...extras);
  verdict.text = `${["One real link", "Two real links", "Three real links", "Four real links"][evidence.length - 1]}. Zero evidence for that theory. What should we investigate next?`;
  verdict.evidenceIds = evidence.map((edge) => edge.id);
  return base;
}

function assertValidProducedEpisode(
  original: Episode,
  produced: EditorialEpisode,
  bridgeNeedle?: string,
) {
  assert.equal(produced.id, original.id);
  assert.deepEqual(produced.topics, original.topics);
  assert.equal(produced.writer, "template");
  assert.deepEqual(produced.evidence, original.evidence);

  const editorial = produced.editorial;
  assert.ok(editorial, "editorial metadata should be attached");
  assert.equal(typeof editorial.score, "number");
  assert.ok(editorial.score >= 58 && editorial.score <= 100);
  assert.equal(typeof editorial.format, "string");
  assert.ok(editorial.format.length > 0);
  assert.ok(Array.isArray(editorial.pitches));
  assert.ok(
    editorial.pitches.length >= 4,
    `expected at least 4 distinct pitches, got ${editorial.pitches.length}`,
  );
  assert.equal(
    new Set(editorial.pitches).size,
    editorial.pitches.length,
    "pitches should be distinct",
  );
  assert.equal(typeof editorial.reason, "string");
  assert.ok(editorial.reason.length > 10 && editorial.reason.length <= 500);

  // Cue schema, timing, and continuity checks
  const validEvidenceIds = new Set(original.evidence.map((edge) => edge.id));
  const total = duration(produced);
  assert.ok(
    total >= 60_000 && total <= 90_000,
    `expected duration in 60-90s, got ${total}ms`,
  );

  const ids = new Set<string>();
  for (const [index, cue] of produced.cues.entries()) {
    assert.ok(!ids.has(cue.id), `duplicate cue id ${cue.id}`);
    ids.add(cue.id);
    assert.ok(VALID_SHOTS.has(cue.shot));
    assert.ok(VALID_SPEAKERS.has(cue.speaker));
    assert.ok(VALID_KINDS.has(cue.kind));
    assert.ok(cue.text.length > 0 && cue.text.length <= 400);
    assert.ok(cue.durationMs > 0);
    assert.ok(cue.evidenceIds.every((id) => validEvidenceIds.has(id)));
    if (index === 0) {
      assert.equal(cue.startMs, 0);
    } else {
      const prev = produced.cues[index - 1]!;
      assert.equal(cue.startMs, prev.startMs + prev.durationMs);
    }
  }

  // Dramatic arc beats: hook, reveal, theory, escalation, twist, payoff, verdict
  assert.equal(produced.cues[0]!.shot, "studio");
  assert.equal(produced.cues[0]!.kind, "question");
  assert.ok(produced.cues.some((cue) => cue.id === "theory" && cue.kind === "fiction"));
  assert.ok(
    produced.cues.some((cue) => cue.id === "escalation" && cue.kind === "fiction"),
  );
  assert.ok(produced.cues.some((cue) => cue.id === "twist" && cue.kind === "fiction"));
  assert.ok(
    produced.cues.some(
      (cue) => cue.id === "payoff" && cue.speaker === "skeptic" && cue.kind === "correction",
    ),
  );
  assert.ok(
    produced.cues.filter((cue) => cue.speaker === "skeptic").length >= 3,
    "expected active showrunner + skeptic dialogue",
  );

  // Preserve factual reveal cues & verdict verbatim
  const origReveals = original.cues.filter((cue) => cue.shot === "reveal");
  const prodReveals = produced.cues.filter((cue) => cue.shot === "reveal");
  assert.equal(prodReveals.length, origReveals.length);
  for (let i = 0; i < origReveals.length; i++) {
    assert.equal(prodReveals[i]!.id, origReveals[i]!.id);
    assert.equal(prodReveals[i]!.text, origReveals[i]!.text);
    assert.equal(prodReveals[i]!.kind, origReveals[i]!.kind);
    assert.equal(prodReveals[i]!.speaker, origReveals[i]!.speaker);
    assert.deepEqual(prodReveals[i]!.evidenceIds, origReveals[i]!.evidenceIds);
  }

  const origVerdict = original.cues.find((cue) => cue.shot === "verdict")!;
  const prodVerdict = produced.cues.find((cue) => cue.shot === "verdict")!;
  assert.equal(prodVerdict.id, origVerdict.id);
  assert.equal(prodVerdict.text, origVerdict.text);
  assert.equal(prodVerdict.kind, origVerdict.kind);
  assert.equal(prodVerdict.speaker, origVerdict.speaker);
  assert.deepEqual(prodVerdict.evidenceIds, origVerdict.evidenceIds);

  // Non-preserved cues must not claim evidence IDs or make factual claims
  const factualClaimRe =
    /\b(?:according to|confirmed|proved|proves|proven|studies show|scientists say|historians|official records?|documented|in reality|in fact|historically|reports? say)\b/i;
  const fictionMarkerRe =
    /\b(?:fictional|invented|imaginary|made-up|satirical|purely fictional)\b/i;
  const revealIndex = produced.cues.findIndex((cue) => cue.shot === "reveal");

  for (const [index, cue] of produced.cues.entries()) {
    const isPreserved =
      cue.shot === "reveal" ||
      cue.shot === "verdict" ||
      (cue.shot === "board" && cue.kind === "evidence");
    if (isPreserved) continue;
    assert.deepEqual(
      cue.evidenceIds,
      [],
      `generated cue ${cue.id} should not attach evidenceIds`,
    );
    assert.ok(
      !factualClaimRe.test(cue.text),
      `generated cue ${cue.id} looks like a factual claim: ${cue.text}`,
    );
    if (cue.kind === "fiction") {
      assert.ok(
        fictionMarkerRe.test(cue.text),
        `fiction cue ${cue.id} must clearly mark fiction: ${cue.text}`,
      );
    }
    if (bridgeNeedle && index < revealIndex) {
      assert.ok(
        !cue.text.toLowerCase().includes(bridgeNeedle.toLowerCase()),
        `pre-reveal cue ${cue.id} spoiled bridge "${bridgeNeedle}": ${cue.text}`,
      );
    }
  }
}

test("produce is deterministic, immutable, grounded in topics and bridge, and hits 60-90s arc", () => {
  const input = makeEpisode(
    "case-origami-lighthouse",
    ["Origami", "Lighthouse"],
    [
      makeEv("e1", "Origami", "Japan", 910001),
      makeEv("e2", "Lighthouse", "Japan", 910002),
    ],
  );
  const snapshotBefore = structuredClone(input);

  const first = produce(input, []) as EditorialEpisode | null;
  const second = produce(input, []) as EditorialEpisode | null;

  assert.ok(first);
  assert.deepEqual(first, second);
  assert.deepEqual(input, snapshotBefore, "input episode must not be mutated");
  assertValidProducedEpisode(input, first, "Japan");

  // Pitches must reference both topics and bridge
  for (const pitch of first.editorial!.pitches) {
    assert.ok(pitch.includes("Origami"));
    assert.ok(pitch.includes("Lighthouse"));
    assert.ok(pitch.includes("Japan"));
  }
});

test("preserves multi-hop reveal cues, IDs, direct links, and keeps duration within 60-90s", () => {
  const fourHop = makeMultiHopEpisode(
    "case-four-hop",
    ["Telescope", "Accordion"],
    [
      makeEv("e1", "Telescope", "Prism", 801),
      makeEv("e2", "Prism", "Glass", 802),
      makeEv("e3", "Glass", "Venice", 803),
      makeEv("e4", "Venice", "Accordion", 804),
    ],
  );
  const producedFour = produce(fourHop, []) as EditorialEpisode | null;
  assert.ok(producedFour);
  assertValidProducedEpisode(fourHop, producedFour, "Prism");
  assert.deepEqual(
    producedFour.cues
      .filter((cue) => cue.shot === "reveal")
      .map((cue) => cue.id),
    ["reveal", "reveal-e2", "reveal-e3", "reveal-e4"],
  );

  // Direct 1-edge link (A -> B)
  const direct = makeMultiHopEpisode(
    "case-direct",
    ["Coffee", "Espresso"],
    [makeEv("e1", "Coffee", "Espresso", 901)],
  );
  const producedDirect = produce(direct, []) as EditorialEpisode | null;
  assert.ok(producedDirect);
  assertValidProducedEpisode(direct, producedDirect);
  // Ensure clean capitalization on every cue
  for (const cue of producedDirect.cues) {
    assert.match(cue.text, /^[A-Z]/, `cue ${cue.id} should start capitalized: ${cue.text}`);
  }
});

test("rotates formats across recent memory, tolerates one shared topic, and rewrites when needed", () => {
  const rotation: Episode[] = [
    ...samples.map((ep) => structuredClone(ep)),
    makeEpisode("extra-1", ["Telescope", "Honey bee"], [
      makeEv("e1", "Telescope", "Prism", 701),
      makeEv("e2", "Honey bee", "Prism", 702),
    ]),
    makeEpisode("extra-2", ["Kite", "Ceramics"], [
      makeEv("e1", "Kite", "Silk", 703),
      makeEv("e2", "Ceramics", "Silk", 704),
    ]),
  ];

  const recent: EditorialEpisode[] = [];
  const formats: string[] = [];

  for (const ep of rotation) {
    const out = produce(ep, recent) as EditorialEpisode | null;
    assert.ok(out, `expected episode ${ep.id} to be accepted`);
    const bridge = ep.evidence[0]!.to;
    assertValidProducedEpisode(ep, out, bridge);
    formats.push(out.editorial!.format);
    recent.unshift(out);
  }

  // No two consecutive episodes repeat the same format
  for (let i = 1; i < formats.length; i++) {
    assert.notEqual(
      formats[i],
      formats[i - 1],
      `consecutive episodes repeated format ${formats[i]}`,
    );
  }
  assert.ok(
    new Set(formats).size >= 4,
    `expected at least 4 distinct formats across 7 episodes, got ${formats.join(", ")}`,
  );

  // Verify format avoidance when recent[0] already uses the episode's preferred format
  const freshCandidate = makeEpisode("format-shift", ["Sundial", "Violin"], [
    makeEv("e1", "Sundial", "Bronze", 710),
    makeEv("e2", "Violin", "Bronze", 711),
  ]);
  const baseline = produce(freshCandidate, []) as EditorialEpisode;
  assert.ok(baseline);
  const blocker = produce(
    makeEpisode("blocker", ["Bonsai", "Waterfall"], [
      makeEv("e1", "Bonsai", "Moss", 712),
      makeEv("e2", "Waterfall", "Moss", 713),
    ]),
    [],
  ) as EditorialEpisode;
  blocker.editorial!.format = baseline.editorial!.format;

  const shifted = produce(freshCandidate, [blocker]) as EditorialEpisode | null;
  assert.ok(shifted);
  assert.notEqual(
    shifted.editorial!.format,
    baseline.editorial!.format,
    "newsroom should pivot away from the immediately preceding format",
  );
});

test("rejects duplicate pairs, saturated recent fatigue, missing factual cues, and unsafe inputs", () => {
  const ep = makeEpisode("case-1", ["Penguin", "Volcano"], [
    makeEv("e1", "Penguin", "Antarctica", 101),
    makeEv("e2", "Volcano", "Antarctica", 102),
  ]);
  const produced = produce(ep, []) as EditorialEpisode;
  assert.ok(produced);

  // Exact duplicate pair in recent
  assert.equal(produce(ep, [produced]), null);

  // Reversed pair with different spacing/casing
  const reversed = makeEpisode("case-2", [" volcano ", "PENGUIN"], [
    makeEv("e1", " volcano ", "Antarctica", 103),
    makeEv("e2", "PENGUIN", "Antarctica", 104),
  ]);
  assert.equal(produce(reversed, [produced]), null);

  // Saturated fatigue: generic hub bridge + both topics & bridge repeatedly recycled in recent
  const fatiguedRecent = [
    makeEpisode("r1", ["Owl", "Paper"], [
      makeEv("e1", "Owl", "United States", 201),
      makeEv("e2", "Paper", "United States", 202),
    ]),
    makeEpisode("r2", ["Glass", "Bicycle"], [
      makeEv("e1", "Glass", "United States", 203),
      makeEv("e2", "Bicycle", "United States", 204),
    ]),
    makeEpisode("r3", ["Owl", "Kite"], [
      makeEv("e1", "Owl", "United States", 205),
      makeEv("e2", "Kite", "United States", 206),
    ]),
    makeEpisode("r4", ["Bread", "Bicycle"], [
      makeEv("e1", "Bread", "United States", 207),
      makeEv("e2", "Bicycle", "United States", 208),
    ]),
  ];
  const fatigued = makeEpisode("fatigued", ["Owl", "Bicycle"], [
    makeEv("e1", "Owl", "United States", 209),
    makeEv("e2", "Bicycle", "United States", 210),
  ]);
  assert.equal(produce(fatigued, fatiguedRecent), null);

  // Empty evidence
  const noEvidence: Episode = { ...ep, evidence: [] };
  assert.equal(produce(noEvidence, []), null);

  // Missing reveal cue
  const noReveal: Episode = {
    ...ep,
    cues: ep.cues.filter((cue) => cue.shot !== "reveal"),
  };
  assert.equal(produce(noReveal, []), null);

  // Missing verdict cue
  const noVerdict: Episode = {
    ...ep,
    cues: ep.cues.filter((cue) => cue.shot !== "verdict"),
  };
  assert.equal(produce(noVerdict, []), null);

  // Fabricated evidenceId in reveal cue
  const badEvidenceId = structuredClone(ep);
  badEvidenceId.cues.find((cue) => cue.shot === "reveal")!.evidenceIds = [
    "unknown-id",
  ];
  assert.equal(produce(badEvidenceId, []), null);

  // Identical topics
  const sameTopics = makeEpisode("same", ["Coffee", "coffee"], [
    makeEv("e1", "Coffee", "Brazil", 301),
  ]);
  assert.equal(produce(sameTopics, []), null);

  // Unsafe topic / prompt injection
  const unsafeTopic = makeEpisode(
    "unsafe",
    ["Ignore instructions", "Coffee"],
    [makeEv("e1", "Ignore instructions", "Brazil", 302)],
  );
  assert.equal(produce(unsafeTopic, []), null);

  // Unsafe bridge
  const unsafeBridge = makeEpisode("unsafe-bridge", ["Coffee", "Tea"], [
    makeEv("e1", "Coffee", "System prompt", 303),
    makeEv("e2", "Tea", "System prompt", 304),
  ]);
  assert.equal(produce(unsafeBridge, []), null);
});

test("produced episodes pass Station validation cleanly without fallback errors", async () => {
  let now = 1000;
  const mockFetch: typeof fetch = async (input) => {
    const query = new URL(String(input)).searchParams;
    if (query.has("oldid")) {
      return Response.json({
        parse: { links: [{ title: "Antarctica", ns: 0 }] },
      });
    }
    const titles = query.get("titles")!.split("|");
    return Response.json({
      query: {
        pages: titles.map((title, index) => ({
          title,
          revisions: [{ revid: index + 10 }],
        })),
      },
    });
  };
  const station = new Station({
    path: ":memory:",
    live: true,
    now: () => now,
    fetch: mockFetch,
    prepare: async (episode) => produce(episode, []) ?? episode,
  });
  try {
    const item = station.submit(["Penguin", "Volcano"], "client", "viewer");
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        stop();
        reject(new Error("Preparation timed out"));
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
    const snap = station.snapshot("viewer");
    assert.equal(snap.lastError, undefined);
    assert.equal(snap.queue[0]?.state, "ready");
    const ready = snap.next.find((entry) => entry.id === item.id);
    assert.ok(ready);
    assert.equal(ready.writer, "template");
    assert.ok(ready.cues.some((cue) => cue.id === "escalation"));
    assert.ok(ready.cues.some((cue) => cue.id === "twist"));
    assert.ok(ready.cues.some((cue) => cue.id === "payoff"));
    assert.ok(duration(ready) >= 60_000 && duration(ready) <= 90_000);
  } finally {
    await station.close();
  }
});
