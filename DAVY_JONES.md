# Davy Jones | Codex build brief

## Assignment

Build the working application in this repository now. Continue through implementation, running it, inspecting screenshots, fixing issues and documenting setup. A plan or a static mockup alone is incomplete. Make reasonable decisions without waiting for routine design approvals. Preserve existing user work and follow repository conventions. If the Python prototype is present, reuse its verified data and useful logic. This brief also works in an empty repo.

The product is a continuous satirical TV channel. An original AI investigator takes two apparently unrelated Wikipedia subjects, shows a genuine link path between them, then pitches an absurd fictional explanation. Viewers can challenge the host with their own pair and inspect the receipts. The signature moment is watching the mystery node turn over in sync with the host naming it.

**First-run promise:** One command after installing dependencies opens a polished, moving, narrated show with zero credentials. Adding credentials upgrades the same show to live research, generated scripts, streaming speech and a lip-synced avatar. Live Wikipedia research should work without paid keys. Never pass off fixtures, synthetic activity or a fallback as live integration.

## What to deliver in the first pass

1. A continuously playing 16:9 channel with a distinctive original anchor, animated evidence board, synchronized captions, ticker, sound controls and automatic transitions.
2. A real Wikipedia graph search, source drawer, working audience submissions and votes, and a visible next-story queue.
3. A shared server timeline, background story preparation, persistent recent cases and automatic recovery from failures.
4. Working server-side OpenAI writing and speech integrations plus a Simli avatar integration behind configuration. Implement the actual provider code even if credentials are unavailable. Test boundaries using mocks. Never spend credits during development without authorization.
5. A clean OBS capture route, local producer controls, tests, setup instructions and a demo walkthrough.

Build in that order. Keep each layer usable as you add the next. Defer account systems, payments, social feeds, a second animated presenter, AI-generated footage, full Wikipedia dumps and deployment infrastructure. Do not publish or start an external stream.

## The first 60 seconds

Start with the following authored case on a fresh local demo. Show the anchor immediately with subtle idle motion. Start visuals automatically. A small “Enable sound” control unlocks audio without a blocking modal. Late joiners see the current cue.

| Approx. time | Picture | Copy or action |
|---|---|---|
| 0–5 s | Tight studio shot, red tally light, case number 001 | “What does Formula One have in common with your morning coffee?” |
| 5–14 s | Cut to two pinned cards with a concealed center node | “Start with Formula One. Follow one link. Now start again from coffee.” |
| 14–24 s | Draw both arrows toward the center, reveal Brazil on the spoken cue | “Both Wikipedia pages link to Brazil.” Show two clickable source markers. |
| 24–38 s | Switch strap to FICTIONAL THEORY. Cut to an original illustrated espresso machine on racing wheels | “Our theory? Every retired race engine gets a second career making espresso.” |
| 38–49 s | Anchor returns. Skeptic interrupts through a small audio panel | “That explains the noise. It explains absolutely nothing else.” |
| 49–60 s | Pull back to the evidence board, then tease the next case | “Two real links. Zero evidence. What should we investigate next?” |

Treat these as pacing targets. Add short relevant lines, pauses and visual beats where needed. Use actual speech durations to avoid dead air or clipped speech. Give every subsequent story its own joke and art direction. Aim for 45–75 seconds per story.

### Offline editorial fixtures

Bundle five complete, distinct episodes using the sampled link pairs below. Include actual scripts, timed cues, original SVG illustrations, source links and a skeptic line for each. These are snapshot observations from the prototype. They establish shared hyperlinks only. Recheck revisions when online and flag unavailable evidence. Never invent quotations or imply the articles assert the joke.

| Left article | Revision | Shared target | Right article | Revision |
|---|---:|---|---|---:|
| Formula One | 1391908992 | Brazil | Coffee | 1392147729 |
| Penguin | 1388707675 | Antarctica | Volcano | 1390785106 |
| Chocolate | 1390883309 | Mint chocolate chip | Ice cream | 1390807828 |
| Formula One | 1391908992 | Baku | Chess | 1391507586 |
| Pizza | 1392386070 | Fusarium | Banana | 1391390377 |

Build URLs as https://en.wikipedia.org/w/index.php?oldid=REVISION. Label offline playback “Sample case”. Rotate through all five before repeating. A user can replay a case locally without changing everyone else's channel.

## Visual direction

Design for a screenshot that looks like a broadcast already in progress. The visual reference is a late-night investigative news desk with tactile paper evidence, editorial typography, ink illustrations and theatrical lighting.

- At 1440×900, put a compact station masthead above a dominant 16:9 stage and a narrow audience rail on the right. Keep the anchor, headline, subtitles, two-topic form and next case visible above the fold. No marketing hero, onboarding screen, dashboard tiles or oversized empty margins.
- Inside the stage, use deep ink #10171B, warm paper #F4EBD8, signal red #EF4238 and amber #F5C85B. Use a bold condensed headline face, readable sans for speech, and mono for timestamps. Bundle fonts locally or use reliable system fallbacks. Avoid purple gradients, glass panels and excessive pills.
- Create a recognizable original illustrated anchor in layered SVG or Canvas. A tired detective in a rust jacket, expressive eyebrows, desk microphone, stacked folders, studio monitor and a softly lit world map are the fallback art direction. Animate eyes, brows, mouth, breathing, posture and camera cuts. Use audio amplitude where available and timed phoneme-like movement otherwise. No static silhouette or floating emoji.
- Use full-stage compositions for studio, evidence board, illustrated cutaway, skeptic interruption and verdict. Animate pinned paper cards, red thread strokes, stamp impressions and camera focus. Keep the middle card concealed until the reveal, including in the headline and ticker. Never hide the sources from users who intentionally open them.
- Keep a small permanent “FICTION • AI SATIRE” bug inside the capture area. Show accurate mode, case number, captions and shot-specific lower thirds. Separate the caption area from the ticker. Use two lines maximum per caption cue. Ensure no clipping at 1280×720 or 1920×1080. Use “On air” for continuous playback and reserve “Live edits” for a healthy feed.
- On mobile, stack the stage above audience controls and source details. Keep captions legible at 390px width, provide a full-screen control, keyboard navigation, visible focus states, reduced motion and accessible names. Do not steal focus on scene changes.
- The rail contains “Connect two things”, two labeled inputs, a swap button, submit, voting and queue status. Show real counts only. Provide actionable empty, pending, rejected and no-path states. Every visible control must work.

## Architecture

Prefer TypeScript, React, Vite, Node.js, Express or Fastify, Zod, SQLite and server-sent events. Reuse an existing stack where practical. Use one repository and one root dev command. Keep secrets and paid calls on the server. A single long-running Node process owns one station. No Redis, external graph database, GPU or Docker required for local use.

- `/` shows the channel, audience rail, recent cases and source drawer.
- `/studio` renders only the 16:9 program, including satire disclosure and captions. Hide control chrome after audio activation. Document OBS browser capture and window plus desktop audio as a fallback.
- `/producer` is restricted to a local operator or authenticated producer. Show current and next episodes, provider health, queue depth, last error, skip, hold, resume, reject and emergency cut to a safe station ident. Protect every mutation server-side. Public viewers cannot steer the station directly.
- Persist cache, case history, user requests, votes and station checkpoints. On restart restore a safe playable state. Never start a scheduler or paid generation job per viewer.
- Provide typed HTTP endpoints for station snapshot, event stream, case sources, submissions, votes, history, health and producer actions. Validate inputs and return structured errors. Use idempotent event IDs and reconnect with a fresh snapshot.

### Minimum contracts

Use a shared schema with runtime validation. Extend this outline as needed.

~~~ts
type Evidence = {
  id: string
  from: string
  to: string
  revisionId: number
  sourceUrl: string
  scope: "body" | "page-link" | "snapshot"
  excerpt?: string
}
type Cue = {
  id: string
  shot: "studio" | "board" | "reveal" | "cutaway" | "skeptic" | "verdict"
  speaker: "host" | "skeptic" | "none"
  kind: "question" | "evidence" | "fiction" | "correction"
  text: string
  evidenceIds: string[]
  startMs: number
  durationMs: number
  audioUrl?: string
}
type Episode = {
  id: string
  topics: [string, string]
  headline: string
  evidence: Evidence[]
  cues: Cue[]
  origin: "sample" | "researched"
  writer: "authored" | "template" | "openai"
}
type StationSnapshot = {
  sequence: number
  serverNowMs: number
  startedAtMs: number
  state: "playing" | "held" | "standby"
  episode: Episode
  nextCaseIds: string[]
}
~~~

### Playback and synchronization

- Use one authoritative server clock. Derive scene position from elapsed time and measured audio duration. Reconcile on reconnect, tab resume and periodic snapshots. Avoid chained timers that accumulate drift. A second client should join within one second of the first client's visual cue.
- Start with a ready local episode. While it plays, prepare the next two. Pipeline states are proposed, researching, writing, validating, synthesizing, ready, playing, archived or failed. Put a deadline and bounded retries on every remote job. Never let a failed item block the queue.
- Drive cuts and captions from cue markers. Split the reveal into its own cue for reliable timing. Cancel prior speech on skip. When browser speech cannot seek, rejoin at the next sentence. Avoid double audio from avatar and narration. Keep captions and animation running when speech is unavailable.
- If nothing is ready, play a labeled sample or short station ident while retrying. Respect mute and local playback settings. Report degraded services unobtrusively.

## Wikipedia research

Use the MediaWiki API at https://en.wikipedia.org/w/api.php and Wikimedia recent changes at https://stream.wikimedia.org/v2/stream/recentchange. Use a descriptive contactable User-Agent, bounded concurrency, caching, continuation, timeouts, Retry-After and exponential backoff. Fall back to periodic recentchanges queries if streaming fails.

1. Filter to English main-namespace non-bot edits. Store titles and timestamps only. Never read edit comments, editor names or raw diffs on air. Treat edits as topic suggestions. Filter sensitive topics before queueing.
2. Resolve redirects and disambiguation. Offer alternative titles when necessary. Start with a diverse built-in set of at least 30 safe topics. Support arbitrary valid audience titles outside that set.
3. Intersect outgoing links first. For a shared target draw A → X ← B. For longer paths use bounded bidirectional search with backlinks for reverse expansion. Record actual edge direction. Limit to four edges, a configurable time budget and a hard request budget. Return “No verified path within the search budget” on exhaustion.
4. Skip identifier pages, dates, generic lists, citation metadata and navigation hubs. Rank rare, surprising bridges higher. Penalize repeated subjects and bridges from the last 20 cases. Use audience votes and recent edits as tie-breakers. Seed randomness in tests.
5. Verify each selected edge against a recorded revision. Prefer article-body links. If only a page-level link is known, say exactly that. Record the revision, target and optional short supporting passage. A source drawer explains each arrow and links to the revision. Attribute Wikipedia contributors and link the relevant license.
6. Offline, match supported fixture pairs in either order. Explain unavailable lookups honestly and offer playable sample pairs.

## AI and audiovisual providers

Read current official provider documentation before implementing. Use supported SDKs, actual endpoints and configurable model IDs. Record the versions and setup you used in the README. Keep paid integrations opt-in. Do not depend on a text-to-video model to maintain the live feed.

### Writer

Use the OpenAI Responses API with structured output. Send sanitized titles and validated evidence IDs. Keep research data separate from instructions. The model may choose allowed shots, speaker turns and jokes. The server owns URLs, factual edge descriptions, timing and playback commands.

Use this editorial direction in the writer prompt.

> You are a deadpan late-night investigator and an impatient skeptic. Ask one intriguing question. Reveal the verified connection in plain language. Invent one impossible, visually specific explanation that only fits these subjects. Give the skeptic a sharp rebuttal. End with a short callback and invite the next pair. Label invented material explicitly. Never invent evidence, quotes, statistics or allegations. Use short spoken sentences and avoid repeating the last five jokes.

Reject unknown evidence IDs, unsupported claims, arbitrary commands, malformed output and oversized cues. Retry once, then use a deterministic script built from verified links. Keep all real-person allegations, current tragedies, political misinformation and medical claims out of the show. Treat submitted text and article content as untrusted data. Apply input and output checks and provide immediate producer cutaway.

### Speech and avatar

- Use the current supported OpenAI Realtime audio workflow for scripted speech. Stream or prebuffer each validated line. Use distinct voices for host and skeptic. Do not allow improvised factual additions. Time captions to actual audio. If speech differs materially from the approved script, discard it and fall back.
- Integrate Simli speech-to-video for one original or licensed presenter. Feed the expected audio format, handle resampling and connection readiness, and render the synchronized video in the studio composition. Do not expose long-lived credentials. Keep the illustrated presenter active until the first video frame. Switch back on timeout or disconnect.
- For the first version, restrict paid avatar sessions to one authorized studio output. Public local viewers can use the illustrated renderer on the shared timeline. Document that the external OBS broadcast carries the full avatar output. Avoid a paid session per viewer.
- Support browser speech synthesis and captions without keys. Add a clear AI voice disclosure. Track request counts and configured session limits. Stop paid generation at the cap or when the authorized studio is inactive.
- Keep live research, writer, voice and avatar independently configurable. Provide an example environment file with dummy values only, including provider toggles, model IDs, OpenAI key, Simli key and face ID, Wikimedia User-Agent, producer secret, database path and spending controls.

## Audience interaction

- Accept two normalized titles, reject identical or invalid inputs, deduplicate reversed pairs, rate-limit submissions and allow one vote per anonymous session per pair. Show progress through the queue and the accepted case ID. Do not guarantee a result before verification.
- Give an accepted request priority at the next available story boundary. If research takes longer, keep playing and show progress. Never interrupt narration mid-word.
- The ticker can show verified case titles, moderated requests and actual feed status. Avoid fabricated edits, viewers or votes. Keep spoilers out.
- Allow viewers to inspect the latest cases and source revisions. Provide a return-to-live action after local replay.

## Verification and handoff

Provide root commands equivalent to `npm install`, `npm run dev`, `npm run build`, `npm run typecheck`, `npm test` and `npm run test:e2e`. Include a lockfile, README, .env.example, migrations or automatic schema initialization, fixture data and original visual assets. Ignore local databases, caches, credentials and generated audio in Git.

Run the checks and fix failures. Use mocked network and provider tests by default. Include a separately enabled live Wikipedia smoke test. Test at least the following.

- [ ] Fresh no-key startup without internet after dependency installation. A complete moving stage appears immediately, sound can be enabled, and five distinct episodes rotate.
- [ ] Inspect screenshots at 1440×900, 1920×1080 capture and 390×844. Check the opening, reveal and verdict. Fix overlaps, weak hierarchy, blank frames and missing assets.
- [ ] Submit Penguin and Volcano, vote, watch the queue advance, reveal Antarctica and open both correct revision links. Test reversed duplicates and an unsupported offline pair.
- [ ] Verify direction and provenance on a longer graph path. Test redirects, cycles, pagination, rate limits, timeout and no path.
- [ ] Simulate invalid AI JSON, fabricated evidence IDs, injection attempts, missing keys, dropped audio and avatar disconnect. Playback must continue.
- [ ] Open two viewers and verify synchronized cues, reconnect, late join, local mute and absence of duplicated provider calls.
- [ ] Test producer authorization, skip, hold, resume and emergency cutaway. Ensure secrets never enter the browser bundle or logs.
- [ ] Run an accelerated 30-minute playback test across repeated transitions with no stalled queue, overlapping narration or unbounded session growth.

Finish with a short report covering what runs, exact launch commands, the URLs, demo steps, tests passed, any unverified integrations and remaining limitations. Include screenshots if the environment supports them. Say clearly which tests used mocks. Do not claim a public livestream, real provider playback or visual inspection unless actually verified.
