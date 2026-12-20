import { isScoutTopic, scoutDomain } from "./newsroom.js";
import { titleKey, Wiki } from "./wiki.js";

type Change = { title: string; timestamp: number };
type RawChange = {
  title?: string;
  timestamp?: number | string;
  wiki?: string;
  namespace?: number;
  ns?: number;
  bot?: boolean;
  type?: string;
};

export class EditFeed {
  status: "disabled" | "connecting" | "streaming" | "polling" | "unavailable";
  private changes: Change[] = [];
  private controller = new AbortController();
  constructor(
    private wiki: Wiki,
    private enabled: boolean,
  ) {
    this.status = enabled ? "connecting" : "disabled";
  }

  get recent() {
    const cutoff = Date.now() - 30 * 60_000;
    const seen = new Set<string>();
    const leads: Change[] = [];
    const rest: Change[] = [];
    for (const edit of this.changes) {
      if (edit.timestamp < cutoff) continue;
      const domain = scoutDomain(edit.title);
      if (domain !== "general" && !seen.has(domain)) {
        seen.add(domain);
        leads.push(edit);
      } else rest.push(edit);
    }
    return [...leads, ...rest];
  }

  private ingest(raw: RawChange) {
    if (
      raw.type !== "edit" ||
      raw.bot !== false ||
      (raw.namespace ?? raw.ns) !== 0 ||
      !raw.title ||
      !isScoutTopic(raw.title)
    )
      return;
    const timestamp =
      typeof raw.timestamp === "number"
        ? raw.timestamp * 1000
        : Date.parse(raw.timestamp ?? "");
    if (!Number.isFinite(timestamp) || timestamp > Date.now() + 60_000) return;
    const key = titleKey(raw.title);
    const previous = this.changes.find((edit) => titleKey(edit.title) === key);
    if (previous && previous.timestamp >= timestamp) return;
    this.changes = [
      { title: raw.title, timestamp },
      ...this.changes.filter((edit) => titleKey(edit.title) !== key),
    ]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 50);
  }

  start() {
    if (this.enabled) void this.run();
  }
  close() {
    this.controller.abort();
  }

  async poll() {
    if (!this.enabled || this.controller.signal.aborted) return;
    try {
      const data = await this.wiki.json<{
        query?: { recentchanges: RawChange[] };
      }>(
        {
          action: "query",
          list: "recentchanges",
          rcnamespace: "0",
          rctype: "edit",
          rcshow: "!bot",
          rcprop: "title|timestamp|flags",
          rclimit: "25",
        },
        Date.now() + 8000,
        () => {},
      );
      for (const edit of data.query?.recentchanges.slice().reverse() ?? [])
        this.ingest({ ...edit, bot: edit.bot ?? false });
      this.status = "polling";
    } catch {
      this.status = "unavailable";
    }
  }

  private async run() {
    const signal = this.controller.signal;
    while (!signal.aborted) {
      try {
        await this.stream(signal);
      } catch {
        if (signal.aborted) break;
      }
      for (let retry = 0; retry < 3 && !signal.aborted; retry++) {
        await this.poll();
        await new Promise<void>((resolve) => {
          const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
          };
          const timer = setTimeout(finish, 30_000);
          signal.addEventListener("abort", finish, { once: true });
          if (signal.aborted) finish();
        });
      }
    }
  }

  private async stream(signal: AbortSignal) {
    const idle = new AbortController();
    let timeout = setTimeout(() => idle.abort(), 10_000);
    try {
      const response = await fetch(
        "https://stream.wikimedia.org/v2/stream/recentchange",
        {
          headers: { ...this.wiki.headers, Accept: "text/event-stream" },
          signal: AbortSignal.any([signal, idle.signal]),
        },
      );
      if (!response.ok || !response.body)
        throw new Error("Wikimedia stream unavailable");
      this.status = "streaming";
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(timeout);
        timeout = setTimeout(() => idle.abort(), 45_000);
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 1_000_000)
          throw new Error("Wikimedia stream event too large");
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          let edit: RawChange;
          try {
            edit = JSON.parse(line.slice(5));
          } catch {
            continue;
          }
          if (edit.wiki === "enwiki") this.ingest(edit);
        }
      }
    } finally {
      clearTimeout(timeout);
      idle.abort();
    }
  }
}
