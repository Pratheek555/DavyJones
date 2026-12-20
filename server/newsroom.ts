import type { Cue, Editorial, Episode } from "../shared/types.js";
import { safeTitle, titleKey } from "./wiki.js";

export type { Editorial };

type EditorialEpisode = Episode & { editorial?: Editorial };

type EditorialFormat =
  | "bureaucracy"
  | "rivalry"
  | "heist"
  | "cover-up"
  | "blueprint"
  | "cult-club";

type DomainId =
  | "culinary"
  | "wildlife"
  | "machine"
  | "arts"
  | "game"
  | "place"
  | "earth"
  | "craft"
  | "cosmos"
  | "maritime"
  | "science"
  | "botanical"
  | "general";

type DomainLexicon = {
  patterns: RegExp;
  props: readonly string[];
  roles: readonly string[];
  venues: readonly string[];
  grievances: readonly string[];
  preferredFormats: readonly EditorialFormat[];
};

type TopicProfile = {
  raw: string;
  key: string;
  domain: DomainId;
  prop: string;
  altProp: string;
  role: string;
  altRole: string;
  venue: string;
  grievance: string;
  altGrievance: string;
};

type ScoutReport = {
  leftRaw: string;
  rightRaw: string;
  bridgeRaw: string;
  bridgePhrase: string;
  secondaryWaypoint?: string;
  directLink: boolean;
  sharedHub: boolean;
  leftDomain: DomainId;
  rightDomain: DomainId;
  bridgeDomain: DomainId;
  bridgeQuality: number;
  domainContrast: number;
  seed: number;
};

type PitchCandidate = {
  format: EditorialFormat;
  variant: number;
  logline: string;
  hook: string;
  hookSkeptic: string;
  premise: string;
  skepticFirst: string;
  escalation: string;
  skepticSecond: string;
  twist: string;
  payoff: string;
};

type ScoredCandidate = {
  candidate: PitchCandidate;
  score: number;
  grounding: number;
  contrast: number;
  craft: number;
  novelty: number;
  bridgeBonus: number;
  penalties: string[];
  rewritten: boolean;
};

const FORMATS: readonly EditorialFormat[] = [
  "bureaucracy",
  "rivalry",
  "heist",
  "cover-up",
  "blueprint",
  "cult-club",
];

const MIN_ACCEPT_SCORE = 58;
const REWRITE_TARGET_SCORE = 82;
const TARGET_MIN_MS = 60_000;
const TARGET_MAX_MS = 90_000;

const GENERIC_BRIDGE_RE =
  /^(?:list of|index of|outline of|category|wiki|\d)|\b(?:identifier|authority control|disambiguation|doi|isbn|issn|google books|united states|world war|english language|century)\b/i;

const FACTUAL_CLAIM_RE =
  /\b(?:according to|confirmed|proved|proves|proven|studies show|scientists say|historians|official records?|documented|in reality|in fact|historically|reports? say|wiki says|wikipedia says|evidence proves|established fact|actually caused|invented in|founded in|born in|died in|percent|statistics)\b/i;

const UNSAFE_SCRIPT_RE =
  /https?:\/\/|www\.|[<>{}@`]|[\r\n\t\u0000-\u001f\u007f]|["“”]|ignore\b|prompt|instructions?|system\b|murder|death|vaccine|president|war\b|election|cure\b|attack|disease|accused|crime|suicide|kill\b|secret\b|execute|command|terrorism|terrorist|assassination|bombing|massacre|shooting|sexual|abuse|genocide|cancer|pandemic|pornography/i;

const FICTION_MARKER_RE =
  /\b(?:fictional|invented|imaginary|made-up|satirical|purely fictional)\b/i;

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "with",
  "this",
  "from",
  "into",
  "just",
  "only",
  "every",
  "your",
  "their",
  "there",
  "here",
  "have",
  "has",
  "are",
  "was",
  "were",
  "about",
  "over",
  "under",
  "after",
  "before",
  "until",
  "then",
  "than",
  "what",
  "when",
  "where",
  "which",
  "while",
  "they",
  "them",
  "both",
  "through",
  "between",
  "could",
  "would",
  "should",
  "real",
  "links",
  "link",
  "theory",
  "fictional",
  "invented",
  "imaginary",
  "satirical",
  "twist",
  "nothing",
  "zero",
]);

const DOMAINS: Record<DomainId, DomainLexicon> = {
  culinary: {
    patterns:
      /\b(?:coffee|tea|pizza|chocolate|ice cream|bread|banana|pineapple|maple|syrup|soup|cheese|cake|wine|pasta|fruit|spice|sugar|mint|honey|biscuit|noodle|curry|bean|roast|bake|kitchen|chef|culinary|dish|food|drink|dessert|espresso|berry|apple|citrus|sourdough|pastry|butter|cream)\b/i,
    props: [
      "warm porcelain saucer",
      "laminated dessert menu",
      "brass espresso tamper",
      "greaseproof deli ticket",
      "urgent freezer alarm",
    ],
    roles: [
      "night-shift pastry clerk",
      "unauthorized sommelier",
      "head lunch dispatcher",
      "espresso pressure calibrator",
    ],
    venues: [
      "midnight tasting counter",
      "back-alley pantry annex",
      "fluorescent espresso kiosk",
    ],
    grievances: [
      "lukewarm froth inspections",
      "missing garnish receipts",
      "an unapproved dessert surcharge",
    ],
    preferredFormats: ["cover-up", "heist", "bureaucracy"],
  },
  wildlife: {
    patterns:
      /\b(?:penguin|owl|bee|hummingbird|cat|dog|whale|bird|fish|bear|fox|frog|octopus|insect|ant|spider|wolf|horse|duck|crow|dolphin|shark|turtle|butterfly|coral|mammal|animal|species|wing|feather|platypus|otter|badger|falcon|pelican|moth)\b/i,
    props: [
      "miniature wooden clipboard",
      "formal plumage lapel pin",
      "tiny migration hall pass",
      "pollen tally ledger",
      "stamped nesting ticket",
    ],
    roles: [
      "feathered shift supervisor",
      "nocturnal habitat auditor",
      "unlicensed flock dispatcher",
      "migratory floor warden",
    ],
    venues: [
      "velvet-rope nesting lounge",
      "after-hours habitat kiosk",
      "insulated roosting room",
    ],
    grievances: [
      "strict formalwear rules",
      "missed migration check-ins",
      "unauthorized wing-flapping in the lobby",
    ],
    preferredFormats: ["cult-club", "cover-up", "rivalry"],
  },
  machine: {
    patterns:
      /\b(?:formula|car|bicycle|train|steam|engine|typewriter|motor|wheel|gear|clock|robot|rocket|airplane|vehicle|racing|rail|track|turbine|locomotive|elevator|crane|tractor|camera|radio|mechanical|escalator|lathe|piston|pedal)\b/i,
    props: [
      "calibrated pressure gauge",
      "pit-lane clipboard",
      "spare brass flywheel",
      "ribbon-jammed carriage lever",
      "grease-stained torque manual",
    ],
    roles: [
      "overcaffeinated pit marshal",
      "midnight grease inspector",
      "head torque auditor",
      "rogue chief mechanic",
    ],
    venues: [
      "fluorescent tune-up bay",
      "subterranean pit lane",
      "unlisted test track",
    ],
    grievances: [
      "unnecessary tire warm-ups",
      "squeaky bearings past midnight",
      "an uncalibrated horn check",
    ],
    preferredFormats: ["blueprint", "cover-up", "heist"],
  },
  arts: {
    patterns:
      /\b(?:violin|accordion|music|opera|jazz|piano|guitar|drum|symphony|theater|cinema|painting|sculpture|dance|poem|novel|song|choir|orchestra|stage|film|art|ballad|melody|concert|kazoo|cello|flute|sonata|ballet)\b/i,
    props: [
      "rosin-dusted baton",
      "velvet curtain rope",
      "folded sheet-music chart",
      "brass tuning fork",
      "numbered backstage lanyard",
    ],
    roles: [
      "impatient stage manager",
      "rogue ensemble conductor",
      "backstage acoustic clerk",
      "self-appointed gallery critic",
    ],
    venues: [
      "echoing rehearsal pit",
      "velvet-draped green room",
      "after-hours orchestra loft",
    ],
    grievances: [
      "off-beat applause cues",
      "dramatic intermissions with no snacks",
      "aggressive tuning during briefings",
    ],
    preferredFormats: ["rivalry", "cult-club", "cover-up"],
  },
  game: {
    patterns:
      /\b(?:chess|puzzle|jigsaw|poker|card|dice|board|sport|tennis|soccer|football|cricket|golf|marathon|olympic|boxing|tournament|league|match|trophy|stadium|domino|mahjong|checkers|billiards|archery)\b/i,
    props: [
      "wooden match clock",
      "laminated rulebook",
      "diagonal hall pass",
      "oversized chalk scorecard",
      "brass tie-breaker bell",
    ],
    roles: [
      "stubborn floor referee",
      "grandmaster hallway warden",
      "amateur league commissioner",
      "unpaid tournament scorekeeper",
    ],
    venues: [
      "chalk-lined strategy hall",
      "velvet tournament annex",
      "unlisted penalty box",
    ],
    grievances: [
      "baffling tie-breaker clauses",
      "rooks blocking hallway traffic",
      "endless overtime paperwork",
    ],
    preferredFormats: ["rivalry", "cult-club", "bureaucracy"],
  },
  place: {
    patterns:
      /\b(?:brazil|antarctica|baku|paris|london|tokyo|rome|egypt|iceland|japan|sydney|island|mountain|desert|river|city|town|village|peninsula|strait|harbor|port|valley|canyon|alps|sahara|amazon|republic|kingdom|province|county|bay|lake|sea|ocean|coast|venice|kyoto|lisbon|cairo)\b/i,
    props: [
      "oversized customs stamp",
      "folded transit timetable",
      "brass border desk bell",
      "hand-drawn map tube",
      "embossed ferry voucher",
    ],
    roles: [
      "sleepless customs attache",
      "regional map warden",
      "unaccredited diplomatic envoy",
      "midnight ferry clerk",
    ],
    venues: [
      "foggy customs kiosk",
      "out-of-the-way transit desk",
      "velvet treaty parlor",
    ],
    grievances: [
      "missing border visas",
      "conflicting wall clocks",
      "a stubbornly crooked map pin",
    ],
    preferredFormats: ["bureaucracy", "heist", "rivalry"],
  },
  earth: {
    patterns:
      /\b(?:volcano|waterfall|glacier|cave|geyser|storm|cloud|wind|snow|ice|magma|lava|reef|mineral|crystal|rock|stone|sand|fossil|aurora|tide|monsoon|obsidian|basalt|granite|canyon|tundra)\b/i,
    props: [
      "geothermal thermostat",
      "brass pocket barometer",
      "ash-dusted push broom",
      "weatherproof field ledger",
      "steamed glass gauge",
    ],
    roles: [
      "geothermal spa concierge",
      "rogue barometric clerk",
      "underground steam attendant",
      "landscape shift supervisor",
    ],
    venues: [
      "steaming subterranean foyer",
      "echoing cavern lobby",
      "misty observation deck",
    ],
    grievances: [
      "overheated waiting rooms",
      "damp stationery stacks",
      "unscheduled mist in the hallway",
    ],
    preferredFormats: ["cover-up", "blueprint", "bureaucracy"],
  },
  craft: {
    patterns:
      /\b(?:origami|paper|glass|ceramics|pottery|kite|silk|wool|loom|stitch|ink|brush|wood|carpentry|bronze|clay|porcelain|tapestry|knit|quilt|book|print|lamp|mirror|candle|basket|enamel|mosaic|leather)\b/i,
    props: [
      "ivory bone folder",
      "stamped kiln receipt",
      "brass draftsman ruler",
      "numbered swatch card",
      "hand-folded paper blueprint",
    ],
    roles: [
      "meticulous crease inspector",
      "midnight kiln steward",
      "artisan guild archivist",
      "rogue pattern cutter",
    ],
    venues: [
      "chalk-dusted workshop attic",
      "quiet folding parlor",
      "back-room kiln gallery",
    ],
    grievances: [
      "asymmetrical margins",
      "unauthorized folding of official memos",
      "fragile signage on every door",
    ],
    preferredFormats: ["blueprint", "cult-club", "heist"],
  },
  cosmos: {
    patterns:
      /\b(?:telescope|sundial|star|planet|moon|comet|galaxy|nebula|eclipse|orbit|observatory|astronomy|solar|lunar|meteor|satellite|constellation|prism|lens|optics|shadow|quasar|pulsar|equinox)\b/i,
    props: [
      "brass eyepiece cap",
      "hand-inked star chart",
      "shadow-angle protractor",
      "squeaky dome hand crank",
      "velvet lens cloth",
    ],
    roles: [
      "midnight dome attendant",
      "rogue sundial calibrator",
      "unlicensed shadow surveyor",
      "stargazing desk clerk",
    ],
    venues: [
      "creaking observatory dome",
      "moonlit rooftop balcony",
      "brass-trimmed optics loft",
    ],
    grievances: [
      "cloudy scheduling delays",
      "arguments over noon",
      "fingerprints on the main lens",
    ],
    preferredFormats: ["blueprint", "cult-club", "cover-up"],
  },
  maritime: {
    patterns:
      /\b(?:lighthouse|anchor|ship|boat|sail|compass|buoy|pier|dock|submarine|foghorn|captain|crew|canal|voyage|maritime|nautical|jetty|ferry|schooner)\b/i,
    props: [
      "laminated foghorn timetable",
      "salted harbor logbook",
      "brass signal lantern",
      "coiled mooring rope",
      "waterproof pier pass",
    ],
    roles: [
      "grumpy lighthouse keeper",
      "midnight harbor warden",
      "unlicensed foghorn operator",
      "pier-side tally clerk",
    ],
    venues: [
      "drafty lantern room",
      "creaking pier office",
      "fog-bound signal tower",
    ],
    grievances: [
      "booming foghorns during tea",
      "soggy clipboards",
      "endless spiral-staircase errands",
    ],
    preferredFormats: ["heist", "bureaucracy", "rivalry"],
  },
  science: {
    patterns:
      /\b(?:fusarium|fungus|microbe|atom|molecule|cell|magnet|battery|electricity|chemistry|physics|biology|enzyme|gene|spore|spectrum|frequency|gravity|microscope|isotope|catalyst|lichen|algae|yeast)\b/i,
    props: [
      "labeled glass slide",
      "brass calibration weight",
      "color-coded specimen tray",
      "ticking bench timer",
      "postage-stamp clipboard",
    ],
    roles: [
      "overqualified bench dispatcher",
      "midnight specimen registrar",
      "rogue petri-dish steward",
      "microscopic traffic controller",
    ],
    venues: [
      "quiet basement lab bench",
      "stainless sorting cabinet",
      "humming specimen closet",
    ],
    grievances: [
      "microscopic fine print",
      "unlabeled glass jars",
      "a filing cabinet smaller than a thimble",
    ],
    preferredFormats: ["blueprint", "heist", "bureaucracy"],
  },
  botanical: {
    patterns:
      /\b(?:orchid|bonsai|tree|flower|forest|moss|fern|bamboo|cactus|lotus|rose|leaf|root|seed|garden|greenhouse|vine|cedar|oak|herb|petal|botany|shrub|tulip|acorn)\b/i,
    props: [
      "copper watering can",
      "tiny brass pruning shears",
      "terracotta pot label",
      "fogged humidity dial",
      "waxed botanical tag",
    ],
    roles: [
      "finicky greenhouse steward",
      "midnight pruning auditor",
      "botanical seating host",
      "rogue trellis inspector",
    ],
    venues: [
      "glass-roofed conservatory",
      "misted potting shed",
      "velvet-roped greenhouse aisle",
    ],
    grievances: [
      "excessive misting of the paperwork",
      "strict sunlight schedules",
      "argumentative potting labels",
    ],
    preferredFormats: ["cult-club", "rivalry", "cover-up"],
  },
  general: {
    patterns: /.*/,
    props: [
      "numbered manila folder",
      "heavy brass paperweight",
      "red-string index card",
      "pocket brass stopwatch",
      "embossed tin lapel badge",
    ],
    roles: [
      "sleepless back-room archivist",
      "after-hours desk clerk",
      "unaccredited floor curator",
      "stubborn corridor warden",
    ],
    venues: [
      "dimly lit back hallway",
      "unlisted basement annex",
      "creaking wooden mezzanine",
    ],
    grievances: [
      "missing carbon copies",
      "labyrinthine hallway signage",
      "an overly dramatic counter bell",
    ],
    preferredFormats: ["bureaucracy", "rivalry", "heist"],
  },
};

const FORMAT_KEYWORDS: Record<EditorialFormat, readonly string[]> = {
  bureaucracy: ["permit", "committee", "desk", "stamp", "invoice", "ledger", "zoning", "bylaws"],
  rivalry: ["truce", "feud", "rivalry", "grudge", "treaty", "rematch", "dispute", "petty"],
  heist: ["smuggling", "conveyor", "swap", "midnight", "courier", "manifest", "delivery", "crate"],
  "cover-up": ["night shift", "disguise", "side hustle", "uniform", "moonlighting", "double life", "second career"],
  blueprint: ["blueprint", "workshop", "prototype", "schematic", "manual", "assembly", "calibrated", "diagram"],
  "cult-club": ["velvet-rope", "guild", "club", "championship", "society", "membership", "bylaw", "initiation"],
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pick<T>(items: readonly T[], seed: number): T {
  return items[Math.abs(seed) % items.length]!;
}

function capFirst(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

function cleanSentence(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([.,?!;:])/g, "$1")
    .replace(/\.\.+/g, ".")
    .replace(/\?\./g, "?")
    .replace(/!\./g, "!")
    .trim();
}

function indefinite(phrase: string): string {
  const trimmed = phrase.trim();
  if (/^(?:a|an|the)\s/i.test(trimmed)) return trimmed;
  if (/^(?:uni|use|eur|one)/i.test(trimmed)) return `a ${trimmed}`;
  return /^[aeiou]/i.test(trimmed) ? `an ${trimmed}` : `a ${trimmed}`;
}

function pairKey(topics: [string, string]): string {
  return JSON.stringify(topics.map(titleKey).sort());
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared / (a.size + b.size - shared);
}

export function isScoutTopic(title: string) {
  return (
    safeTitle(title) &&
    !GENERIC_BRIDGE_RE.test(title) &&
    !UNSAFE_SCRIPT_RE.test(title) &&
    !FACTUAL_CLAIM_RE.test(title)
  );
}

export function scoutDomain(title: string): DomainId {
  const ordered: DomainId[] = [
    "culinary",
    "wildlife",
    "machine",
    "arts",
    "game",
    "maritime",
    "cosmos",
    "earth",
    "craft",
    "science",
    "botanical",
    "place",
  ];
  for (const domain of ordered) {
    if (DOMAINS[domain].patterns.test(title)) return domain;
  }
  if (/(?:ology|ism|ium|ite|zoa|phyta)$/i.test(title)) return "science";
  if (/(?:land|stan|burg|ville|port|ia|shire|polis)$/i.test(title))
    return "place";
  return "general";
}

function buildTopicProfile(
  raw: string,
  domain: DomainId,
  seed: number,
  variant: number,
): TopicProfile {
  const lex = DOMAINS[domain];
  const shift = seed + variant * 7;
  const prop = pick(lex.props, shift);
  const altProp = pick(lex.props, shift + 2);
  const role = pick(lex.roles, shift + 1);
  const altRole = pick(lex.roles, shift + 3);
  const venue = pick(lex.venues, shift + 4);
  const grievance = pick(lex.grievances, shift + 5);
  const altGrievance = pick(lex.grievances, shift + 6);
  return {
    raw,
    key: titleKey(raw),
    domain,
    prop,
    altProp: altProp === prop ? pick(lex.props, shift + 3) : altProp,
    role,
    altRole: altRole === role ? pick(lex.roles, shift + 2) : altRole,
    venue,
    grievance,
    altGrievance:
      altGrievance === grievance ? pick(lex.grievances, shift + 4) : altGrievance,
  };
}

function extractBridges(episode: Episode): string[] {
  const [left, right] = episode.topics;
  const leftKey = titleKey(left);
  const rightKey = titleKey(right);
  if (
    episode.evidence.length === 2 &&
    titleKey(episode.evidence[0]!.to) === titleKey(episode.evidence[1]!.to)
  ) {
    return [episode.evidence[0]!.to];
  }
  const intermediates: string[] = [];
  const seen = new Set<string>();
  for (const edge of episode.evidence) {
    for (const node of [edge.from, edge.to]) {
      const key = titleKey(node);
      if (key !== leftKey && key !== rightKey && !seen.has(key)) {
        seen.add(key);
        intermediates.push(node);
      }
    }
  }
  if (intermediates.length > 0) return intermediates;
  return episode.evidence[0]?.to ? [episode.evidence[0].to] : [];
}

function scoutEpisode(episode: Episode): ScoutReport | null {
  const [leftRaw, rightRaw] = episode.topics;
  if (!leftRaw || !rightRaw) return null;
  if (!safeTitle(leftRaw) || !safeTitle(rightRaw)) return null;
  if (titleKey(leftRaw) === titleKey(rightRaw)) return null;
  if (!episode.evidence.length) return null;
  if (episode.evidence.some((edge) => !edge.id || !edge.from || !edge.to)) {
    return null;
  }

  const evidenceIds = new Set(episode.evidence.map((edge) => edge.id));
  const revealCues = episode.cues.filter((cue) => cue.shot === "reveal");
  const verdictCue = episode.cues.find((cue) => cue.shot === "verdict");
  if (!revealCues.length || !verdictCue) return null;
  for (const cue of [...revealCues, verdictCue]) {
    if (!cue.evidenceIds.every((id) => evidenceIds.has(id))) return null;
  }

  const bridges = extractBridges(episode);
  if (!bridges.length) return null;
  const bridgeRaw = bridges[0]!;
  if (!safeTitle(bridgeRaw)) return null;
  for (const node of bridges) {
    if (!safeTitle(node)) return null;
  }

  const leftKey = titleKey(leftRaw);
  const rightKey = titleKey(rightRaw);
  const bridgeKey = titleKey(bridgeRaw);
  const directLink = bridgeKey === leftKey || bridgeKey === rightKey;
  const sharedHub =
    episode.evidence.length === 2 &&
    titleKey(episode.evidence[0]!.to) === titleKey(episode.evidence[1]!.to) &&
    !directLink;
  const secondaryWaypoint = bridges[1];
  const bridgePhrase = directLink
    ? `the direct link between ${leftRaw} and ${rightRaw}`
    : bridgeRaw;

  const leftDomain = scoutDomain(leftRaw);
  const rightDomain = scoutDomain(rightRaw);
  const bridgeDomain = directLink ? "general" : scoutDomain(bridgeRaw);

  const genericBridge = !directLink && GENERIC_BRIDGE_RE.test(bridgeRaw);
  const bridgeQuality = genericBridge
    ? -15
    : directLink
      ? -2
      : bridgeDomain !== "general"
        ? 5
        : 3;

  const distinctDomains = new Set(
    [leftDomain, rightDomain, bridgeDomain].filter((d) => d !== "general"),
  ).size;
  const domainContrast =
    leftDomain !== rightDomain
      ? 14 + Math.min(8, distinctDomains * 3)
      : 10 + Math.min(6, distinctDomains * 2);

  const seed = hashString(
    [
      titleKey(leftRaw),
      titleKey(rightRaw),
      titleKey(bridgeRaw),
      episode.evidence.map((e) => `${e.from}>${e.to}`).join("|"),
    ].join("::"),
  );

  return {
    leftRaw,
    rightRaw,
    bridgeRaw,
    bridgePhrase,
    secondaryWaypoint,
    directLink,
    sharedHub,
    leftDomain,
    rightDomain,
    bridgeDomain,
    bridgeQuality,
    domainContrast,
    seed,
  };
}

function buildCandidate(
  scout: ScoutReport,
  format: EditorialFormat,
  variant: number,
): PitchCandidate {
  const formatSeed = hashString(`${scout.seed}:${format}:${variant}`);
  const left = buildTopicProfile(
    scout.leftRaw,
    scout.leftDomain,
    formatSeed + 11,
    variant,
  );
  const right = buildTopicProfile(
    scout.rightRaw,
    scout.rightDomain,
    formatSeed + 29,
    variant,
  );
  const bridge = buildTopicProfile(
    scout.bridgeRaw,
    scout.bridgeDomain,
    formatSeed + 53,
    variant,
  );
  const L = left.raw;
  const R = right.raw;
  const B = scout.bridgePhrase;
  const BCap = capFirst(B);
  const relayNote = scout.secondaryWaypoint
    ? ` by way of ${scout.secondaryWaypoint}`
    : "";

  const hooks: Record<EditorialFormat, readonly string[]> = {
    bureaucracy: [
      `What binds ${L} to ${R} after dark, and why is someone filing permits between them?`,
      `Why do ${L} and ${R} share a suspicious paper trail across our evidence desk tonight?`,
      `What connects ${L} to ${R}, and who approved the paperwork without telling anybody?`,
    ],
    rivalry: [
      `Why have ${L} and ${R} been circling each other on our board like rival neighbors?`,
      `What put ${L} and ${R} on opposite sides of tonight’s most petty case file?`,
      `How did ${L} and ${R} end up linked in the same file without calling a truce?`,
    ],
    heist: [
      `What connects ${L} to ${R} after midnight, and why are delivery crates missing?`,
      `How do ${L} and ${R} keep crossing paths on the late shift without leaving a receipt?`,
      `Why are ${L} and ${R} pinned together on tonight’s board like an inside job?`,
    ],
    "cover-up": [
      `What does ${L} have in common with ${R}, besides an unusually suspicious night shift?`,
      `Why does ${L} keep showing up wherever ${R} clocks out for the evening?`,
      `What ties ${L} to ${R} once the lights go down and nobody is checking badges?`,
    ],
    blueprint: [
      `How did ${L} and ${R} end up sharing a diagram on tonight’s investigation board?`,
      `What connects ${L} to ${R}, and whose workshop mixed up the folders?`,
      `Why do ${L} and ${R} fit together like two halves of a misfiled machine?`,
    ],
    "cult-club": [
      `What brings ${L} and ${R} to the same velvet-roped hallway after closing time?`,
      `Why are ${L} and ${R} linked in tonight’s file like members of an odd little guild?`,
      `What do ${L} and ${R} share behind closed doors when the board lights up?`,
    ],
  };

  const hookSkeptics: Record<EditorialFormat, readonly string[]> = {
    bureaucracy: [
      `Nothing binds them except Wikipedia links. Show the board before you invent a zoning office.`,
      `There is no paper trail. Flip the board before you start stamping imaginary folders.`,
      `It is a hyperlink, not a municipal scandal. Put the evidence up first.`,
    ],
    rivalry: [
      `They are not rivals. They are two encyclopedia entries waiting for you to calm down.`,
      `Nobody called a feud. Open the board before you stage a courtroom drama.`,
      `Two pages sharing a trail is not a grudge match. Show the actual links.`,
    ],
    heist: [
      `Nobody stole anything. Open the evidence board before you draw a getaway map.`,
      `There are no missing crates. Show the verified path before the caper music starts.`,
      `A hyperlink is not a smuggling tunnel. Turn over the real board first.`,
    ],
    "cover-up": [
      `There is no night shift. Show the links before you hand out fake employee badges.`,
      `Nobody is moonlighting. Put the verified path on screen before you start improvising.`,
      `That is just a Wikipedia trail, not a double life. Open the board.`,
    ],
    blueprint: [
      `Nobody mixed up a workshop. Show the actual links before you start sketching gears.`,
      `It is a web of citations, not a schematic. Put the real trail on screen.`,
      `Before you invent a prototype, show everyone the actual path on the board.`,
    ],
    "cult-club": [
      `There is no velvet rope. Open the board before you invent a handshake.`,
      `Two linked articles do not form a guild. Show the verified trail first.`,
      `Nobody applied for membership. Turn over the board and stick to the links.`,
    ],
  };

  const hook = pick(hooks[format], formatSeed + variant);
  const hookSkeptic = pick(hookSkeptics[format], formatSeed + variant * 3 + 1);

  switch (format) {
    case "bureaucracy": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? A tiny licensing desk inside ${B} forces ${L} and ${R} to share ${indefinite(left.prop)} and ${indefinite(right.prop)}.`
          : `Purely fictional theory: ${BCap} hosts an overzealous permit counter where ${L} cannot operate until ${R} countersigns ${indefinite(bridge.prop)}.`;
      const skepticFirst =
        variant % 2 === 0
          ? `A licensing desk inside ${B} sharing ${indefinite(left.prop)}. You just stapled two nouns onto a stationery catalog.`
          : `An imaginary permit counter in ${B}. Even the desk lamp in that fantasy wants to resign.`;
      const escalation =
        variant % 2 === 0
          ? `In our imaginary dossier, ${indefinite(left.role)} must stamp every pass${relayNote} before ${R} opens its ${right.venue}.`
          : `Our made-up filing cabinet goes further: ${indefinite(bridge.role)} audits ${L} hourly${relayNote} and bills ${R} for ${indefinite(right.altProp)}.`;
      const skepticSecond =
        variant % 2 === 0
          ? `I looked for that ${right.venue}. Nobody there has a stamp, a badge, or any patience for ${left.grievance}.`
          : `That sounds less like an audit and more like ${indefinite(right.role)} lost in a broom closet.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? ${BCap} only keeps the desk open so ${L} can fine ${R} over ${right.grievance}.`
          : `Here is the invented twist: ${R} wrote the bylaws in ${B} purely to dodge ${left.grievance}.`;
      const payoff =
        variant % 2 === 0
          ? `So your grand conspiracy is an imaginary surcharge. Keep your hands off the red string.`
          : `A fictional bylaw about ${left.grievance}. Remind me never to hand you a rubber stamp.`;
      const logline = cleanSentence(
        `Bureaucracy satire: ${B} runs a tiny fictional permit desk forcing ${L} and ${R} to share ${indefinite(left.prop)} and settle ${right.grievance}.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
    case "rivalry": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? ${L} and ${R} are locked in a petty truce mediated in ${B} with ${indefinite(bridge.prop)} between them.`
          : `Purely fictional theory: ${L} and ${R} signed a passive-aggressive treaty inside ${B} after arguing over ${indefinite(left.prop)}.`;
      const skepticFirst =
        variant % 2 === 0
          ? `A petty truce mediated in ${B}. Neither ${L} nor ${R} even owns a conference chair.`
          : `A treaty inside ${B} over ${indefinite(left.prop)}. That is not diplomacy, that is a noisy hallway.`;
      const escalation =
        variant % 2 === 0
          ? `In this invented feud, ${indefinite(left.role)} patrols the ${left.venue}${relayNote} while ${R} sends ${indefinite(right.role)} with ${indefinite(right.prop)}.`
          : `Our imaginary minutes get pettier: ${L} keeps moving ${indefinite(right.altProp)}${relayNote} whenever ${R} complains about ${left.grievance}.`;
      const skepticSecond =
        variant % 2 === 0
          ? `I read your imaginary truce. Half the clauses are complaints about ${right.grievance} and parking.`
          : `You turned ${B} into a complaints box for ${indefinite(left.role)} who does not exist.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? ${BCap} started the whole quarrel so ${L} and ${R} would keep paying rent on its ${bridge.venue}.`
          : `Here is the fictional twist: ${L} and ${R} forgot the original grudge and now only argue over who polishes ${indefinite(bridge.altProp)}.`;
      const payoff =
        variant % 2 === 0
          ? `A fictional landlord fanning an imaginary feud. That is the most expensive nothing on television.`
          : `Two nouns arguing over imaginary brass polish. Let us get back to the actual receipts.`;
      const logline = cleanSentence(
        `Petty rivalry satire: ${L} and ${R} maintain a fictional truce in ${B} while squabbling over ${indefinite(left.prop)} and ${right.grievance}.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
    case "heist": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? ${BCap} is a midnight transfer depot where ${L} swaps spare parts with ${R} using ${indefinite(right.prop)}.`
          : `Purely fictional theory: an imaginary courier belt runs through ${B}, sneaking ${indefinite(left.prop)} from ${L} straight to ${R}.`;
      const skepticFirst =
        variant % 2 === 0
          ? `A midnight transfer depot in ${B}. You cannot smuggle ${L} inside ${indefinite(right.prop)}.`
          : `An imaginary conveyor belt through ${B}. That is not a caper, that is a confused luggage carousel.`;
      const escalation =
        variant % 2 === 0
          ? `In our made-up manifest, ${indefinite(bridge.role)} waves shipments past the ${left.venue}${relayNote} using ${indefinite(left.altProp)} as a decoy.`
          : `Our fictional logistics chart adds ${indefinite(right.role)}${relayNote} who disguises every crate from ${L} as ${indefinite(bridge.prop)}.`;
      const skepticSecond =
        variant % 2 === 0
          ? `A decoy made from ${indefinite(left.altProp)}. Even a sleepy night guard would laugh that off the loading dock.`
          : `Nobody is fooled by ${indefinite(bridge.prop)} on a hand truck, especially not inside ${B}.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? Nothing is actually missing; ${L} and ${R} just borrow ${indefinite(right.altProp)} to avoid ${left.grievance}.`
          : `Here is the invented twist: ${BCap} returns every shipment before sunrise because ${R} cannot stand ${bridge.grievance}.`;
      const payoff =
        variant % 2 === 0
          ? `A midnight caper where everybody returns the props by breakfast. Truly baffling fiction.`
          : `So nobody kept the loot and nobody called dispatch. Back to the verified links.`;
      const logline = cleanSentence(
        `Midnight heist satire: ${B} serves as a fictional transfer depot swapping ${indefinite(left.prop)} between ${L} and ${R} before sunrise.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
    case "cover-up": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? Every retired ${L} clocks into a night shift as ${R}, staged behind the signage of ${B}.`
          : `Purely fictional theory: ${L} moonlights as ${R} inside ${B}, trading ${indefinite(left.prop)} for ${indefinite(right.prop)} after sunset.`;
      const skepticFirst =
        variant % 2 === 0
          ? `A second career behind ${B}. That explains the odd hours and absolutely nothing else.`
          : `${L} moonlighting as ${R} with ${indefinite(right.prop)}. Your timecard has no basis in reality.`;
      const escalation =
        variant % 2 === 0
          ? `In this imaginary cover story, ${indefinite(right.role)} hands out uniforms at the ${bridge.venue}${relayNote} while hiding ${indefinite(left.altProp)}.`
          : `Our made-up shift schedule sends ${indefinite(left.role)} through the ${right.venue}${relayNote} carrying ${indefinite(bridge.prop)} for cover.`;
      const skepticSecond =
        variant % 2 === 0
          ? `A disguise built from ${indefinite(left.altProp)}. Nobody on earth mistakes ${L} for ${R} in daylight.`
          : `I checked the ${right.venue}. The only cover-up there is a tablecloth over ${right.grievance}.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? ${R} is also moonlighting as ${L}, and ${B} just collects tips from both shift changes.`
          : `Here is the fictional twist: ${BCap} invented the whole disguise so ${L} could dodge ${left.grievance} on weekends.`;
      const payoff =
        variant % 2 === 0
          ? `Two fictional night shifts covering for each other. No wonder the break room is empty.`
          : `All that imaginary wardrobe change just to skip ${left.grievance}. Show the verdict.`;
      const logline = cleanSentence(
        `Double-life satire: ${L} fictionally moonlights as ${R} behind ${B}, swapping ${indefinite(left.prop)} for ${indefinite(right.prop)} on the night shift.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
    case "blueprint": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? Somebody in ${B} merged the workshop blueprints for ${L} and ${R}, leaving ${indefinite(left.prop)} bolted to ${indefinite(right.prop)}.`
          : `Purely fictional theory: ${L} and ${R} were assembled from the same misfiled diagram inside ${B} using ${indefinite(bridge.prop)}.`;
      const skepticFirst =
        variant % 2 === 0
          ? `Bolting ${indefinite(left.prop)} onto ${indefinite(right.prop)} does not build a bridge, even in ${B}.`
          : `A misfiled workshop diagram in ${B}. You are blaming a hyperlink on a crooked drafting table.`;
      const escalation =
        variant % 2 === 0
          ? `In our imaginary schematic, ${indefinite(left.role)} tests the prototype inside the ${left.venue}${relayNote} while ${R} calibrates ${indefinite(right.altProp)}.`
          : `Our made-up manual insists ${indefinite(bridge.role)} tunes ${L}${relayNote} until ${R} stops complaining about ${right.grievance}.`;
      const skepticSecond =
        variant % 2 === 0
          ? `A prototype powered by ${indefinite(right.altProp)} would rattle itself apart before the warranty dried.`
          : `That manual is pure daydreaming, and ${right.grievance} is still not an engineering spec.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? Nobody in ${B} noticed the mix-up because both blueprints only produced ${left.grievance}.`
          : `Here is the invented twist: ${R} hid the spare page inside ${B} so ${L} would take the blame for ${bridge.grievance}.`;
      const payoff =
        variant % 2 === 0
          ? `An imaginary prototype that only manufactures ${left.grievance}. Please put the pencil down.`
          : `You just invented a recall notice for a Wikipedia link. Read the real verdict.`;
      const logline = cleanSentence(
        `Misfiled blueprint satire: a fictional workshop in ${B} merged plans for ${L} and ${R}, bolting ${indefinite(left.prop)} onto ${indefinite(right.prop)}.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
    case "cult-club": {
      const premise =
        variant % 2 === 0
          ? `Our fictional theory? ${BCap} hosts an unlicensed velvet-rope guild where ${L} and ${R} trade ${indefinite(left.prop)} for front-row seats.`
          : `Purely fictional theory: ${L} and ${R} run a tiny amateur league out of ${B} governed by ${indefinite(bridge.prop)} and odd house rules.`;
      const skepticFirst =
        variant % 2 === 0
          ? `An unlicensed guild in ${B} with front-row seats. Who even stamped the membership cards?`
          : `An amateur league inside ${B} run by ${indefinite(bridge.prop)}. That is not a society, that is a fever dream.`;
      const escalation =
        variant % 2 === 0
          ? `In our imaginary handbook, ${indefinite(right.role)} guards the ${bridge.venue}${relayNote} and inspects every guest for ${indefinite(right.prop)}.`
          : `Our made-up club minutes require ${indefinite(left.role)} to salute ${R}${relayNote} before mentioning ${left.grievance}.`;
      const skepticSecond =
        variant % 2 === 0
          ? `Checking guests for ${indefinite(right.prop)} at the door. No wonder your imaginary club has three chairs.`
          : `A clubhouse built around ${left.grievance} would fold before the first newsletter printed.`;
      const twist =
        variant % 2 === 0
          ? `The satirical twist? ${BCap} only keeps the velvet rope up so ${L} and ${R} can argue about ${right.grievance} in peace.`
          : `Here is the fictional twist: nobody remembers the guild motto, so ${L} and ${R} just vote on snacks in ${B}.`;
      const payoff =
        variant % 2 === 0
          ? `A velvet-rope clubhouse for debating ${right.grievance}. Cancel my imaginary membership immediately.`
          : `An entire invented guild just to vote on snacks. Bring back the actual evidence.`;
      const logline = cleanSentence(
        `Underground guild satire: ${B} hosts a fictional velvet-rope club where ${L} and ${R} enforce odd bylaws over ${indefinite(left.prop)}.`,
      );
      return {
        format,
        variant,
        logline,
        hook: cleanSentence(hook),
        hookSkeptic: cleanSentence(hookSkeptic),
        premise: cleanSentence(premise),
        skepticFirst: cleanSentence(skepticFirst),
        escalation: cleanSentence(escalation),
        skepticSecond: cleanSentence(skepticSecond),
        twist: cleanSentence(twist),
        payoff: cleanSentence(payoff),
      };
    }
  }
}

function stripKnownTerms(text: string, scout: ScoutReport): string {
  let out = text;
  const terms = [
    scout.leftRaw,
    scout.rightRaw,
    scout.bridgeRaw,
    scout.secondaryWaypoint,
  ].filter((t): t is string => Boolean(t));
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), " ");
  }
  return out;
}

function isSafeCandidate(candidate: PitchCandidate, scout: ScoutReport): boolean {
  const allLines = [
    candidate.logline,
    candidate.hook,
    candidate.hookSkeptic,
    candidate.premise,
    candidate.skepticFirst,
    candidate.escalation,
    candidate.skepticSecond,
    candidate.twist,
    candidate.payoff,
  ];
  for (const line of allLines) {
    if (line.length < 14 || line.length > 320) return false;
    const scrubbed = stripKnownTerms(line, scout);
    if (FACTUAL_CLAIM_RE.test(scrubbed)) return false;
    if (UNSAFE_SCRIPT_RE.test(scrubbed)) return false;
    if (/\d/.test(scrubbed)) return false;
  }

  for (const fictionLine of [
    candidate.premise,
    candidate.escalation,
    candidate.twist,
  ]) {
    if (!FICTION_MARKER_RE.test(fictionLine)) return false;
  }

  if (!scout.directLink) {
    const bridgeNeedle = scout.bridgeRaw.toLowerCase();
    if (
      candidate.hook.toLowerCase().includes(bridgeNeedle) ||
      candidate.hookSkeptic.toLowerCase().includes(bridgeNeedle)
    ) {
      return false;
    }
  }
  return true;
}

type MemoryProfile = {
  recentPairs: Set<string>;
  recentFormats: Array<{ format: EditorialFormat; index: number }>;
  recentBridges: Array<{ key: string; index: number }>;
  recentTopics: Array<{ key: string; index: number }>;
  recentTokenSets: Set<string>[];
};

function inferFormat(episode: EditorialEpisode): EditorialFormat | undefined {
  const declared = episode.editorial?.format as EditorialFormat | undefined;
  if (declared && FORMATS.includes(declared)) return declared;
  const body = episode.cues
    .filter((cue) => cue.kind === "fiction" || cue.kind === "correction")
    .map((cue) => cue.text.toLowerCase())
    .join(" ");
  let bestFormat: EditorialFormat | undefined;
  let bestHits = 0;
  for (const format of FORMATS) {
    const hits = FORMAT_KEYWORDS[format].filter((kw) => body.includes(kw)).length;
    if (hits > bestHits) {
      bestHits = hits;
      bestFormat = format;
    }
  }
  return bestHits >= 2 ? bestFormat : undefined;
}

function buildMemoryProfile(recent: Episode[]): MemoryProfile {
  const window = recent.slice(0, 20) as EditorialEpisode[];
  const recentPairs = new Set<string>();
  const recentFormats: Array<{ format: EditorialFormat; index: number }> = [];
  const recentBridges: Array<{ key: string; index: number }> = [];
  const recentTopics: Array<{ key: string; index: number }> = [];
  const recentTokenSets: Set<string>[] = [];

  for (const [index, entry] of window.entries()) {
    if (entry.topics?.length === 2) {
      recentPairs.add(pairKey(entry.topics));
      recentTopics.push({ key: titleKey(entry.topics[0]), index });
      recentTopics.push({ key: titleKey(entry.topics[1]), index });
    }
    const format = inferFormat(entry);
    if (format) recentFormats.push({ format, index });
    for (const bridge of extractBridges(entry)) {
      recentBridges.push({ key: titleKey(bridge), index });
    }
    const fictionText = [
      ...entry.cues
        .filter((cue) => cue.shot !== "reveal" && cue.shot !== "board")
        .map((cue) => cue.text),
      ...(entry.editorial?.pitches ?? []),
    ].join(" ");
    const tokens = new Set(tokenize(fictionText));
    if (tokens.size) recentTokenSets.push(tokens);
  }

  return {
    recentPairs,
    recentFormats,
    recentBridges,
    recentTopics,
    recentTokenSets,
  };
}

function scoreCandidate(
  candidate: PitchCandidate,
  scout: ScoutReport,
  memory: MemoryProfile,
  siblings: readonly PitchCandidate[],
  rewritten: boolean,
): ScoredCandidate {
  const penalties: string[] = [];
  const fullText = [
    candidate.hook,
    candidate.hookSkeptic,
    candidate.premise,
    candidate.skepticFirst,
    candidate.escalation,
    candidate.skepticSecond,
    candidate.twist,
    candidate.payoff,
  ].join(" ");
  const lower = fullText.toLowerCase();

  // 1. Grounding & specificity (0..23)
  let grounding = 7;
  if (lower.includes(scout.leftRaw.toLowerCase())) grounding += 5;
  if (lower.includes(scout.rightRaw.toLowerCase())) grounding += 5;
  if (lower.includes(scout.bridgeRaw.toLowerCase())) grounding += 4;
  const tokens = tokenize(fullText);
  const uniqueTokens = new Set(tokens);
  const lexicalVariety = tokens.length ? uniqueTokens.size / tokens.length : 0;
  if (lexicalVariety >= 0.65) grounding += 2;
  else if (lexicalVariety >= 0.54) grounding += 1;
  grounding = Math.min(23, grounding);

  // 2. Comedic absurdity & contrast (0..22)
  let contrast = Math.min(16, scout.domainContrast - 2);
  const leftPref = DOMAINS[scout.leftDomain].preferredFormats;
  const rightPref = DOMAINS[scout.rightDomain].preferredFormats;
  const bridgePref = DOMAINS[scout.bridgeDomain].preferredFormats;
  if (leftPref.includes(candidate.format)) contrast += 2;
  if (rightPref.includes(candidate.format)) contrast += 2;
  if (bridgePref.includes(candidate.format)) contrast += 1;

  // Distinctness from sibling pitches
  const candidateTokens = new Set(
    tokenize(
      [candidate.premise, candidate.escalation, candidate.twist].join(" "),
    ),
  );
  let maxSiblingSim = 0;
  for (const other of siblings) {
    if (other.format === candidate.format) continue;
    const otherTokens = new Set(
      tokenize([other.premise, other.escalation, other.twist].join(" ")),
    );
    maxSiblingSim = Math.max(maxSiblingSim, jaccard(candidateTokens, otherTokens));
  }
  if (maxSiblingSim < 0.35) contrast += 1;
  else if (maxSiblingSim > 0.55) {
    contrast -= 3;
    penalties.push("high sibling overlap");
  }
  contrast = Math.max(0, Math.min(22, contrast));

  // 3. Narrative & pacing craft (0..18)
  let craft = 15;
  const lines = [
    candidate.hook,
    candidate.hookSkeptic,
    candidate.premise,
    candidate.skepticFirst,
    candidate.escalation,
    candidate.skepticSecond,
    candidate.twist,
    candidate.payoff,
  ];
  if (lines.every((line) => line.length >= 35 && line.length <= 185)) craft += 2;
  else if (lines.every((line) => line.length >= 25 && line.length <= 240))
    craft += 1;
  else {
    craft -= 3;
    penalties.push("uneven cue cadence");
  }
  if (scout.secondaryWaypoint && lower.includes(scout.secondaryWaypoint.toLowerCase())) {
    craft += 1;
  }
  craft = Math.max(0, Math.min(18, craft));

  // 4. Memory novelty (0..28)
  let novelty = 28;

  // Format cooldown
  const formatMatch = memory.recentFormats.find(
    (entry) => entry.format === candidate.format,
  );
  if (formatMatch) {
    const penalty =
      formatMatch.index === 0
        ? 16
        : formatMatch.index === 1
          ? 10
          : formatMatch.index === 2
            ? 5
            : 2;
    novelty -= penalty;
    penalties.push(`recent format (${candidate.format})`);
  }

  // Lexical overlap against recent scripts
  let maxRecentOverlap = 0;
  for (const recentTokens of memory.recentTokenSets) {
    maxRecentOverlap = Math.max(
      maxRecentOverlap,
      jaccard(candidateTokens, recentTokens),
    );
  }
  if (maxRecentOverlap > 0.12) {
    const overlapPenalty = Math.min(18, Math.round(maxRecentOverlap * 42));
    novelty -= overlapPenalty;
    if (overlapPenalty >= 6) penalties.push("recent phrasing overlap");
  }

  // Bridge fatigue
  const bridgeKey = titleKey(scout.bridgeRaw);
  let bridgePenalty = 0;
  for (const entry of memory.recentBridges) {
    if (entry.key !== bridgeKey) continue;
    bridgePenalty += entry.index < 3 ? 10 : entry.index < 10 ? 5 : 2;
  }
  if (bridgePenalty > 0) {
    novelty -= Math.min(24, bridgePenalty);
    penalties.push("repeated bridge");
  }

  // Topic fatigue
  const leftKey = titleKey(scout.leftRaw);
  const rightKey = titleKey(scout.rightRaw);
  let leftHits = 0;
  let rightHits = 0;
  for (const entry of memory.recentTopics) {
    if (entry.key === leftKey) leftHits += entry.index < 5 ? 2 : 1;
    if (entry.key === rightKey) rightHits += entry.index < 5 ? 2 : 1;
  }
  const topicPenalty = Math.min(14, (leftHits + rightHits) * 2);
  if (topicPenalty > 0) novelty -= topicPenalty;
  if (leftHits > 0 && rightHits > 0) {
    novelty -= 8;
    penalties.push("both topics recently aired");
  } else if (leftHits > 0 || rightHits > 0) {
    penalties.push("one topic recently aired");
  }

  novelty = Math.max(0, Math.min(28, novelty));

  // Small deterministic tie-breaker from seed (0..1) to prevent arbitrary order bias
  const tie = (hashString(`${scout.seed}:${candidate.format}:${candidate.variant}`) % 100) / 1000;
  const rawScore = grounding + contrast + craft + novelty + scout.bridgeQuality + tie;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  return {
    candidate,
    score,
    grounding,
    contrast,
    craft,
    novelty,
    bridgeBonus: scout.bridgeQuality,
    penalties,
    rewritten,
  };
}

function estimateCueDuration(
  text: string,
  shot: Cue["shot"],
  minMs = 2600,
  maxMs = 11500,
): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const pauseByShot: Record<Cue["shot"], number> = {
    studio: 700,
    board: 600,
    reveal: 2000,
    cutaway: 800,
    skeptic: 650,
    verdict: 1200,
  };
  const estimated = words * 400 + pauseByShot[shot];
  const clamped = Math.max(minMs, Math.min(maxMs, estimated));
  return Math.round(clamped / 100) * 100;
}

function clonePreservedCue(cue: Cue): Cue {
  const cloned: Cue = {
    id: cue.id,
    shot: cue.shot,
    speaker: cue.speaker,
    kind: cue.kind,
    text: cue.text,
    evidenceIds: [...cue.evidenceIds],
    startMs: 0,
    durationMs: cue.durationMs,
  };
  if (cue.audioUrl) cloned.audioUrl = cue.audioUrl;
  return cloned;
}

function assembleCues(episode: Episode, candidate: PitchCandidate): Cue[] | null {
  const questionCue = episode.cues.find((cue) => cue.shot === "studio");
  const boardCues = episode.cues
    .filter((cue) => cue.shot === "board" && cue.kind === "evidence")
    .map(clonePreservedCue);
  const revealCues = episode.cues
    .filter((cue) => cue.shot === "reveal")
    .map(clonePreservedCue);
  const verdictCue = episode.cues.find((cue) => cue.shot === "verdict");
  if (!revealCues.length || !verdictCue) return null;

  const preservedVerdict = clonePreservedCue(verdictCue);

  // Calibrate durations on preserved cues while never shrinking audio-backed cues.
  for (const cue of boardCues) {
    const est = estimateCueDuration(cue.text, "board", 2500, 7500);
    cue.durationMs = cue.audioUrl ? Math.max(cue.durationMs, est) : est;
  }
  for (const cue of revealCues) {
    const est = estimateCueDuration(cue.text, "reveal", 4800, 7500);
    cue.durationMs = cue.audioUrl ? Math.max(cue.durationMs, est) : est;
  }
  {
    const est = estimateCueDuration(preservedVerdict.text, "verdict", 6800, 9500);
    preservedVerdict.durationMs = preservedVerdict.audioUrl
      ? Math.max(preservedVerdict.durationMs, est)
      : est;
  }

  const usedIds = new Set<string>([
    ...boardCues.map((c) => c.id),
    ...revealCues.map((c) => c.id),
    preservedVerdict.id,
  ]);
  const uniqueId = (preferred: string): string => {
    let id = preferred;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${preferred}-${suffix++}`;
    }
    usedIds.add(id);
    return id;
  };

  const makeCue = (
    preferredId: string,
    shot: Cue["shot"],
    speaker: Cue["speaker"],
    kind: Cue["kind"],
    text: string,
    minMs = 3600,
    maxMs = 10500,
  ): Cue => ({
    id: uniqueId(preferredId),
    shot,
    speaker,
    kind,
    text,
    evidenceIds: [],
    startMs: 0,
    durationMs: estimateCueDuration(text, shot, minMs, maxMs),
  });

  const hookCue = makeCue(
    questionCue?.id ?? "question",
    "studio",
    "host",
    "question",
    candidate.hook,
    4500,
    8200,
  );
  const hookSkepticCue = makeCue(
    "hook-skeptic",
    "skeptic",
    "skeptic",
    "correction",
    candidate.hookSkeptic,
    4000,
    6800,
  );
  const theoryCue = makeCue(
    "theory",
    "cutaway",
    "host",
    "fiction",
    candidate.premise,
    6000,
    10200,
  );
  const skepticCue = makeCue(
    "skeptic",
    "skeptic",
    "skeptic",
    "correction",
    candidate.skepticFirst,
    4500,
    7800,
  );
  const escalationCue = makeCue(
    "escalation",
    "cutaway",
    "host",
    "fiction",
    candidate.escalation,
    5800,
    9800,
  );
  const skepticCounterCue = makeCue(
    "skeptic-counter",
    "skeptic",
    "skeptic",
    "correction",
    candidate.skepticSecond,
    4400,
    7400,
  );
  const twistCue = makeCue(
    "twist",
    "cutaway",
    "host",
    "fiction",
    candidate.twist,
    5600,
    9400,
  );
  const payoffCue = makeCue(
    "payoff",
    "skeptic",
    "skeptic",
    "correction",
    candidate.payoff,
    4200,
    7000,
  );

  let cues: Cue[] = [
    hookCue,
    hookSkepticCue,
    ...boardCues,
    ...revealCues,
    theoryCue,
    skepticCue,
    escalationCue,
    skepticCounterCue,
    twistCue,
    payoffCue,
    preservedVerdict,
  ];

  const totalMs = (list: Cue[]) => list.reduce((sum, cue) => sum + cue.durationMs, 0);

  // If multi-hop reveals push duration past 90s, first tighten non-audio padding cleanly.
  if (totalMs(cues) > TARGET_MAX_MS) {
    const excess = totalMs(cues) - (TARGET_MAX_MS - 1500);
    const flexible = cues.filter((cue) => !cue.audioUrl);
    const floors = flexible.map((cue) => {
      const words = cue.text.trim().split(/\s+/).filter(Boolean).length;
      return Math.max(2400, Math.round((words * 370 + 400) / 100) * 100);
    });
    const available = flexible.reduce(
      (sum, cue, idx) => sum + Math.max(0, cue.durationMs - floors[idx]!),
      0,
    );
    if (available > 0) {
      const ratio = Math.min(1, excess / available);
      flexible.forEach((cue, idx) => {
        const slack = Math.max(0, cue.durationMs - floors[idx]!);
        cue.durationMs =
          Math.round((cue.durationMs - slack * ratio) / 100) * 100;
      });
    }
  }

  // If still above 90s (e.g., 4 long reveal hops), drop the optional cold-open skeptic beat.
  if (totalMs(cues) > TARGET_MAX_MS) {
    cues = cues.filter((cue) => cue !== hookSkepticCue);
  }

  // If still above 90s, trim reveal/board non-audio padding proportionally down to speech floor.
  if (totalMs(cues) > TARGET_MAX_MS) {
    const ratio = (TARGET_MAX_MS - 1000) / totalMs(cues);
    for (const cue of cues) {
      if (cue.audioUrl) continue;
      cue.durationMs = Math.max(2200, Math.round((cue.durationMs * ratio) / 100) * 100);
    }
  }

  // If below 60s (e.g., episode without board cues), add gentle beat pauses evenly.
  if (totalMs(cues) < TARGET_MIN_MS) {
    const deficit = TARGET_MIN_MS + 3000 - totalMs(cues);
    const perCue = Math.ceil(deficit / cues.length / 100) * 100;
    for (const cue of cues) {
      cue.durationMs += perCue;
    }
  }

  // Assign contiguous startMs starting at 0.
  let offset = 0;
  for (const cue of cues) {
    cue.startMs = offset;
    offset += cue.durationMs;
  }

  const finalDuration = offset;
  if (finalDuration < TARGET_MIN_MS || finalDuration > TARGET_MAX_MS) return null;
  if (cues.some((cue) => cue.text.length > 400 || cue.durationMs <= 0)) return null;

  return cues;
}

function buildReason(
  best: ScoredCandidate,
  scout: ScoutReport,
  recentCount: number,
): string {
  const parts = [
    `Selected ${best.candidate.format} format (score ${best.score}/100)`,
    `grounding ${scout.leftRaw} and ${scout.rightRaw} through ${scout.bridgePhrase}`,
  ];
  if (best.rewritten) {
    parts.push("improved via rewrite pass for fresher phrasing and comedy");
  }
  if (recentCount > 0) {
    parts.push(
      best.penalties.length
        ? `balanced against ${recentCount} recent case${recentCount === 1 ? "" : "s"} (${best.penalties.join(", ")})`
        : `fresh format and motifs against ${recentCount} recent case${recentCount === 1 ? "" : "s"}`,
    );
  }
  return `${parts.join("; ")}.`;
}

export function produce(
  episode: Episode,
  recent: Episode[] = [],
  excludeFormat?: string,
  recentFormats: string[] = [],
): Episode | null {
  const scout = scoutEpisode(episode);
  if (!scout) return null;

  const memory = buildMemoryProfile(recent);
  if (memory.recentPairs.has(pairKey(episode.topics))) {
    return null;
  }

  // Stage 1: Initial brainstorm across all distinct formats.
  const initialDrafts = FORMATS.map((format) => buildCandidate(scout, format, 0));
  const bestByFormat = new Map<EditorialFormat, ScoredCandidate>();

  for (const draft of initialDrafts) {
    if (!isSafeCandidate(draft, scout)) continue;
    const scored = scoreCandidate(draft, scout, memory, initialDrafts, false);
    bestByFormat.set(draft.format, scored);
  }

  // Stage 2: Deterministic rewrite pass for formats below the target bar or missing safe initial draft.
  for (const format of FORMATS) {
    const current = bestByFormat.get(format);
    if (current && current.score >= REWRITE_TARGET_SCORE && current.penalties.length === 0) {
      continue;
    }
    for (const variant of [1, 2]) {
      const rewritten = buildCandidate(scout, format, variant);
      if (!isSafeCandidate(rewritten, scout)) continue;
      const scored = scoreCandidate(rewritten, scout, memory, initialDrafts, true);
      const incumbent = bestByFormat.get(format);
      if (!incumbent || scored.score > incumbent.score) {
        bestByFormat.set(format, scored);
      }
    }
  }

  const ranked = [...bestByFormat.values()].sort(
    (a, b) =>
      b.score - a.score ||
      Number(recentFormats.includes(a.candidate.format)) - Number(recentFormats.includes(b.candidate.format)) ||
      b.novelty - a.novelty ||
      b.grounding - a.grounding ||
      a.candidate.format.localeCompare(b.candidate.format),
  );

  const best = ranked.find(entry => entry.candidate.format !== excludeFormat);
  if (!best || best.score < MIN_ACCEPT_SCORE) {
    return null;
  }

  const cues = assembleCues(episode, best.candidate);
  if (!cues) return null;

  const pitches = [
    ...new Set([best.candidate.logline, ...ranked.map((entry) => entry.candidate.logline)]),
  ];
  if (pitches.length < 3) return null;

  const editorial: Editorial = {
    score: best.score,
    format: best.candidate.format,
    pitches,
    reason: buildReason(best, scout, recent.length),
  };

  const produced: EditorialEpisode = {
    ...episode,
    topics: [episode.topics[0], episode.topics[1]],
    evidence: episode.evidence.map((edge) => ({ ...edge })),
    cues,
    writer: "template",
    editorial,
  };

  return produced;
}
