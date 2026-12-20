import express from "express";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { wrapPrepare } from "./creative.js";
import { mountStation } from "./http.js";
import { installProviders, prepare } from "./providers.js";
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
const station = new Station({
  path: process.env.DATABASE_PATH ?? "data/station.sqlite",
  live: process.env.WIKI_LIVE === "true",
  prepare: wrapPrepare(prepare),
});
app.use("/api/studio", express.json({ limit: "4kb" }));
installProviders(app);
mountStation(app, station, process.env.PRODUCER_SECRET, audienceOrigin?.origin);

if (process.env.NODE_ENV === "production") {
  const dist = resolve("dist");
  app.use(express.static(dist));
  app.get(["/", "/studio", "/producer", "/join"], (_req, res) =>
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
