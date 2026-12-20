import { caseStatus, pinnedRequest } from "./Audience";
import { useEffect, useRef, useState } from "react";
import {
  CHAT_MESSAGE_LIMIT,
  type ChatMessage,
  type Episode,
} from "../shared/types";
import {
  LayoutGrid,
  List,
  Play,
  MessagesSquare,
  Send,
  Pin,
  Users,
  MessageCircle,
  X,
} from "lucide-react";
import { duration, post, type Snapshot } from "./playback";
import { caseFileHref } from "../shared/case-reports";

export function Chat({
  station,
  viewers,
  episode,
  messages = [],
  offline,
}: {
  station: Snapshot;
  viewers?: number;
  episode: Episode;
  messages?: ChatMessage[];
  offline: boolean;
}) {
  const pinned = pinnedRequest(station);
  const requests = new Map(station.queue?.map((q) => [q.id, q]));
  const log = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages.at(-1)?.id]);
  return (
    <section className="chat" id="chat">
      <div className="chat-title">
        <h2>
          <MessagesSquare size={18} />
          Live chat
        </h2>
        {!offline && viewers !== undefined && (
          <span title="Connected viewers">
            <Users size={15} />
            {viewers}
          </span>
        )}
      </div>
      {(pinned || episode.id !== "ident") && (
        <div className="pinned">
          <Pin size={15} />
          <div>
            <b>{pinned ? pinned.topics.join(" × ") : "On the desk"}</b>
            <span>
              {pinned ? caseStatus(pinned, station) : episode.cues[0]?.text}
            </span>
          </div>
        </div>
      )}
      <div
        ref={log}
        role="log"
        aria-label="Chat messages"
        onScroll={(event) => {
          const el = event.currentTarget;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 40;
        }}
      >
        {!messages.length && (
          <div className="empty-chat">
            <MessageCircle size={30} strokeWidth={1.5} />
            <strong>What’s your theory?</strong>
            <span>Be the first to chat.</span>
          </div>
        )}
        {messages.map((m) => (
          <div
            className={m.caseId ? "message chat-highlight" : "message"}
            key={m.id}
          >
            {m.caseId && <strong>★ Audience pick</strong>}
            <b>{m.author}</b>{" "}
            <time>
              {new Date(m.sentAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
            <div className={m.text.startsWith(">") ? "quote" : ""}>
              {m.text}
            </div>
            {m.caseId && requests.has(m.caseId) && (
              <small>{caseStatus(requests.get(m.caseId)!, station)}</small>
            )}
          </div>
        ))}
      </div>
      {(offline || error) && (
        <div role="status">{offline ? "Reconnecting…" : error}</div>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!text.trim() || busy || offline) return;
          setBusy(true);
          setError("");
          try {
            follow.current = true;
            await post("chat", { text });
            setText("");
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Message failed. Try again.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          aria-label="Message"
          placeholder="Share a theory…"
          maxLength={CHAT_MESSAGE_LIMIT}
          value={text}
          readOnly={busy}
          onChange={(event) => setText(event.target.value)}
        />
        <button
          aria-label="Send message"
          disabled={offline || busy || !text.trim()}
        >
          <Send size={17} />
        </button>
      </form>
    </section>
  );
}

export function Archive({
  query,
  clear,
  cases,
  play,
  disabled,
}: {
  query: string;
  clear: () => void;
  cases: Episode[];
  play: (episode: Episode) => void;
  disabled: boolean;
}) {
  const [list, setList] = useState(false);
  return (
    <section className="recent" id="replays">
      <div className="row">
        <h2>
          {query ? (
            <>
              Results for “{query}”{" "}
              <button aria-label="Clear search" onClick={clear}>
                <X size={16} />
              </button>
            </>
          ) : (
            "Conspiracy replays"
          )}
        </h2>
        <div className="views">
          <button
            aria-label="Grid view"
            aria-pressed={!list}
            onClick={() => setList(false)}
          >
            <LayoutGrid size={18} />
          </button>
          <button
            aria-label="List view"
            aria-pressed={list}
            onClick={() => setList(true)}
          >
            <List size={20} />
          </button>
        </div>
      </div>
      {!cases.length && (
        <p className="no-results">
          No matching cases. <button onClick={clear}>Show all replays</button>
        </p>
      )}
      <div className={list ? "archive list" : "archive"}>
        {cases.map((episode) => {
          const theory =
            episode.cues
              .find((c) => c.id === "theory" || c.kind === "fiction")
              ?.text.replace(/^Our theory\?\s*/i, "") || episode.headline;
          return (
            <article className="replay-card" key={episode.id}>
              <button disabled={disabled} onClick={() => play(episode)}>
                <span className="replay-meta">
                  <span>Case {episode.id.slice(0, 6)}</span>
                  <span className="runtime">
                    <Play size={12} fill="currentColor" />
                    {new Date(duration(episode)).toISOString().slice(14, 19)}
                  </span>
                </span>
                <strong>{episode.topics.join(" × ")}</strong>
                <span className="theory">{theory}</span>
              </button>
              <a
                href={caseFileHref(episode.id)}
                aria-label={`Read case file for ${episode.topics.join(" × ")}`}
              >
                Read case file
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
