import { useState, useRef, useEffect, memo } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownUp,
  ArrowRight,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  BookOpen,
  Clock3,
  ChevronUp,
  Radio,
  RotateCcw,
  X,
  FolderOpen,
  ExternalLink,
} from "lucide-react";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { Art } from "./topics";
import {
  duration,
  post,
  useStation,
  useSound,
  type Snapshot,
} from "./playback";
import type { Episode, Cue } from "../shared/types";
import { samples } from "../shared/episodes";
import times from "../shared/times.json";
const studio = location.pathname.replace(/\/$/, "") === "/studio",
  producer = location.pathname.replace(/\/$/, "") === "/producer";
const clock = (ms: number) =>
  new Date(Math.max(0, ms)).toISOString().slice(14, 19);
const label = (e: Episode) => e.topics.join(" × ");
const Anchor = memo(function Anchor({ talk }: { talk: boolean }) {
  const [svg, set] = useState("");
  useEffect(() => {
    fetch("/anchor.svg")
      .then((r) => r.text())
      .then(set);
  }, []);
  return (
    <div
      className="anchor"
      dangerouslySetInnerHTML={{
        __html: svg.replace("<svg ", talk ? '<svg class="speaking" ' : "<svg "),
      }}
    />
  );
});
function Board({
  e,
  revealed,
  open,
}: {
  e: Episode;
  revealed: boolean;
  open: () => void;
}) {
  const nodes = [e.topics[0]];
  for (const edge of e.evidence)
    nodes.push(edge.from === nodes.at(-1) ? edge.to : edge.from);
  return (
    <div className="board">
      <div className={nodes.length > 3 ? "papers long" : "papers"}>
        {nodes.map((name, i) => {
          const secret = !revealed && i !== 0 && i !== nodes.length - 1;
          const edge = e.evidence.find(
            (v) =>
              [v.from, v.to].includes(name) &&
              [v.from, v.to].includes(nodes[i + 1]),
          );
          return (
            <div className="node" key={i}>
              {i < nodes.length - 1 && (
                <span
                  className={"string " + (edge?.to === name ? "reverse" : "")}
                />
              )}
              <div
                className={
                  "paper " + (secret ? "hidden" : i === 1 ? "flip" : "")
                }
                key={String(secret)}
              >
                <i />
                {secret ? (
                  <strong>?</strong>
                ) : (
                  <>
                    <Art name={name} />
                    <b
                      style={{
                        fontSize:
                          (name.length > 40
                            ? 1.05
                            : name.length > 13
                              ? 1.85
                              : 2.7) + "cqw",
                      }}
                    >
                      {name}
                    </b>
                  </>
                )}
              </div>
              {revealed && edge && (
                <button
                  className="marker"
                  onClick={open}
                  aria-label={"Source " + (i + 1)}
                >
                  {i + 1}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
function caption(c: Cue, ms: number, total: number) {
  if (c.text.length <= 65) return c.text;
  const groups: string[] = [];
  for (const word of c.text.split(" ")) {
    if (
      !groups.length ||
      groups.at(-1)!.length + word.length > 60 ||
      (/[.!?]$/.test(groups.at(-1)!) && groups.at(-1)!.length >= 17)
    )
      groups.push(word);
    else groups[groups.length - 1] += " " + word;
  }
  const n = (ms / total) * c.text.length;
  let len = 0;
  return groups.find((g) => (len += g.length + 1) > n) ?? groups.at(-1);
}
function Rail({ s }: { s: Snapshot }) {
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
  const items = s.queue
    .filter((q) => !["archived", "playing"].includes(q.state))
    .reverse()
    .sort((a, b) => Number(!!a.error) - Number(!!b.error));
  return (
    <aside>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          void submit();
        }}
      >
        <div className="eyebrow">
          <Radio size={17} /> Audience desk
        </div>
        <h2>Connect two things</h2>
        <p>Give the investigator two Wikipedia topics to connect on air.</p>
        <div className="inputs">
          <label>
            Topic A
            <input
              required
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
              value={b}
              onChange={(e) => B(e.target.value)}
              placeholder="e.g. Volcano"
            />
          </label>
        </div>
        <button className="send" disabled={busy}>
          {busy ? "Checking…" : "Submit a case"}
          <ArrowRight size={19} />
        </button>
        <div role="status">{notice}</div>
      </form>
      <section>
        <div className="row">
          <h3>Up next</h3>
          <Clock3 size={17} />
        </div>
        {s.next.map((e, i) => (
          <div className="up" key={i}>
            <div className="thumb">
              <Art name={e.topics[0]} />
            </div>
            <div>
              <small>Case {e.id.slice(0, 6)}</small>
              <b>{label(e)}</b>
            </div>
          </div>
        ))}
      </section>
      <section>
        <h3>
          Audience queue{" "}
          <small>
            ({items.filter((q) => !q.error && q.state !== "rejected").length})
          </small>
        </h3>
        {!items.length && <p>No requests yet. Submit a pair above.</p>}
        {items.map((q) => (
          <div key={q.id} className="request">
            <div>
              {q.topics.join(" × ")}
              <small>{q.error || q.state}</small>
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
      </section>
    </aside>
  );
}
function Sources({ e, close }: { e: Episode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [checks, update] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch("/api/cases/" + encodeURIComponent(e.id) + "/sources")
      .then((r) => r.json())
      .then((d) => update(d.verification ?? {}))
      .catch(() => {});
  }, [e.id]);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={close}>
      <div className="row">
        <h2>Case sources</h2>
        <button aria-label="Close sources" onClick={close}>
          <X />
        </button>
      </div>
      <h3>{label(e)}</h3>
      <p>
        {e.origin === "sample"
          ? "Sample case · Historical snapshot. Check each revision below."
          : "Verified hyperlinks at the recorded revisions."}{" "}
        A link supports the path only. The theory is fictional.
      </p>
      {e.evidence.map((x, i) => (
        <section key={x.id}>
          <small>
            Link {i + 1} · {x.scope} ·{" "}
            {checks[x.id] ?? (e.origin === "sample" ? "unchecked" : "verified")}
          </small>
          <h3>
            {x.from} → {x.to}
          </h3>
          <a href={x.sourceUrl} target="_blank" rel="noreferrer">
            Revision {x.revisionId} <ExternalLink size={15} />
          </a>
        </section>
      ))}
      <p>
        Wikipedia contributors ·{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">
          CC BY-SA 4.0
        </a>
      </p>
    </dialog>
  );
}
function Producer({ s }: { s: Snapshot }) {
  const [key, set] = useState(""),
    [err, msg] = useState(""),
    [health, H] = useState({});
  useEffect(() => {
    fetch("/api/providers")
      .then((r) => r.json())
      .then(H);
  }, [s.sequence]);
  const act = (action: string, id?: string) =>
    post("producer", { action, id }, key)
      .then(() => msg(""))
      .catch((e) => msg(e.message));
  return (
    <main className="producer">
      <h1>Producer desk</h1>
      <a href="/">View channel</a>
      <p>
        Current · {label(s.episode)} ({s.state})
      </p>
      <p>Next · {s.next.map(label).join(" / ")}</p>
      <input
        type="password"
        placeholder="Producer secret"
        onChange={(e) => set(e.target.value)}
      />
      <div>
        {["skip", "hold", "resume", "standby"].map((a) => (
          <button key={a} onClick={() => act(a)}>
            {a}
          </button>
        ))}
      </div>
      <p role="alert">{err || s.lastError}</p>
      <pre>{JSON.stringify({ ...s.health, ...health }, null, 2)}</pre>
      <h3>
        Queue (
        {
          s.queue.filter(
            (q) =>
              !["archived", "failed", "rejected", "playing"].includes(q.state),
          ).length
        }
        )
      </h3>
      {s.queue
        .filter((q) =>
          [
            "proposed",
            "researching",
            "writing",
            "ready",
            "validating",
            "synthesizing",
          ].includes(q.state),
        )
        .map((q) => (
          <div key={q.id}>
            {q.topics.join(" × ")} · {q.state}
            <button onClick={() => act("reject", q.id)}>Reject</button>
          </div>
        ))}
    </main>
  );
}
function App() {
  const { snap: s, now, offline } = useStation();
  const [local, replay] = useState<{ e: Episode; start: number }>(),
    [sound, mute] = useState(false),
    [drawer, inspect] = useState<Episode>(),
    [full, F] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (s?.state === "standby") replay(undefined);
  }, [s?.state]);
  const e = local?.e ?? s?.episode;
  const elapsed = Math.max(
    0,
    local ? now - local.start : (s?.heldMs ?? now - (s?.startedAtMs ?? now)),
  );
  const c = e?.cues.findLast((c) => c.startMs <= elapsed);
  const ms = elapsed - (c?.startMs ?? 0);
  const playing = !!local || s?.state === "playing";
  const av = useSound(
    c,
    ms,
    sound && playing,
    String(local?.start ?? s?.startedAtMs) + c?.id,
  );
  useEffect(() => {
    if (local && elapsed >= duration(local.e)) replay(undefined);
  }, [elapsed, local]);
  useEffect(() => {
    const change = () => F(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  if (!s || !e || !c) return <main>Connecting to Davy Jones…</main>;
  if (producer) return <Producer s={s} />;
  const open = () => inspect(e);
  const board = ["board", "reveal", "verdict"].includes(c.shot);
  const total =
    (times as Record<string, number>)[e.id + "-" + c.id] ??
    Math.max(1, c.durationMs - 650);
  const ident = e.id === "ident";
  const strap = {
    studio: "Tonight’s case",
    board: "The evidence",
    reveal: "Link found",
    cutaway: "Fictional theory",
    skeptic: "The skeptic",
    verdict: "The verdict",
  }[c.shot];
  const status = local
    ? "Replay"
    : offline
      ? "Reconnecting"
      : playing
        ? "On air"
        : s.state;
  const toggle = (
    <button onClick={() => mute(!sound)}>
      {sound ? <Volume2 /> : <VolumeX />}
      {sound ? "Mute" : "Enable sound"}
    </button>
  );
  const player = (
    <div className="player" ref={frame}>
      <div className="stage" data-shot={c.shot}>
        {!ident && (
          <>
            <Anchor talk={playing && c.speaker === "host" && ms < total} />
            <video
              autoPlay
              muted
              playsInline
              ref={av.video}
              style={{
                opacity:
                  av.visible &&
                  c.audioUrl &&
                  sound &&
                  playing &&
                  c.speaker === "host"
                    ? 1
                    : 0,
              }}
            />
            <audio muted ref={av.remote} />
            {board && <Board e={e} revealed={c.shot !== "board"} open={open} />}
            {c.shot === "cutaway" &&
              (e.origin === "sample" ? (
                <img
                  className="cut"
                  src={"/cases/" + e.id + ".svg"}
                  alt="Fictional reconstruction"
                />
              ) : (
                <Board e={e} revealed open={open} />
              ))}
            {c.shot === "skeptic" && (
              <div className="skeptic">
                Skeptic · Line 02
                <div>
                  {Array.from({ length: 24 }, (_, i) => (
                    <i key={i} style={{ animationDelay: -i * 0.31 + "s" }} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {ident && <div className="ident">DAVY JONES</div>}
        <div className="bug">
          <span>
            <i />
            {status}
          </span>
          <b>Case {e.id.slice(0, 6)}</b>
        </div>
        <div className="disclosure">Fiction • AI satire</div>
        <div className="strap" key={c.shot}>
          <span>{ident ? "Standby" : strap}</span>
          <strong>{label(e)}</strong>
        </div>
        <div className="caption">
          <span>{caption(c, ms, total)}</span>
        </div>
        <div className="ticker">
          <b>DJ</b>
          <div>
            {ident
              ? "Station ident"
              : e.origin === "sample"
                ? "Sample case"
                : "Wikipedia research"}{" "}
            <em>◆</em> AI voice <em>◆</em> Up next &nbsp; {label(s.next[0])}{" "}
            <em>◆</em>{" "}
            {s.health.wikipedia === "disabled"
              ? "Offline edition"
              : "Wikipedia · " + s.health.feed}
          </div>
        </div>
      </div>
      {studio ? (
        !sound && (
          <div className="unlock">
            {toggle}
            <button
              onClick={() =>
                av.authorize(prompt("Producer secret for paid studio") || "")
              }
            >
              {av.secret ? "Studio enabled" : "Authorize studio"}
            </button>
            {av.warning}
          </div>
        )
      ) : (
        <div className="controls">
          {toggle}
          <span>
            {av.warning || clock(elapsed) + " / " + clock(duration(e))}
          </span>
          <div className="track">
            <div
              style={{
                width: Math.min(100, (elapsed / duration(e)) * 100) + "%",
              }}
            />
          </div>
          <button
            aria-label="Fullscreen"
            onClick={() =>
              full
                ? document.exitFullscreen()
                : frame.current?.requestFullscreen()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      )}
    </div>
  );
  if (studio)
    return (
      <div className="studio">
        {player}
        {drawer && <Sources e={drawer} close={() => inspect(undefined)} />}
      </div>
    );
  return (
    <>
      <header>
        <div className="wrap row">
          <div className="logo">
            <img src="/pin.svg" />
            DAVY <b>JONES</b>
          </div>
          <div className="station">
            <Radio size={19} /> {status}{" "}
            <time>{new Date(now).toLocaleTimeString("en-GB")}</time>
          </div>
        </div>
      </header>
      <main className="wrap layout">
        <div>
          {player}
          <div className="info row">
            <div>
              <small>
                {local ? "Playing locally" : "Now investigating"} ·{" "}
                {e.origin === "sample" ? "Sample case" : "Researched case"}
              </small>
              <h1>{label(e)}</h1>
            </div>
            {local && (
              <button onClick={() => replay(undefined)}>Return to live</button>
            )}
            <button onClick={open}>
              <BookOpen size={18} /> Sources ({e.evidence.length})
            </button>
          </div>
          <section className="recent">
            <h3>
              <FolderOpen size={20} />
              {s.history.length ? "Recent cases" : "Sample cases"}
            </h3>
            <div className="archive">
              {(s.history.length ? s.history : samples).slice(0, 6).map((v) => (
                <button
                  disabled={ident}
                  key={v.id}
                  onClick={() => replay({ e: v, start: now })}
                >
                  <RotateCcw size={16} />
                  {label(v)}
                </button>
              ))}
            </div>
          </section>
        </div>
        <Rail s={s} />
      </main>
      {drawer && <Sources e={drawer} close={() => inspect(undefined)} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
