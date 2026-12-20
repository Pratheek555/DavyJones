import { randomUUID, timingSafeEqual } from "node:crypto";
import { creativeStats } from "./creative.js";
import { adminAllowed, adminChallenge, adminLogin } from "./admin.js";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { CHAT_MESSAGE_LIMIT, type ChatMessage } from "../shared/types.js";
import { Station, StationError } from "./station.js";
import { chatSchema, producerSchema, stationSession, submitSchema, voteSchema } from "./station-input.js";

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
  audienceOrigin?: string,
  adminSecret?: string,
) {
  const sessions = new Map<string, number>();
  const lifetime = 8 * 60 * 60 * 1000;
  function signIn(res: Response, failed = false) {
    res.status(401).set({
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    }).send(adminLogin(Boolean(adminSecret?.trim()), failed));
  }
  app.post("/admin/login", express.urlencoded({extended:false, limit:"4kb"}), (req, res) => {
    const { username, password } = req.body ?? {};
    if (username !== "admin" || typeof password !== "string" ||
        !adminAllowed("Basic " + Buffer.from("admin:" + password).toString("base64"), adminSecret))
      return signIn(res,true);
    for (const [id, expires] of sessions) if (expires <= Date.now()) sessions.delete(id);
    const token = randomUUID();
    sessions.set(token, Date.now() + lifetime);
    res.cookie("dj_admin", token, { httpOnly:true, sameSite:"strict", secure:req.secure, maxAge:lifetime });
    res.set("Cache-Control","private, no-store").redirect(303,"/admin");
  });
  app.get(["/admin", "/api/admin/agents"], (req, res, next) => {
    const token = req.get("cookie")?.match(/(?:^|;\s*)dj_admin=([^;]+)/)?.[1];
    if ((!token || (sessions.get(token) ?? 0) <= Date.now()) && !adminAllowed(req.get("authorization"), adminSecret)) {
      if (/^\/admin\/?$/i.test(req.path) && req.accepts("html")) return signIn(res);
      res.set(adminChallenge).sendStatus(401);
      return;
    }
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/api/admin/agents", (_req, res) => {
    res.json({ ...station.agentDesk(), creative: creativeStats() });
  });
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
    const cookie = stationSession(req.get("cookie"));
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

  const viewers = new Map<Response, string>();
  const snapshot = (id: string) => ({
    ...station.snapshot(id),
    audienceOrigin,
    viewerCount: new Set(viewers.values()).size,
  });

  api.get("/station", (req, res) => {
    res.json({
      ...snapshot(session(req, res)),
      chat: req.query.chat === "1" ? station.chatHistory() : undefined,
    });
  });
  api.get("/health", (_req, res) => res.json(station.health()));
  api.get("/history", (_req, res) =>
    res.json({ history: station.snapshot().history }),
  );
  api.get("/case-files", (req, res) =>
    res.json(station.caseFiles(req.query.before)),
  );
  api.get("/case-files/:id", (req, res) => {
    const episode = station.publicCase(req.params.id);
    if (!episode) throw new StationError(404, "Case not found.");
    res.json({ episode });
  });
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
    const includeChat = req.query.chat === "1";
    let waiting = false;
    let stationPending = false;
    let chatPending = includeChat;
    const flush = () => {
      if (res.destroyed || waiting) return;
      let events = "";
      if (stationPending) {
        const current = snapshot(id);
        events += `id: ${current.sequence}\ndata: ${JSON.stringify(current)}\n\n`;
        stationPending = false;
      }
      if (chatPending) {
        events += `event: chat-history\ndata: ${JSON.stringify(station.chatHistory())}\n\n`;
        chatPending = false;
      }
      if (events) waiting = !res.write(events);
    };
    const send = () => {
      stationPending = true;
      flush();
    };
    const sendChat = (message: ChatMessage) => {
      if (res.destroyed) return;
      if (waiting) {
        chatPending = true;
        return;
      }
      waiting = !res.write(`event: chat-message\ndata: ${JSON.stringify(message)}\n\n`);
    };
    res.on("drain", () => {
      waiting = false;
      flush();
    });
    const unsubscribe = station.subscribe(send);
    if (req.query.channel === "1") viewers.set(res, id);
    const unsubscribeChat = includeChat ? station.subscribeChat(sendChat) : undefined;
    const timer = setInterval(send, 5000);
    apiEventCount++;
    res.once("close", () => {
      apiEventCount--;
      viewers.delete(res);
      clearInterval(timer);
      unsubscribe();
      unsubscribeChat?.();
    });
    send();
  });
  let apiEventCount = 0;

  api.post("/chat", (req, res) => {
    const body = chatSchema.safeParse(req.body);
    if (!body.success)
      throw new StationError(400, `Enter a message of 1–${CHAT_MESSAGE_LIMIT} characters.`);
    res.status(201).json(station.addChatMessage(session(req, res), body.data.text));
  });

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
      req.ip ?? "unknown",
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
    if (!body.success)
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
