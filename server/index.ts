import express from "express";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { wrapPrepare } from "./creative.js";
import { mountStation } from "./http.js";
import { demoSpeech, installProviders, prepare } from "./providers.js";
import { narrate } from "./narrate.js";
import { Station } from "./station.js";

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_LOOPBACK_PROXY === "true")
  app.set("trust proxy", "loopback");
const server = createServer(app);
const port = Number(process.env.PORT ?? 5173);
const host = process.env.HOST ?? "127.0.0.1";
const audienceOrigin = process.env.AUDIENCE_ORIGIN
  ? new URL(process.env.AUDIENCE_ORIGIN)
  : undefined;
if (audienceOrigin && !["http:", "https:"].includes(audienceOrigin.protocol))
  throw new Error("AUDIENCE_ORIGIN must be an HTTP or HTTPS URL.");
const demo = process.env.DEMO_MODE === "true";
const voice = demoSpeech();
const write = wrapPrepare(prepare);
const station = new Station({
  path: process.env.DATABASE_PATH ?? "data/station.sqlite",
  demo,
  live: process.env.WIKI_LIVE === "true",
  prepare: async (episode, report, recent, signal, houseScript) => {
    const draft = houseScript
      ? episode
      : await write(episode, report, recent, signal);
    if (!demo) return draft;
    const voiced = houseScript ? undefined : await voice(draft, signal);
    signal.throwIfAborted();
    const result = voiced ?? (await narrate(draft, signal));
    if (!houseScript) {
      const source = voiced
        ? "OpenAI speech verified against the script"
        : result.cues.some((cue) => cue.audioUrl)
          ? "Using recorded fallback audio"
          : "Using browser speech";
      report("Writer", "Verifier", source + ". Check cue timings before air.");
    }
    return result;
  },
});
app.use("/api/studio", express.json({ limit: "4kb" }));
installProviders(app);
mountStation(
  app,
  station,
  process.env.PRODUCER_SECRET,
  audienceOrigin?.origin,
  process.env.ADMIN_SECRET,
);

if (process.env.NODE_ENV === "production") {
  const dist = resolve("dist");
  app.use(express.static(dist));
  app.get(["/", "/studio", "/producer", "/admin", "/join"], (_req, res) =>
    res.sendFile("index.html", { root: dist }),
  );
} else {
  const { createServer: createVite } = await import("vite");
  const vite = await createVite({
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
server.listen(port, host, () => {
  station.start();
  console.log(`Davy Jones listening on http://${host}:${port}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
    void station.close().finally(() => process.exit(0));
  });
}
