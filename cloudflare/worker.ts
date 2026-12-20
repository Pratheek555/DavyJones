import { randomUUID, timingSafeEqual } from "node:crypto";
import { adminAllowed, adminChallenge } from "../server/admin.js";
import { Station, StationError } from "../server/station.js";
import {
  chatSchema,
  producerSchema,
  stationSession,
  submitSchema,
  voteSchema,
} from "../server/station-input.js";
import { CHAT_MESSAGE_LIMIT } from "../shared/types.js";
import { durableDatabase } from "./database.js";

interface Env {
  ASSETS: Fetcher;
  STATION: DurableObjectNamespace;
  PRODUCER_SECRET?: string;
  ADMIN_SECRET?: string;
  WIKI_LIVE?: string;
  WIKIMEDIA_USER_AGENT?: string;
}

type AudienceSocket = { session: string; chat: boolean };

const providerHealth = {
  calls: 0,
  limit: 0,
  studio: false,
  writer: false,
  voice: false,
  avatar: false,
};
const bodyLimit = 4096;
const socketLimit = 100;

function matchesCredential(actual: string | null, expected: string) {
  const supplied = Buffer.from(actual ?? "");
  const valid = Buffer.from(expected);
  return supplied.length === valid.length && timingSafeEqual(supplied, valid);
}

function json(data: unknown, status = 200, session?: string, secure = true) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (session) {
    headers.set(
      "Set-Cookie",
      `davyjones_session=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure ? "; Secure" : ""}`,
    );
  }
  return Response.json(data, { status, headers });
}

async function readJson(request: Request): Promise<unknown> {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("Content-Type") ?? "",
    ) ||
    !request.body
  )
    throw new StationError(400, "Invalid JSON request.");
  if (Number(request.headers.get("Content-Length")) > bodyLimit)
    throw new StationError(413, "Request body is too large.");
  const reader = request.body.getReader();
  const buffer = new Uint8Array(bodyLimit);
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.length > bodyLimit)
        throw new StationError(413, "Request body is too large.");
      buffer.set(value, length);
      length += value.length;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
  } catch (error) {
    if (error instanceof StationError) throw error;
    throw new StationError(400, "Invalid JSON request.");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export class BroadcastStation {
  private station: Station;
  private wakeAt: number | null = null;

  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {
    this.station = new Station({
      path: ":memory:",
      database: durableDatabase(ctx.storage),
      backgroundTask: (task) => ctx.waitUntil(task),
      live: env.WIKI_LIVE === "true",
      wikiUserAgent: env.WIKIMEDIA_USER_AGENT,
      concurrency: 1,
    });
    this.station.subscribe(() => this.broadcastStation());
    this.station.subscribeChat((message) => {
      const frame = JSON.stringify({ type: "chat-message", data: message });
      for (const socket of ctx.getWebSockets("chat")) this.send(socket, frame);
    });
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    void ctx.blockConcurrencyWhile(async () => {
      this.wakeAt = await ctx.storage.getAlarm();
    });
  }

  private send(socket: WebSocket, frame: string) {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(frame);
    } catch {
      socket.close(1011, "Connection interrupted");
    }
  }

  private broadcastStation() {
    for (const socket of this.ctx.getWebSockets()) {
      const { session } = socket.deserializeAttachment() as AudienceSocket;
      this.send(
        socket,
        JSON.stringify({
          type: "station",
          data: this.station.snapshot(session),
        }),
      );
    }
  }

  private async schedule() {
    const now = Date.now();
    const boundary = this.station.nextBoundaryAt() ?? Infinity;
    // Periodic wake-ups also refill the research buffer and refresh recent edits.
    const next = Math.max(now + 1000, Math.min(boundary, now + 60_000));
    if (this.wakeAt !== null && this.wakeAt <= next) return;
    this.wakeAt = next;
    try {
      await this.ctx.storage.setAlarm(next);
    } catch (error) {
      if (this.wakeAt === next) this.wakeAt = null;
      throw error;
    }
  }

  async alarm() {
    this.wakeAt = null;
    this.station.tick();
    await this.schedule();
    const now = Date.now();
    const lastPoll =
      (await this.ctx.storage.get<number>("last-edit-poll")) ?? 0;
    if (this.env.WIKI_LIVE === "true" && now - lastPoll >= 60_000) {
      await this.ctx.storage.put("last-edit-poll", now);
      await this.station.refreshEditFeed();
    }
  }

  async fetch(request: Request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/$/, "");
      const existing = stationSession(request.headers.get("Cookie"));
      const session = existing ?? randomUUID();
      const chat = url.searchParams.get("chat") === "1";
      const reply = (data: unknown, status = 200) =>
        json(
          data,
          status,
          existing ? undefined : session,
          url.protocol === "https:",
        );
      this.station.tick(false);
      await this.schedule();

      if (request.method === "GET") {
        switch (path) {
          case "/api/admin/agents":
            return json(this.station.agentDesk());
          case "/api/station":
            return reply({
              ...this.station.snapshot(session),
              ...(chat && { chat: this.station.chatHistory() }),
            });
          case "/api/health":
            return json(this.station.health());
          case "/api/providers":
            return json(providerHealth);
          case "/api/history":
            return json({ history: this.station.snapshot().history });
          case "/api/case-files": {
            const before = url.searchParams.getAll("before");
            return json(
              this.station.caseFiles(before.length > 1 ? before : before[0]),
            );
          }
          case "/api/live": {
            if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
              throw new StationError(426, "WebSocket upgrade required.");
            if (request.headers.get("Origin") !== url.origin || !existing)
              throw new StationError(
                403,
                "Open the station to start an audience session.",
              );
            if (this.ctx.getWebSockets().length >= socketLimit)
              throw new StationError(503, "Too many station connections.");
            const pair = new WebSocketPair();
            this.ctx.acceptWebSocket(pair[1], chat ? ["chat"] : []);
            pair[1].serializeAttachment({
              session,
              chat,
            } satisfies AudienceSocket);
            this.send(
              pair[1],
              JSON.stringify({
                type: "station",
                data: this.station.snapshot(session),
              }),
            );
            if (chat)
              this.send(
                pair[1],
                JSON.stringify({
                  type: "chat-history",
                  data: this.station.chatHistory(),
                }),
              );
            return new Response(null, { status: 101, webSocket: pair[0] });
          }
        }
        const filePath = path.match(/^\/api\/case-files\/([\w-]+)$/);
        if (filePath) {
          const episode = this.station.publicCase(filePath[1]!);
          if (!episode) throw new StationError(404, "Case not found.");
          return json({ episode });
        }
        const sourcePath = path.match(/^\/api\/cases\/([^/]+)\/sources$/);
        if (sourcePath) {
          const episode = this.station.case(decodeURIComponent(sourcePath[1]!));
          if (!episode) throw new StationError(404, "Case not found.");
          return json({
            id: episode.id,
            evidence: episode.evidence,
            verification: this.station.sourceStatus(episode.id),
            attribution: "Wikipedia contributors",
            licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
          });
        }
      }

      if (request.method === "POST") {
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin)
          throw new StationError(403, "Invalid request origin.");
        switch (path) {
          case "/api/chat": {
            const body = chatSchema.safeParse(await readJson(request));
            if (!body.success)
              throw new StationError(
                400,
                `Enter a message of 1–${CHAT_MESSAGE_LIMIT} characters.`,
              );
            return reply(
              this.station.addChatMessage(session, body.data.text),
              201,
            );
          }
          case "/api/submit": {
            const body = submitSchema.safeParse(await readJson(request));
            if (!body.success)
              throw new StationError(
                400,
                "Provide exactly two Wikipedia article titles.",
              );
            const item = this.station.submit(
              body.data.topics,
              request.headers.get("CF-Connecting-IP") ?? session,
              session,
            );
            return reply({ ...item, item }, 202);
          }
          case "/api/vote": {
            const body = voteSchema.safeParse(await readJson(request));
            if (!body.success)
              throw new StationError(400, "Provide a valid queue item ID.");
            const item = this.station.vote(body.data.id, session);
            return reply({ ...item, item });
          }
          case "/api/producer": {
            if (
              !this.env.PRODUCER_SECRET ||
              !matchesCredential(
                request.headers.get("Authorization"),
                `Bearer ${this.env.PRODUCER_SECRET}`,
              )
            )
              throw new StationError(401, "Producer authorization required.");
            const body = producerSchema.safeParse(await readJson(request));
            if (!body.success)
              throw new StationError(
                400,
                "Provide a valid producer action and item ID for rejection.",
              );
            this.station.producer(body.data.action, body.data.id);
            await this.schedule();
            return reply(this.station.snapshot(session));
          }
          case "/api/studio":
            throw new StationError(
              403,
              "Paid studio providers are disabled on this deployment.",
            );
        }
      }
      return json({ error: "API route not found." }, 404);
    } catch (error) {
      if (error instanceof StationError)
        return json({ error: error.message }, error.status);
      if (error instanceof URIError)
        return json({ error: "Invalid request URL." }, 400);
      console.error("Station request failed", error);
      return json({ error: "Station request failed." }, 500);
    }
  }

  webSocketMessage(socket: WebSocket) {
    // Clients write through the validated HTTP endpoints.
    socket.close(1008, "Unsupported message");
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "");
    if (
      (path === "/admin" || path === "/api/admin/agents") &&
      !adminAllowed(request.headers.get("Authorization"), env.ADMIN_SECRET)
    )
      return new Response("Admin authorization required.", {
        status: 401,
        headers: adminChallenge,
      });
    if (path.startsWith("/api/"))
      return env.STATION.getByName("broadcast").fetch(request);
    if (path === "/producer") {
      const secret = env.PRODUCER_SECRET;
      if (
        !secret ||
        !matchesCredential(
          request.headers.get("Authorization"),
          "Basic " + btoa("producer:" + secret),
        )
      )
        return new Response("Producer authorization required.", {
          status: 401,
          headers: {
            "WWW-Authenticate": 'Basic realm="Davy Jones producer"',
            "Cache-Control": "no-store",
          },
        });
    }
    const asset = await env.ASSETS.fetch(request);
    if (asset.headers.get("Content-Type")?.includes("text/html")) {
      const response = new HTMLRewriter()
        .on("html", {
          element: (element) => {
            element.setAttribute("data-station-transport", "websocket");
          },
        })
        .transform(asset);
      if (path === "/producer" || path === "/admin")
        response.headers.set("Cache-Control", "no-store");
      return response;
    }
    return asset;
  },
} satisfies ExportedHandler<Env>;
