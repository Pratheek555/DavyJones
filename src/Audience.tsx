import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  ChevronUp,
  ListOrdered,
  MessageCircle,
  Plus,
  QrCode,
  Radio,
  Send,
  X,
} from "lucide-react";
import { CHAT_MESSAGE_LIMIT, type ChatMessage } from "../shared/types";
import { post, useStation, type Snapshot, type QueueItem } from "./playback";
import "./audience.css";

export function SuggestCase({
  showDeskLabel = true,
}: {
  showDeskLabel?: boolean;
}) {
  const [a, A] = useState(""),
    [b, B] = useState(""),
    [notice, msg] = useState(""),
    [busy, wait] = useState(false);
  async function submit() {
    wait(true);
    try {
      const d = await post("submit", { topics: [a, b] });
      msg(
        d.item?.error || "Request " + d.id.slice(0, 6) + " · " + d.item.state,
      );
      A("");
      B("");
    } catch (e) {
      msg((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form
      id="suggest-case"
      onSubmit={(ev) => {
        ev.preventDefault();
        void submit();
      }}
    >
      {showDeskLabel && (
        <div className="eyebrow">
          <Radio size={17} /> Audience desk
        </div>
      )}
      <h2>
        <Plus size={17} /> New case
      </h2>
      <p>
        Pick two Wikipedia topics for Davy to connect on air. Follow your pick
        in chat for an airtime.
      </p>
      <div className="inputs">
        <label>
          Topic A
          <input
            required
            maxLength={150}
            value={a}
            onChange={(e) => A(e.target.value)}
            placeholder="e.g. Penguin"
          />
        </label>
        <button
          type="button"
          className="swap"
          aria-label="Swap topics"
          onClick={() => {
            A(b);
            B(a);
          }}
        >
          <ArrowDownUp size={16} />
        </button>
        <label>
          Topic B
          <input
            required
            maxLength={150}
            value={b}
            onChange={(e) => B(e.target.value)}
            placeholder="e.g. Volcano"
          />
        </label>
      </div>
      <button className="send" disabled={busy}>
        {busy ? "Checking…" : "Submit a case"}
      </button>
      <div role="status">{notice}</div>
    </form>
  );
}

export function AudienceQueue({ s }: { s: Snapshot }) {
  const [notice, msg] = useState("");
  const items = s.queue
    .filter((q) => !q.automatic && !["archived", "playing"].includes(q.state))
    .reverse()
    .sort((a, b) => Number(!!a.error) - Number(!!b.error));
  return (
    <section>
      <h3>
        <ListOrdered size={17} /> Audience queue{" "}
        <small>
          ({items.filter((q) => !q.error && q.state !== "rejected").length})
        </small>
      </h3>
      {!items.length && <p>No cases in the queue yet.</p>}
      {items.map((q) => (
        <div key={q.id} className="request">
          <div>
            {q.topics.join(" × ")}
            <small>{caseStatus(q, s)}</small>
          </div>
          <button
            disabled={q.voted || !!q.error || q.state === "rejected"}
            aria-label="Vote"
            onClick={() =>
              post("vote", { id: q.id }).catch((e) => msg(e.message))
            }
          >
            <ChevronUp size={16} />
            {q.votes}
          </button>
        </div>
      ))}
      <div role="status">{notice}</div>
    </section>
  );
}

const messageTime = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

const airClock = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
export function pinnedRequest(station?: Snapshot) {
  return station?.queue
    ?.filter(
      (q) =>
        !q.automatic &&
        !["archived", "failed", "rejected", "playing"].includes(q.state),
    )
    .sort((a, b) => (a.airAt ?? Infinity) - (b.airAt ?? Infinity))[0];
}

export function caseStatus(q: QueueItem, station?: Snapshot) {
  if (q.state === "playing")
    return station?.state === "playing" ? "On air now" : "Broadcast paused";
  if (q.state === "archived") return "Aired";
  if (q.state === "rejected") return "Declined by the newsroom";
  if (q.state === "failed") return "No verified story · Try another pair";
  if (q.airAt) return "Est. airtime · " + airClock.format(q.airAt);
  if (q.state === "ready") return "Ready · Broadcast paused";
  const task: Record<string, string> = {
    Scout: "Checking topics",
    Researcher: "Tracing links",
    Showrunner: "Drafting pitches",
    Skeptic: "Challenging the pitch",
    Director: "Reviewing the lineup",
    Editor: "Choosing a story",
    Writer: "Writing the script",
    Verifier: "Checking sources",
  };
  return q.agent ? q.agent + " · " + task[q.agent] : "Queued for research";
}

export const ChatPanel = memo(function ChatPanel({
  messages,
  connected,
  station,
}: {
  station?: Snapshot;
  messages?: ChatMessage[];
  connected: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const requests = new Map(station?.queue?.map((q) => [q.id, q]));
  const pinned = pinnedRequest(station);

  useLayoutEffect(() => {
    if (follow.current && log.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function send() {
    if (!connected || sending || !draft.trim()) return;
    setSending(true);
    setNotice("");
    follow.current = true;
    try {
      await post("chat", { text: draft });
      setDraft("");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="audience-chat" aria-label="Live chat">
      <div className="row">
        <h3>
          <MessageCircle size={19} /> Live chat
        </h3>
        {location.pathname === "/" && (
          <button
            className="chat-suggest"
            onClick={() => {
              document
                .querySelector<HTMLInputElement>("#suggest-case input")
                ?.focus();
            }}
          >
            ★ Suggest
          </button>
        )}
        <small
          className="chat-connection"
          data-connected={connected}
          role="status"
        >
          {connected ? "Live" : messages ? "Reconnecting…" : "Connecting…"}
        </small>
      </div>
      {pinned && (
        <div className="chat-pinned">
          <strong>{pinned.topics.join(" × ")}</strong>
          <span>{caseStatus(pinned, station)}</span>
        </div>
      )}
      <div
        className="chat-log"
        tabIndex={0}
        role="log"
        aria-label="Chat messages"
        ref={log}
        onScroll={({ currentTarget }) => {
          follow.current =
            currentTarget.scrollHeight -
              currentTarget.scrollTop -
              currentTarget.clientHeight <
            20;
        }}
      >
        {messages?.length ? (
          <ol>
            {messages.map((message) => (
              <li
                key={message.id}
                className={message.caseId ? "chat-highlight" : "chat-line"}
              >
                {message.caseId && <small>★ Audience pick</small>}
                <div>
                  <b>{message.author}</b>
                  <time dateTime={new Date(message.sentAt).toISOString()}>
                    {messageTime.format(message.sentAt)}
                  </time>
                </div>
                <p>{message.text}</p>
                {message.caseId && (
                  <strong>
                    {requests.has(message.caseId)
                      ? caseStatus(requests.get(message.caseId)!, station)
                      : "Past request"}
                  </strong>
                )}
              </li>
            ))}
          </ol>
        ) : (
          messages && (
            <p className="chat-empty">
              {station?.episode?.id === "debate"
                ? "Would you let AI run your country? Join the debate."
                : "Start the conversation or suggest two topics below."}
            </p>
          )
        )}
      </div>
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label htmlFor="chat-message">Message</label>
        <div className="chat-compose-row">
          <input
            id="chat-message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a message"
            maxLength={CHAT_MESSAGE_LIMIT}
            autoComplete="off"
            readOnly={sending}
            required
          />
          <button
            className="send"
            aria-label="Send message"
            disabled={!connected || !draft.trim() || sending}
          >
            <Send size={18} />
          </button>
        </div>
        {notice && <p role="alert">{notice}</p>}
      </form>
    </section>
  );
});

function inviteUrl(origin?: string) {
  return new URL("/join", origin ?? location.origin);
}

function isLoopback(url: URL) {
  return (
    /^(?:.+\.)?localhost\.?$/i.test(url.hostname) ||
    /^(127\..*|\[::1\]|0\.0\.0\.0)$/.test(url.hostname)
  );
}

function useQr(url: string) {
  const [image, setImage] = useState<{ url: string; src: string }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void import("qrcode")
      .then(({ default: qr }) => qr.toDataURL(url, { width: 384 }))
      .then((src) => {
        if (!cancelled) setImage({ url, src });
      })
      .catch(() => {
        if (!cancelled) setFailed(url);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return {
    src: image?.url === url ? image.src : undefined,
    failed: failed === url,
  };
}

function InviteDialog({
  origin,
  onClose,
}: {
  origin?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const url = inviteUrl(origin);
  const { src, failed } = useQr(url.href);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="invite-dialog"
      aria-labelledby="invite-title"
      ref={dialog}
      onClose={onClose}
    >
      <div className="row">
        <h2 id="invite-title">Join the audience</h2>
        <button
          aria-label="Close invite"
          onClick={() => dialog.current?.close()}
        >
          <X size={21} />
        </button>
      </div>
      <p>Scan to chat live or suggest a case from your phone.</p>
      {src && (
        <img
          className="invite-code"
          src={src}
          alt="QR code to join the audience"
        />
      )}
      {failed && <p>QR code unavailable. Open the invite link below.</p>}
      {isLoopback(url) && (
        <p>
          This link points to localhost. Open the station at a network address
          or set <code>AUDIENCE_ORIGIN</code> to join from another device.
        </p>
      )}
      <a className="invite-url" href={url.href}>
        {url.href}
      </a>
      <a className="invite-open" href="/join">
        Open live chat <ArrowRight size={16} />
      </a>
    </dialog>
  );
}

export function InviteButton({ origin }: { origin?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="invite-button"
        aria-label="Join by QR"
        title="Join by QR"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <QrCode size={18} /> <span>Join by QR</span>
      </button>
      {open && <InviteDialog origin={origin} onClose={() => setOpen(false)} />}
    </>
  );
}

function StudioQr({ url }: { url: string }) {
  const { src } = useQr(url);
  if (!src) return null;
  return (
    <div className="studio-invite">
      <img src={src} alt="QR code to join the audience" />
      <span>Scan to join</span>
    </div>
  );
}

export const StudioInvite = memo(function StudioInvite({
  origin,
}: {
  origin?: string;
}) {
  const url = inviteUrl(origin);
  return isLoopback(url) ? null : <StudioQr url={url.href} />;
});

export function StationBrand() {
  return (
    <div className="brand">
      <a href="/">
        Davy <span>Jones</span>
      </a>
    </div>
  );
}

export function AudiencePage() {
  const { snap, chat, chatConnected } = useStation(true);
  const [view, setView] = useState<"chat" | "suggest">("chat");
  useEffect(() => {
    document.documentElement.dataset.theme =
      localStorage.getItem("channel-theme") === "light" ? "light" : "dark";
  }, []);
  return (
    <>
      <header className="audience-header">
        <div className="row">
          <StationBrand />
          <a className="audience-watch" href="/">
            Watch live <ArrowRight size={16} />
          </a>
        </div>
      </header>
      <main className="audience-page">
        <h1>Audience desk</h1>
        <div
          className="audience-switch"
          role="group"
          aria-label="Audience desk views"
        >
          <button
            aria-pressed={view === "chat"}
            onClick={() => setView("chat")}
          >
            Chat
          </button>
          <button
            aria-pressed={view === "suggest"}
            onClick={() => setView("suggest")}
          >
            Suggest a case
          </button>
        </div>
        <div className="audience-card" hidden={view !== "chat"}>
          <ChatPanel messages={chat} connected={chatConnected} station={snap} />
        </div>
        <div className="audience-card" hidden={view !== "suggest"}>
          <SuggestCase showDeskLabel={false} />
          {snap && <AudienceQueue s={snap} />}
        </div>
      </main>
    </>
  );
}
