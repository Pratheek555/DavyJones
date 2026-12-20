# Davy Jones

A continuous illustrated investigation desk. Each case follows Wikipedia hyperlinks, then pitches a fictional theory. A shared hyperlink provides no evidence for the joke.

## Start locally

Use Node 26 (tested with 26.13.1) and npm. From the project root run

```sh
npm install
npm run dev
```

Open [the channel](http://127.0.0.1:5173/), [clean studio](http://127.0.0.1:5173/studio) or [producer desk](http://127.0.0.1:5173/producer). No accounts, keys or network access are needed after installation. The station starts when the server starts. For a fresh, disposable rotation run `DATABASE_PATH=:memory: npm run dev`. For compiled client assets use `npm run build && npm start`.

### Demo

1. Open the channel and click **Enable sound**. On a fresh station, Formula One and Coffee meet at Brazil. A second tab joins the current cue with its own mute setting.
2. Submit Penguin and Volcano. Vote in the audience queue. Try the reverse order to see the same request. A pair outside the five samples explains how to proceed offline.
3. Wait for the next boundary or use **skip** on the producer desk. The cards turn over at the spoken bridge. Open **Sources** or a numbered marker to inspect the recorded revisions. The opening sample links are historical observations supplied in the brief. Live mode rechecks each and reports its status in the drawer.
4. Replay a recent case locally and choose **Return to live**. Use **hold**, **resume**, **reject** or **standby** from the producer desk. Resume leaves the emergency ident.

### OBS

Set a browser source to the studio URL at 1920×1080 or 1280×720. Use Interact to enable sound. The activation controls disappear. Enable browser source audio in the mixer. Alternatively capture a dedicated 16:9 window and desktop audio. Use one audio path to prevent echo. Keep the source active. OBS receives the authorized studio avatar when available. Public viewers use the illustration. This project never starts an external broadcast.

## Configuration

Copy `.env.example` to `.env` and restart after changing it. Keep the default loopback binding. The producer page is available locally. Mutations require the configured bearer secret or, without a secret, a same-origin loopback request. Remote access to the page requires HTTP Basic user `producer` and the secret, then the same secret in the controls. Use private transport and TLS for any remote access. Keep Vite local.

- **Wikipedia**. Set `WIKI_LIVE=true` and supply a contactable `WIKIMEDIA_USER_AGENT`. This enables keyless MediaWiki lookups, revision checks and English Wikipedia edit suggestions. The stream falls back to periodic API queries. Only titles and times are retained from edits. Search has a request budget and deadline, prefers common outgoing links, then explores up to four directed edges with reverse lookups. An exhausted search cannot establish that a path is impossible. Body detection uses paragraph links and falls back to page-level evidence. Credit [Wikipedia contributors](https://en.wikipedia.org/wiki/Wikipedia:Copyrights) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Paid generation**. Disabled by default. Set a strong `PRODUCER_SECRET`, a positive `PAID_REQUEST_LIMIT`, and just the desired provider toggles. From /studio choose **Authorize studio** before enabling sound. Enter the producer secret locally. One studio renews a 16-second lease. Closing it stops new paid requests after expiry. In-flight requests may finish. The cap counts attempts per process, including retries, one per speech line and one per avatar token. It resets on restart and is not a currency budget. Set account-side limits too.
- **Writing**. For newly researched cases, enable `WRITER_ENABLED` and supply `OPENAI_API_KEY`. The [Responses structured output](https://developers.openai.com/api/docs/guides/structured-outputs) default is `gpt-4.1-mini`. Only the joke and rebuttal can change. Unknown evidence IDs and malformed output trigger one retry, then a template. Title and text filters are heuristic. Use human oversight for any public show.
- **Speech**. Enable `VOICE_ENABLED` with the OpenAI key for new research. [Realtime](https://developers.openai.com/api/docs/guides/realtime-conversations) defaults to `gpt-realtime`, cedar and coral. The server buffers 24 kHz PCM over WebSocket, checks the returned transcript against the approved line, then schedules WAV duration plus a pause. Missing or rejected audio uses browser speech where available. A late browser voice joins at the next cue. Captions continue independently. Generated files in audio/ can be cleared while stopped, which removes voice playback from cached cases.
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

Playwright uses /usr/bin/chromium if available. Otherwise install once with `npx playwright install chromium`. Browser tests use a separate in-memory server on port 5194. The visual test fixes the clock with a simulated event stream and saves nine images in screenshots/. The two-viewer test uses real SSE and SQLite. Provider tests use mocked responses, audio validation inputs and an avatar disconnect stub. The accelerated station test covers 30 minutes of transitions. Only the last command requires live Wikipedia. No paid endpoint or OBS stream is exercised.

[Desktop opening](screenshots/1440-studio.png) · [Mobile reveal](screenshots/390-reveal.png) · [Capture verdict](screenshots/1920-verdict.png)
