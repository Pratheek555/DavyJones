import durations from "./times.json" with { type: "json" };
import type { Cue, Episode, Evidence } from "./types.js";

const revisions = {
  formula: 1391908992,
  coffee: 1392147729,
  penguin: 1388707675,
  volcano: 1390785106,
  chocolate: 1390883309,
  icecream: 1390807828,
  chess: 1391507586,
  pizza: 1392386070,
  banana: 1391390377,
};

const revisionUrl = (id: number) =>
  `https://en.wikipedia.org/w/index.php?oldid=${id}`;
const ev = (
  id: string,
  from: string,
  to: string,
  revisionId: number,
): Evidence => ({
  id,
  from,
  to,
  revisionId,
  sourceUrl: revisionUrl(revisionId),
  scope: "snapshot",
});

type ExchangeLine = {
  id: string;
  speaker: "host" | "skeptic";
  text: string;
};
type Story = {
  id: string;
  topics: [string, string];
  bridge: string;
  theory: string;
  skeptic: string;
  art: string;
  exchange?: ExchangeLine[];
};
const stories: Story[] = [
  {
    id: "001",
    topics: ["Formula One", "Coffee"],
    bridge: "Brazil",
    theory:
      "Every retired race engine gets a second career making espresso. The pressure is already calibrated; the pit crew just swaps the slicks for saucers.",
    skeptic:
      "That explains the noise. It explains absolutely nothing else, including why my cappuccino needs a tire warm-up.",
    art: "espresso",
    exchange: [
      {
        id: "followup",
        speaker: "host",
        text: "Cold beans have zero grip in turn one. Nobody wants watery crema under heavy braking.",
      },
      {
        id: "pushback",
        speaker: "skeptic",
        text: "It’s a café, not Monza. The barista wore a racing helmet just to hand me a scone.",
      },
      {
        id: "escalation",
        speaker: "host",
        text: "Spill foam near the register and stewards throw a yellow flag. You respect the apex.",
      },
      {
        id: "payoff",
        speaker: "skeptic",
        text: "They gave me a five-second penalty for ordering decaf. My receipt just lists sector times.",
      },
    ],
  },
  {
    id: "002",
    topics: ["Penguin", "Volcano"],
    bridge: "Antarctica",
    theory:
      "Penguins are quietly running a geothermal spa beneath the ice. The volcanoes provide the heat; the tuxedos are strictly a dress code.",
    skeptic:
      "A lovely resort. Shame about the guests who keep waddling into the steam room wearing formalwear.",
    art: "spa",
    exchange: [
      {
        id: "followup",
        speaker: "host",
        text: "It is black-tie wellness. You cannot book a volcanic mud wrap dressed like an amateur.",
      },
      {
        id: "pushback",
        speaker: "skeptic",
        text: "There are no towels, no lockers, and the concierge just regurgitated a whole sardine.",
      },
      {
        id: "escalation",
        speaker: "host",
        text: "That is the complimentary tasting menu. Also, belly-sliding counts as a deep-tissue treatment.",
      },
      {
        id: "payoff",
        speaker: "skeptic",
        text: "An emperor penguin bit my bathrobe and billed the robe to an active magma chamber.",
      },
    ],
  },
  {
    id: "003",
    topics: ["Chocolate", "Ice cream"],
    bridge: "Mint chocolate chip",
    theory:
      "Mint chocolate chip is a tiny frozen diplomatic mission: chocolate and mint signed a treaty, then asked dairy to keep the minutes.",
    skeptic:
      "I checked the minutes. They are mostly fingerprints and one very urgent freezer alarm.",
    art: "treaty",
    exchange: [
      {
        id: "followup",
        speaker: "host",
        text: "Diplomatic summits get tense at minus eighteen degrees. Those chocolate chips are classified wax seals.",
      },
      {
        id: "pushback",
        speaker: "skeptic",
        text: "Half the delegates melted onto a waffle cone before anyone even ratified the sprinkles.",
      },
      {
        id: "escalation",
        speaker: "host",
        text: "That is why neutral vanilla stepped in to broker a ceasefire inside the pint.",
      },
      {
        id: "payoff",
        speaker: "skeptic",
        text: "The ceasefire collapsed at midnight. Somebody ate the peacekeeping forces straight out of the carton.",
      },
    ],
  },
  {
    id: "004",
    topics: ["Formula One", "Chess"],
    bridge: "Baku",
    theory:
      "Chess grandmasters are secretly training as race strategists. Every knight fork is just a pit stop with a horse-shaped helmet.",
    skeptic:
      "The board has no pit lane. I checked twice, and the rook is still blocking traffic.",
    art: "chess",
    exchange: [
      {
        id: "followup",
        speaker: "host",
        text: "That is called holding position. The rook was clearly saving fuel for a late-race castle.",
      },
      {
        id: "pushback",
        speaker: "skeptic",
        text: "It only drives in straight lines. That is a traffic bollard, not a race strategist.",
      },
      {
        id: "escalation",
        speaker: "host",
        text: "Wait until a pawn hits the back row and swaps onto fresh medium tires.",
      },
      {
        id: "payoff",
        speaker: "skeptic",
        text: "They penalized the bishop for diagonal corner-cutting, and the king got towed for stalling on the grid.",
      },
    ],
  },
  {
    id: "005",
    topics: ["Pizza", "Banana"],
    bridge: "Fusarium",
    theory:
      "A microscopic fungus has been hired as the world’s most overqualified pizza delivery dispatcher. It routes bananas through the tropics and basil through the oven.",
    skeptic:
      "That’s not a delivery network. That’s a very confused lunch with a clipboard.",
    art: "dispatch",
    exchange: [
      {
        id: "followup",
        speaker: "host",
        text: "Respect the mycelium. It routes every pepperoni slice with botanical precision and zero bathroom breaks.",
      },
      {
        id: "pushback",
        speaker: "skeptic",
        text: "My box arrived forty minutes late, and the courier was just three bruised bananas in a helmet.",
      },
      {
        id: "escalation",
        speaker: "host",
        text: "Peak tropical surge pricing. You should see what the yeast charges for rush delivery.",
      },
      {
        id: "payoff",
        speaker: "skeptic",
        text: "I ordered garlic knots and got a soil sample. Who do I tip, the petri dish?",
      },
    ],
  },
];

const speechMs = (text: string) =>
  Math.max(3000, text.trim().split(/\s+/).length * 430 + 1000);

function cues(story: Story, evidence: Evidence[]): Cue[] {
  const [left, right] = story.topics;
  const common = (
    id: string,
    shot: Cue["shot"],
    speaker: Cue["speaker"],
    kind: Cue["kind"],
    text: string,
    startMs: number,
    durationMs: number,
    evidenceIds: string[] = [],
  ): Cue => ({
    id,
    shot,
    speaker,
    kind,
    text,
    evidenceIds,
    startMs,
    durationMs,
  });
  const shared = evidence.length === 2 && evidence[0].to === evidence[1].to;
  let nextStart = 48500;
  const exchangeCues = (story.exchange ?? []).map((line) => {
    const durationMs = speechMs(line.text);
    const cue = common(
      line.id,
      line.speaker === "host" ? "studio" : "skeptic",
      line.speaker,
      line.speaker === "host" ? "fiction" : "correction",
      line.text,
      nextStart,
      durationMs,
    );
    nextStart += durationMs;
    return cue;
  });
  return [
    common(
      "question",
      "studio",
      "host",
      "question",
      `What does ${left} have in common with ${right === "Coffee" ? "your morning coffee" : right}?`,
      0,
      6500,
    ),
    common(
      "trail",
      "board",
      "host",
      "evidence",
      `Start with ${left}. Follow one link. Now start again from ${right}.`,
      6500,
      6500,
    ),
    common(
      "lead",
      "board",
      "host",
      "evidence",
      shared
        ? "Both Wikipedia pages link to…"
        : "Follow the arrows, one page at a time.",
      13000,
      2500,
    ),
    common(
      "reveal",
      "reveal",
      "host",
      "evidence",
      shared
        ? story.bridge + "."
        : evidence.map((e) => e.from + " links to " + e.to + ".").join(" "),
      15500,
      8500,
      evidence.map((x) => x.id),
    ),
    common(
      "theory",
      "cutaway",
      "host",
      "fiction",
      `Our theory? ${story.theory}`,
      24000,
      14500,
    ),
    common(
      "skeptic",
      "skeptic",
      "skeptic",
      "correction",
      story.skeptic,
      38500,
      10000,
    ),
    ...exchangeCues,
    common(
      "verdict",
      "verdict",
      "host",
      "fiction",
      `${shared ? "Two real links." : "A real path."} Zero evidence for that theory. What should we investigate next?`,
      nextStart,
      10500,
      evidence.map((x) => x.id),
    ),
  ];
}

export function makeEpisode(
  id: string,
  topics: [string, string],
  evidence: Evidence[],
): Episode {
  const found = stories.find((s) => s.id === id);
  const bridge = evidence[0]?.to ?? "a verified shared link";
  const story: Story = found ?? {
    id,
    topics,
    bridge,
    theory: `${topics[0]} and ${topics[1]} are collaborating through an implausibly elaborate office department staffed by tiny clerks.`,
    skeptic:
      "I requested the paperwork. The paperwork requested a smaller filing cabinet.",
    art: "generic",
  };
  const actual = { ...story, topics, bridge };
  return {
    id,
    topics,
    headline: `${topics[0]} × ${topics[1]}: the ${bridge} connection`,
    evidence,
    cues: cues(actual, evidence),
    origin: "researched",
    writer: "template",
  };
}

export const samples: Episode[] = stories.map((story) => {
  const [a, b] = story.topics;
  const aRev =
    a === "Formula One"
      ? revisions.formula
      : a === "Penguin"
        ? revisions.penguin
        : a === "Chocolate"
          ? revisions.chocolate
          : revisions.pizza;
  const bRev =
    b === "Coffee"
      ? revisions.coffee
      : b === "Volcano"
        ? revisions.volcano
        : b === "Ice cream"
          ? revisions.icecream
          : b === "Chess"
            ? revisions.chess
            : revisions.banana;
  const evidence = [
    ev("left-link", a, story.bridge, aRev),
    ev("right-link", b, story.bridge, bRev),
  ];
  return {
    ...makeEpisode(story.id, story.topics, evidence),
    origin: "sample",
    writer: "authored",
  };
});

const padding: Record<string, number> = {
  question: 1250,
  trail: 900,
  lead: 80,
  reveal: 2700,
  theory: 1250,
  skeptic: 1200,
  verdict: 1900,
};

for (const episode of samples) {
  let start = 0;
  for (const cue of episode.cues) {
    const name = episode.id + "-" + cue.id;
    cue.startMs = start;
    if (Object.hasOwn(durations, name)) {
      const ms = (durations as Record<string, number>)[name]!;
      cue.audioUrl = "/voices/" + name + ".mp3";
      cue.durationMs = ms + (padding[cue.id] ?? 700);
    }
    start += cue.durationMs;
  }
}
