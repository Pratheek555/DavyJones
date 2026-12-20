import { useEffect, useRef, useState } from "react";
import { CHAT_HISTORY_LIMIT, type ChatMessage, type Cue, type Episode, type StationSnapshot } from "../shared/types";
import type { SimliClient } from "simli-client";
export type Editorial = {
  score: number;
  format: string;
  pitches: string[];
  reason: string;
};
export type ViewEpisode = Episode & {
  editorial?: Editorial;
};
export type QueueItem = {
  automatic?: boolean;
  agent?: string;
  airAt?: number;
  id: string;
  topics: string[];
  votes: number;
  state: string;
  error?: string;
  voted: boolean;
  editorial?: Editorial;
};
export type HealthInfo = {
  feed?: string;
  wikipedia?: string;
  recentEdits?: number;
  sampleEvidenceUnavailable?: number;
};
export type ProviderHealth = {
  calls?: number;
  limit?: number;
  studio?: boolean;
  writer?: boolean;
  voice?: boolean;
  avatar?: boolean;
};
export type Snapshot = Omit<StationSnapshot, "episode"> & {
  episode: ViewEpisode;
  heldMs?: number;
  next: ViewEpisode[];
  history: ViewEpisode[];
  queue: QueueItem[];
  health: HealthInfo;
  lastError?: string;
  audienceOrigin?: string;
  viewerCount?: number;
  chat?: ChatMessage[];
};
export const duration = (e: Episode) =>
  e.cues.reduce((t, c) => Math.max(t, c.startMs + c.durationMs), 0);
export async function post(path: string, body: object, key = "") {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: "Bearer " + key } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      data.error ||
        "Access unavailable. Check producer credentials or active studio.",
    );
  return data;
}
export function useStation(includeChat = false) {
  const [snap, set] = useState<Snapshot>(),
    [offline, disconnect] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>();
  const [chatConnected, setChatConnected] = useState(false);
  const offset = useRef(0);
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const receive = (s: Snapshot) => {
      offset.current = s.serverNowMs - Date.now();
      tick(s.serverNowMs);
      set(s);
      disconnect(false);
    };
    const tickTimer = setInterval(() => tick(Date.now() + offset.current), 100);
    if (document.documentElement.dataset.stationTransport === "websocket") {
      const controller = new AbortController();
      let socket: WebSocket | undefined;
      let retryTimer: ReturnType<typeof setTimeout>;
      let retryDelay = 500;
      const retry = () => {
        if (controller.signal.aborted) return;
        disconnect(true);
        setChatConnected(false);
        retryTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 8000);
      };
      const connect = async () => {
        try {
          const response = await fetch(includeChat ? "/api/station?chat=1" : "/api/station", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          });
          if (!response.ok) throw new Error("Station unavailable");
          const snapshot: Snapshot = await response.json();
          if (controller.signal.aborted) return;
          receive(snapshot);
          if (snapshot.chat) setChat(snapshot.chat);

          const url = new URL(includeChat ? "/api/live?chat=1" : "/api/live", location.href);
          url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
          socket = new WebSocket(url);
          socket.onclose = retry;
          socket.onmessage = ({ data }) => {
            if (controller.signal.aborted || data === "pong") return;
            const frame = JSON.parse(data) as
              | { type: "station"; data: Snapshot }
              | { type: "chat-history"; data: ChatMessage[] }
              | { type: "chat-message"; data: ChatMessage };
            retryDelay = 500;
            if (frame.type === "station") receive(frame.data);
            if (frame.type === "chat-history") {
              setChat(frame.data);
              setChatConnected(true);
            }
            if (frame.type === "chat-message")
              setChat((history) => [...(history ?? []), frame.data].slice(-CHAT_HISTORY_LIMIT));
          };
        } catch {
          retry();
        }
      };
      void connect();
      const pingTimer = setInterval(() => {
        if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
      }, 25_000);
      return () => {
        controller.abort();
        clearTimeout(retryTimer);
        clearInterval(tickTimer);
        clearInterval(pingTimer);
        socket?.close();
      };
    }
    if (location.hostname.endsWith(".trycloudflare.com")) {
      // Quick Tunnels don't support server-sent events.
      const controller = new AbortController();
      let nextPoll: ReturnType<typeof setTimeout>;
      const poll = async () => {
        try {
          const response = await fetch(includeChat ? "/api/station?chat=1" : "/api/station", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
          });
          if (!response.ok) throw new Error("Station unavailable");
          const snapshot: Snapshot = await response.json();
          if (controller.signal.aborted) return;
          receive(snapshot);
          if (snapshot.chat) {
            const messages = snapshot.chat;
            setChat((previous) =>
              previous?.length === messages.length && previous?.at(-1)?.id === messages.at(-1)?.id
                ? previous
                : messages,
            );
            setChatConnected(true);
          }
        } catch {
          if (!controller.signal.aborted) {
            disconnect(true);
            setChatConnected(false);
          }
        } finally {
          if (!controller.signal.aborted) nextPoll = setTimeout(poll, 1500);
        }
      };
      void poll();
      return () => {
        controller.abort();
        clearTimeout(nextPoll);
        clearInterval(tickTimer);
      };
    }
    const url = new URL("/api/events", location.href);
    if (includeChat) url.searchParams.set("chat", "1");
    if (location.pathname === "/") url.searchParams.set("channel", "1");
    const stream = new EventSource(url);
    stream.onmessage = (m) => receive(JSON.parse(m.data));
    if (includeChat) {
      stream.addEventListener("chat-history", (event: MessageEvent<string>) => {
        setChat(JSON.parse(event.data));
        setChatConnected(true);
      });
      stream.addEventListener("chat-message", (event: MessageEvent<string>) => {
        const message: ChatMessage = JSON.parse(event.data);
        setChat((history) => [...(history ?? []), message].slice(-CHAT_HISTORY_LIMIT));
      });
    }
    stream.onerror = () => {
      disconnect(true);
      setChatConnected(false);
    };
    const sync = () =>
      fetch("/api/station")
        .then((r) => r.json())
        .then(receive)
        .catch(() => disconnect(true));
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(tickTimer);
      stream.close();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [includeChat]);
  return { snap, now, offline, chat, chatConnected };
}
export function useSound(
  c: Cue | undefined,
  elapsed: number,
  enabled: boolean,
  identity: string,
) {
  const [warning, set] = useState("");
  const [audio] = useState(() => new Audio());
  const video = useRef<HTMLVideoElement>(null),
    remote = useRef<HTMLAudioElement>(null);
  const avatar = useRef<SimliClient | null>(null);
  const [visible, show] = useState(false);
  const [secret, authorize] = useState("");
  useEffect(() => {
    if (!secret) return;
    let disposed = false,
      lease = "",
      busy = false;
    const heartbeat = async () => {
      if (busy) return;
      busy = true;
      try {
        const data = await post("studio", { lease }, secret);
        lease = data.lease;
        if (!data.token || disposed) return;
        const { SimliClient, LogLevel } = await import("simli-client");
        if (!video.current || !remote.current || disposed) return;
        const client = new SimliClient(
          data.token,
          video.current,
          remote.current,
          null,
          LogLevel.INFO,
        );
        const stop = () => {
          avatar.current = null;
          show(false);
          video.current?.pause();
        };
        client.on("stop", stop);
        try {
          await Promise.race([
            client.start(),
            new Promise((_, reject) => setTimeout(reject, 12000)),
          ]);
          if (disposed) {
            void client.stop();
            return;
          }
          avatar.current = client;
          show(true);
        } catch {
          stop();
          void client.stop();
        }
      } catch {
        authorize("");
        set("Studio authorization unavailable");
      } finally {
        busy = false;
      }
    };
    void heartbeat();
    const timer = setInterval(heartbeat, 6000);
    return () => {
      disposed = true;
      clearInterval(timer);
      void avatar.current?.stop();
      avatar.current = null;
      show(false);
    };
  }, [secret]);

  useEffect(() => {
    set("");
    if (!enabled || !c || c.speaker === "none") return;
    let disposed = false;
    const speech = () => {
      if (disposed) return;
      if (elapsed > 800 || !window.speechSynthesis) {
        set("Captions only");
        return;
      }
      const u = new SpeechSynthesisUtterance(c.text);
      u.lang = "en-US";
      u.pitch = c.speaker === "host" ? 0.84 : 1.2;
      u.rate = Math.max(1, (c.text.split(" ").length * 410) / c.durationMs);
      u.onerror = () => {
        if (!disposed) set("Captions only");
      };
      speechSynthesis.speak(u);
    };
    if (c.audioUrl) {
      audio.src = c.audioUrl;
      audio.currentTime = elapsed / 1000;
      void audio.play().catch(speech);
      const client = avatar.current;
      if (client && c.speaker === "host") {
        void fetch(c.audioUrl)
          .then((r) => r.arrayBuffer())
          .then(async (bytes) => {
            const ctx = new OfflineAudioContext(1, 16000, 16000);
            const track = await ctx.decodeAudioData(bytes);
            const pcm = Int16Array.from(
              track
                .getChannelData(0)
                .subarray(Math.floor(audio.currentTime * 16000)),
              (n) => Math.max(-1, Math.min(1, n)) * 32767,
            );
            if (!disposed && avatar.current === client)
              client.sendAudioData(new Uint8Array(pcm.buffer));
          })
          .catch(() => show(false));
      }
    } else speech();
    return () => {
      disposed = true;
      audio.pause();
      avatar.current?.ClearBuffer();
      window.speechSynthesis?.cancel();
    };
  }, [identity, enabled, visible]);
  useEffect(() => {
    if (
      enabled &&
      c?.audioUrl &&
      !audio.paused &&
      Math.abs(audio.currentTime - elapsed / 1000) > 0.45
    )
      audio.currentTime = elapsed / 1000;
  }, [Math.floor(elapsed / 1000)]);
  return { warning, video, remote, visible, authorize, secret };
}
