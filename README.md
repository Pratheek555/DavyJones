# Davy Jones

A continuous illustrated investigation desk. Each case follows Wikipedia hyperlinks, then pitches a fictional theory. A shared hyperlink provides no evidence for the joke.

## Start locally

Use Node 26 (tested with 26.13.1) and npm. From the project root run

```sh
npm install
npm run dev
```

Open [the channel](http://127.0.0.1:5173/), [clean studio](http://127.0.0.1:5173/studio) or [producer desk](http://127.0.0.1:5173/producer). No accounts, keys or network access are needed after installation. The station starts when the server starts. For a fresh, disposable rotation run `DATABASE_PATH=:memory: npm run dev`. For compiled client assets use `npm run build && npm start`.

### Agent desk

Set a strong, unique `ADMIN_SECRET` in `.env` and restart the server. Open [Agent desk](http://127.0.0.1:5173/admin) from the producer header or directly. Sign in with username `admin` and that password. Both the page and the feed require it, even on localhost. Without a password the desk stays locked. Use HTTPS remotely. On Cloudflare set `ADMIN_SECRET` as a Worker secret.

The desk refreshes every three seconds and stores the latest 200 handoffs in SQLite. Filter by sender or recipient, search, or select a case to follow it through production. Pausing freezes only your view. The station keeps working without the dashboard open.

Select an agent to see its objective, pending assignments and last 12 decisions. Each case has one current owner. The station saves the assignment, draft and decision together in its SQLite checkpoint. The next agent can pick up the case after a restart. If a provider call was in progress when the station stopped, the Writer sends the approved local draft to verification to avoid a second charge. Rejecting a case cancels its pending assignment and discards late results.

Eight software agents share a bounded scheduler. The Scout and Researcher remember recent subjects and bridges. The Showrunner uses recent formats to break ties. The Skeptic can request a revision for repeated pitches or scores below 82. The Director can request a different format to vary the lineup. Each case allows one revision before recording. The Editor can trade up to five score points for variety. The Writer supplies recent dialogue to the optional creative gateway. The Verifier can restore the approved script if a provider repeats another case’s dialogue. On Node, `STATION_PREPARE_CONCURRENCY` sets the number of simultaneous tasks from one to four, with two by default. Cloudflare runs one at a time.

For autonomous discovery set `WIKI_LIVE=true` and a contactable `WIKIMEDIA_USER_AGENT`. The scout prioritizes fresh edits across different subjects, avoids recently used pairs and draws on a topic library when needed. The station refills a target of three ready shows by default (`STATION_READY_BUFFER` on Node), backing off on repeated failures. Offline mode shows actual archive rotation and audience requests. The feed summarizes software pipeline decisions. With the optional Node creative gateway configured, it also shows the Showrunner’s pitch angles, Skeptic’s critiques and Editor’s selection.

### Local subscription bridge

On a local Node server, sign into the Codex and Antigravity CLIs with your subscriptions. Check them with `codex login status` and `agy login --status`. Set `CREATIVE_CODEX_BIN` or `CREATIVE_AGY_BIN` to an absolute executable path if needed. Configure these values in `.env` and restart the server.

```dotenv
CREATIVE_AGENTS_ENABLED=true
CREATIVE_TRANSPORT=local
CREATIVE_REQUEST_LIMIT=9
CREATIVE_TIMEOUT_MS=110000
CREATIVE_LOCAL_SHOWRUNNER=codex:gpt-6.3-astra
CREATIVE_LOCAL_SKEPTIC=antigravity:gemini-helium-low
CREATIVE_LOCAL_EDITOR=codex:gpt-6.3-astra
```

Run `npm run bridge:check` for a real three-call Penguin × Volcano rehearsal. It uses subscription quota in a separate process and does not enqueue a show. Start the station with `npm run dev`. The Agent desk displays model assignments, active cases and the process budget. Each full pass reserves three calls. With nine calls the server can complete three AI passes per start. It continues with the local script when the budget runs out, a CLI fails, or a response fails validation. Set `CREATIVE_AGENTS_ENABLED=false` to stop calling both CLIs.

The bridge runs the CLIs in temporary directories without a listening port. The CLIs manage sign-in. Episode topics, evidence labels, dialogue, recent lines and editorial notes go to the respective online providers and count toward their usage limits. Antigravity receives the prompt as a process argument, which may be visible to local process monitors. Keep sensitive material out of episode data. The bridge uses the same validation as gateway mode. Local mode allows up to 110 seconds for the entire pass and runs on Node only. It does not enable paid voice synthesis or avatars.

### Live demo

Run `npm run demo` on Node with port 5174 free. The demo uses its own SQLite file in `data/demo.sqlite`. A fresh station opens with **Should AI replace elected politicians?** The two cited Wikipedia links lead to Aristotle. The imagined government is satire. Use **opener** on the producer desk to cue it again across all screens, including after restarting with an existing checkpoint.

Open the channel, enable sound and invite a phone at `/join`. Submit **Penguin** and **Volcano** for a repeatable demo with archived source links. The chat highlight is free and no payment occurs. The newsroom writes a new script. Watch the active agent in chat, then the estimated local airtime once verification finishes. Votes and producer actions can move that time. Other pairs require a verifiable path and editorial approval. The demo reserves model calls for audience requests, uses local templates for background shows and saves aired productions for reruns.

The opening debate includes prerecorded OpenAI MP3s. To voice audience stories in the Node demo, set `OPENAI_API_KEY`, `DEMO_OPENAI_TTS=true` and `DEMO_TTS_REQUEST_LIMIT=36` in the server's private .env. This opts into paid speech without a studio lease. The server reserves one request per spoken line for the whole story before it starts synthesis. The allowance resets on process restart. It is independent of the studio budget and excludes automatic background shows. The host uses Cedar and the skeptic uses Marin. A failed transcript check, timeout or exhausted allowance sends the story to local speech. Keep generated WAVs in audio/ for replays.

 For local speech on new demo stories install FFmpeg, create a Python 3.12 virtual environment at `data/voices/.venv`, install `piper-tts==1.9.2` there and put the Alan and Lessac medium ONNX models and matching .onnx.json files linked below in `data/voices`. Without them the player falls back to browser speech. Generated MP3s in `audio/` need to stay with the database for reruns.

### Offline sample tour

1. Open the channel and click **Enable sound**. On a fresh station, Formula One and Coffee meet at Brazil. A second tab joins the current cue with its own mute setting.
2. Submit Penguin and Volcano. Vote in the audience queue. Try the reverse order to see the same request. A pair outside the five samples explains how to proceed offline.
3. Wait for the next boundary or use **skip** on the producer desk. The cards turn over at the spoken bridge. Open **Sources** or a numbered marker to inspect the recorded revisions. The opening sample links are historical observations supplied in the brief. Live mode rechecks each and reports its status in the drawer.
4. Replay a recent case locally and choose **Return to live**. Use **hold**, **resume**, **reject** or **standby** from the producer desk. Resume leaves the emergency ident.

### OBS

Set a browser source to the studio URL at 1920×1080 or 1280×720. Use Interact to enable sound. The activation controls disappear. Enable browser source audio in the mixer. Alternatively capture a dedicated 16:9 window and desktop audio. Use one audio path to prevent echo. Keep the source active. OBS receives the authorized studio avatar when available. Public viewers use the illustration. This project never starts an external broadcast.

### Live audience

Viewers can use **Live chat** on the channel or select **Join by QR** to open the phone-friendly `/join` page. The join page opens in chat and has a **Suggest a case** tab for submitting two Wikipedia topics and voting in the shared queue. Viewers appear as anonymous guests. The station keeps the latest 50 chat messages in its SQLite database.

The QR code uses the current site's address. Set `AUDIENCE_ORIGIN` to override it with the public HTTPS origin when the station is behind a proxy or OBS loads it locally. Use `/studio?invite=1` in OBS to show the QR on air. For a same-Wi-Fi test, build the app, run `HOST=0.0.0.0 npm start`, and open the channel at the computer's LAN address before displaying the QR. Phones must be able to reach the address in the invite. Enable `WIKI_LIVE=true` to research suggestions outside the bundled cases.

For a public demo, point a [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) at the loopback production server. Configure `AUDIENCE_ORIGIN` with the resulting HTTPS origin and set a `PRODUCER_SECRET` before exposing the server. Set `TRUST_LOOPBACK_PROXY=true` when Cloudflare Tunnel connects over loopback so Express uses the forwarded HTTPS scheme and client IP. The `trycloudflare.com` audience page refreshes about every 1.5 seconds because Quick Tunnels do not support server-sent events. The link depends on both the local server and tunnel staying online. A named tunnel gives a stable hostname with a domain on Cloudflare.

### Cloudflare Workers

The Worker serves the built site, and one SQLite-backed Durable Object stores the broadcast checkpoint, queue, chat and votes. Alarms advance playback and refill the research buffer. WebSockets push updates to viewers. The Cloudflare deployment uses bundled sample audio and browser speech for new cases.

Run `npm run cloudflare:dev` to test on the local Workers runtime. Run `npm run cloudflare:deploy` from an authenticated Workers Free account to deploy to its `workers.dev` address. Without account credentials, append `-- --temporary` for a claimable deployment. [Cloudflare's claim flow](https://developers.cloudflare.com/workers/platform/claim-deployments/) gives you an hour to claim the deployment. Configure `PRODUCER_SECRET` as a Worker secret to enable the producer desk. The Cloudflare station starts with its own database. Use the deployed `/studio?invite=1` URL in OBS to display its public QR code.

## Configuration

Copy `.env.example` to `.env` and restart after changing it. Keep the default loopback binding. The producer page is available locally. Mutations require the configured bearer secret or, without a secret, a same-origin loopback request. Remote access to the page requires HTTP Basic user `producer` and the secret, then the same secret in the controls. Use private transport and TLS for any remote access. Keep Vite local.

- **Wikipedia**. Set `WIKI_LIVE=true` and supply a contactable `WIKIMEDIA_USER_AGENT`. This enables keyless MediaWiki lookups, revision checks and English Wikipedia edit suggestions. The stream falls back to periodic API queries. Only titles and times are retained from edits. Search has a request budget and deadline, prefers common outgoing links, then explores up to four directed edges with reverse lookups. An exhausted search cannot establish that a path is impossible. Body detection uses paragraph links and falls back to page-level evidence. Credit [Wikipedia contributors](https://en.wikipedia.org/wiki/Wikipedia:Copyrights) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Paid generation**. Disabled by default. For OpenAI voice and Simli avatar sessions, set a strong `PRODUCER_SECRET`, a positive `PAID_REQUEST_LIMIT`, and just the desired provider toggles. From /studio choose **Authorize studio** before enabling sound. Enter the producer secret locally. One studio renews a 16-second lease. Closing it stops new paid requests after expiry. In-flight requests may finish. `PAID_REQUEST_LIMIT` counts attempts per process for speech lines, avatar tokens, and the legacy single-pass writer; it resets on restart and is not a currency budget. Set account-side limits too.
- **Offline writing and editorial engine**. By default, no external model or network API is called for writing. Authored pilot samples run offline with local audio and art, and newly researched Wikipedia cases use the local offline script/editorial desk to produce verified evidence cues, fictional theory/skeptic dialogue, and optional `editorial` metadata (`score`, `format`, `pitches`, `reason`). Whenever an external creative pass is disabled, skipped, capped, timed out, or rejected by validation, the station falls back to the offline episode untouched and never attributes offline output to models.
- **Gateway mode (optional)**. To run a 3-agent writers' room through `CREATIVE_TRANSPORT=gateway` on researched episodes before voice synthesis (`wrapPrepare(prepare)` in `server/index.ts`), explicitly opt in with `CREATIVE_AGENTS_ENABLED=true`, supply your own operator-provided OpenAI-compatible `/chat/completions` gateway (`CREATIVE_GATEWAY_URL`) and API key (`CREATIVE_API_KEY`), and set an independent positive per-process cap (`CREATIVE_REQUEST_LIMIT`). A T3 subscription or local coding harness does **not** supply an API key or gateway; the runtime never reads `OPENAI_API_KEY` or `PAID_REQUEST_LIMIT` as a fallback. Configurable Antigravity model IDs default to `CREATIVE_SHOWRUNNER_MODEL=gemini-4-neon` (writes competing creative dialogue drafts), `CREATIVE_SKEPTIC_MODEL=gemini-helium` (challenges and improves the competing drafts), and `CREATIVE_EDITOR_MODEL=gemini-4-carbon` (selects and reviews the final dialogue). Only editable creative dialogue cues can change; all non-dialogue cues, verified Wikipedia `evidence`, cue timing (`startMs`/`durationMs`), and explicit fiction framing (`Our fictional theory? ...`) are preserved and strictly re-validated before air. When `editorial` metadata is present and a multi-agent pass succeeds, `editorial.reason` honestly attributes the exact model IDs and selection review; `score`, `format`, and `pitches` remain unchanged. Keep legacy `WRITER_ENABLED=false` when using the multi-agent runtime (legacy single-pass OpenAI `WRITER_ENABLED` / `WRITER_MODEL` is skipped on episodes with `editorial` and kept disabled by default).
- **Gateway runtime limitations**. Each full multi-agent pass uses 3 gateway requests (Showrunner, Skeptic, Editor) with zero automatic retries and skips without calling the gateway when fewer than 3 requests remain under `CREATIVE_REQUEST_LIMIT`. The cap is per-process, resets on restart, and is not a currency budget—set billing limits on your gateway account too. Total creative runtime latency is bounded by `CREATIVE_TIMEOUT_MS` (default `25000` ms, clamped to `1000–45000` ms) to stay safely inside the station's 125-second preparation deadline and leave headroom for optional voice synthesis. Gateways must return valid JSON in OpenAI-compatible `choices[0].message.content`; malformed JSON, HTTP errors, duplicate pitches, unknown cue/evidence IDs, or safety-filter violations fall back offline. Title and dialogue safety filters are heuristic—use human oversight for any public show.
- **Speech**. Enable `VOICE_ENABLED` with the OpenAI key for new research. [Realtime](https://developers.openai.com/api/docs/guides/realtime-conversations) defaults to `gpt-realtime-2.1-mini`, cedar and coral. The server buffers 24 kHz PCM over WebSocket, checks the returned transcript against the approved line, then schedules WAV duration plus a pause. Missing or rejected audio uses browser speech where available. A late browser voice joins at the next cue. Captions continue independently. Generated files in audio/ can be cleared while stopped, which removes voice playback from cached cases.
- **Avatar**. Set `AVATAR_ENABLED=true`, `SIMLI_API_KEY`, `SIMLI_FACE_ID` for an original or licensed face and `SIMLI_SECONDS` (30–600). The server mints a short-lived token for [Simli](https://docs.simli.com/api-reference/javascript). The studio sends decoded 16 kHz mono PCM for hosted lines, including samples. Returned audio is muted to prevent echo. Network latency can affect alignment. Browser speech alone has no PCM and keeps the illustration. Reload and reauthorize after session expiry. The client uses Simli 3.2.0, the server OpenAI 7.80.0 and ws 8.23.4. No paid sessions were used in development.

### Playback and persistence

One Node process owns the rotation, preparation worker and SQLite checkpoint. Schema creation is automatic. The default store is data/station.sqlite. The station retains 20 recent distinct cases and bounded lookup caches. Server-sent events deliver a fresh snapshot on connection, change and periodic sync. Cue positions use server elapsed time. Sample speech was rendered locally with Piper [Alan](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/alan/medium) and [Lessac](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium). The five cases include 35 MP3 clips, measured timings, original SVG art and locally bundled fonts. Caption breaks within a clip use estimated reading position.

### Checks

```sh
npm run typecheck
npm run build
npm test
npm run test:e2e
WIKI_SMOKE=true npx tsx --test server/wiki.test.ts
```

Playwright uses /usr/bin/chromium if available. Otherwise install once with `npx playwright install chromium`. Browser tests use a separate in-memory server on port 5194. The visual test fixes the clock with a simulated event stream and saves nine images in screenshots/. The two-viewer test uses real SSE and SQLite. Provider and multi-agent creative tests (`server/providers.test.ts`, `server/creative.test.ts`) use mocked responses only, audio validation inputs, and an avatar disconnect stub. The accelerated station test covers 30 minutes of transitions. Only the last command requires live Wikipedia. No paid endpoint, live creative gateway, or OBS stream is exercised.

[Desktop opening](screenshots/1440-studio.png) · [Mobile reveal](screenshots/390-reveal.png) · [Capture verdict](screenshots/1920-verdict.png)
