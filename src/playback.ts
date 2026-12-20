import { useEffect, useRef, useState } from "react";
import type {
  ChatMessage,
  Cue,
  Episode,
  StationSnapshot,
} from "../shared/types";
import type { SimliClient } from "simli-client";
export type Snapshot = StationSnapshot & {
  chat?: ChatMessage[];
  viewerCount?: number;
  heldMs?: number;
  next: Episode[];
  history: Episode[];
  queue: {
    id: string;
    topics: string[];
    votes: number;
    state: string;
    error?: string;
    voted: boolean;
  }[];
  health: { feed: string; wikipedia: string };
  lastError?: string;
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
export function useStation() {
  const [snap, set] = useState<Snapshot>(),
    [offline, disconnect] = useState(false);
  const offset = useRef(0);
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const receive = (s: Snapshot) => {
      offset.current = s.serverNowMs - Date.now();
      tick(s.serverNowMs);
      set(s);
      disconnect(false);
    };
    const stream = new EventSource(
      location.pathname === "/" ? "/api/events?channel=1" : "/api/events",
    );
    stream.onmessage = (m) => receive(JSON.parse(m.data));
    stream.onerror = () => disconnect(true);
    const sync = () =>
      fetch("/api/station")
        .then((r) => r.json())
        .then(receive)
        .catch(() => disconnect(true));
    document.addEventListener("visibilitychange", sync);
    const t = setInterval(() => tick(Date.now() + offset.current), 100);
    return () => {
      clearInterval(t);
      stream.close();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return { snap, now, offline };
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
