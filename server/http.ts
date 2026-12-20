import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { ChatMessage } from "../shared/types.js";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { z } from "zod";
import { Station, StationError } from "./station.js";

const submitSchema = z.object({
  topics: z.tuple([z.string().max(150), z.string().max(150)]),
});
const voteSchema = z.object({ id: z.string().uuid() });
const producerSchema = z.object({
  action: z.enum(["skip", "hold", "resume", "reject", "standby", "cut"]),
  id: z.string().uuid().optional(),
});

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function producerAllowed(req: Request, secret?: string) {
  if (secret) {
    const actual = Buffer.from(req.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }
  if (!loopback.has(req.socket.remoteAddress ?? "")) return false;
  try {
    const host = new URL(`http://${req.get("host")}`);
    const origin = req.get("origin");
    return (
      loopbackHosts.has(host.hostname) &&
      (!origin || new URL(origin).origin === host.origin) &&
      !["cross-site", "same-site"].includes(req.get("sec-fetch-site") ?? "")
    );
  } catch {
    return false;
  }
}

export function mountStation(
  app: express.Express,
  station: Station,
  secret?: string,
) {
  app.get("/producer", (req, res, next) => {
    if (producerAllowed(req)) return next();
    const expected = Buffer.from(
      "Basic " + Buffer.from("producer:" + secret).toString("base64"),
    );
    const actual = Buffer.from(req.get("authorization") ?? "");
    if (
      secret &&
      expected.length === actual.length &&
      timingSafeEqual(expected, actual)
    )
      return next();
    res
      .set("WWW-Authenticate", 'Basic realm="Davy Jones producer"')
      .sendStatus(401);
  });
  const api = express.Router();
  api.use(express.json({ limit: "4kb" }));
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  function session(req: Request, res: Response) {
    const cookie = req
      .get("cookie")
      ?.match(/(?:^|;\s*)davyjones_session=([a-f\d-]{36})(?:;|$)/i)?.[1];
    if (cookie) return cookie;
    const id = randomUUID();
    res.cookie("davyjones_session", id, {
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure,
      maxAge: 30 * 86400_000,
    });
    return id;
  }

  const chat: ChatMessage[] = [];
  const viewers = new Map<() => void, string>();
  const snapshotFor = (id: string) => ({
    ...station.snapshot(id),
    chat,
    viewerCount: new Set(viewers.values()).size,
  });
  api.get("/station", (req, res) => res.json(snapshotFor(session(req, res))));
  api.post("/chat", (req, res) => {
    const message = z.string().trim().min(1).max(280).safeParse(req.body?.text);
    if (!message.success)
      throw new StationError(400, "Enter 1–280 characters.");
    const author =
      "Viewer " +
      createHash("sha256").update(session(req, res)).digest("hex").slice(0, 6);
    const sentAt = Date.now();
    if (chat.some((m) => m.author === author && sentAt - m.sentAt < 1000))
      throw new StationError(429, "Wait a second before sending again.");
    chat.push({ id: randomUUID(), author, text: message.data, sentAt });
    if (chat.length > 50) chat.shift();
    for (const send of viewers.keys()) send();
    res.status(201).json({ ok: true });
  });
  api.get("/health", (_req, res) => res.json(station.health()));
  api.get("/history", (_req, res) =>
    res.json({ history: station.snapshot().history }),
  );
  api.get("/cases/:id/sources", (req, res) => {
    const episode = station.case(req.params.id);
    if (!episode) throw new StationError(404, "Case not found.");
    res.json({
      id: episode.id,
      evidence: episode.evidence,
      verification: station.sourceStatus(episode.id),
      attribution: "Wikipedia contributors",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    });
  });

  api.get("/events", (req, res) => {
    if (apiEventCount >= 100)
      throw new StationError(503, "Too many station connections.");
    const id = session(req, res);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    let waiting = false;
    const send = () => {
      if (res.destroyed || waiting) return;
      const snapshot = snapshotFor(id);
      waiting = !res.write(
        `id: ${snapshot.sequence}\ndata: ${JSON.stringify(snapshot)}\n\n`,
      );
    };
    res.on("drain", () => {
      waiting = false;
      send();
    });
    const unsubscribe = station.subscribe(send);
    if (req.query.channel === "1") viewers.set(send, id);
    const timer = setInterval(send, 5000);
    apiEventCount++;
    res.once("close", () => {
      apiEventCount--;
      viewers.delete(send);
      clearInterval(timer);
      unsubscribe();
    });
    send();
  });
  let apiEventCount = 0;

  api.post("/submit", (req, res) => {
    const body = submitSchema.safeParse(req.body);
    if (!body.success)
      throw new StationError(
        400,
        "Provide exactly two Wikipedia article titles.",
      );
    const id = session(req, res);
    const item = station.submit(
      body.data.topics,
      req.socket.remoteAddress ?? "unknown",
      id,
    );
    res.status(202).json({ ...item, item });
  });
  api.post("/vote", (req, res) => {
    const body = voteSchema.safeParse(req.body);
    if (!body.success)
      throw new StationError(400, "Provide a valid queue item ID.");
    const item = station.vote(body.data.id, session(req, res));
    res.json({ ...item, item });
  });
  api.post("/producer", (req, res) => {
    if (!producerAllowed(req, secret))
      throw new StationError(401, "Producer authorization required.");
    const body = producerSchema.safeParse(req.body);
    if (!body.success || (body.data.action === "reject" && !body.data.id))
      throw new StationError(
        400,
        "Provide a valid producer action and item ID for rejection.",
      );
    station.producer(body.data.action, body.data.id);
    res.json(station.snapshot(session(req, res)));
  });

  api.use((_req, res) =>
    res.status(404).json({ error: "API route not found." }),
  );
  app.use("/api", api);
  app.use(
    "/api",
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) return next(error);
      if (error instanceof StationError)
        return res.status(error.status).json({ error: error.message });
      if (typeof error === "object" && error !== null && "status" in error) {
        if (error.status === 400)
          return res.status(400).json({ error: "Invalid JSON request." });
        if (error.status === 413)
          return res.status(413).json({ error: "Request body is too large." });
      }
      res.status(500).json({ error: "Station request failed." });
    },
  );
}
