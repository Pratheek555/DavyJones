import { useState, useRef, useEffect, memo } from "react";
import { createRoot } from "react-dom/client";
import {
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  BookOpen,
  Clock3,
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
  type ViewEpisode,
} from "./playback";
import {
  SHOT_LABELS,
  SHOT_SHORT,
  buildBoardChain,
  episodeDuration,
  formatClock,
  formatLabel,
  getCueBeatInfo,
  isNodeRevealed,
  normalizeEditorial,
  safeLabel,
} from "./editorial";
import { Producer } from "./Producer";
import { AudiencePage, AudienceQueue, ChatPanel, InviteButton, StudioInvite, SuggestCase, StationBrand } from "./Audience";
import type { ChatMessage, Cue } from "../shared/types";
import { samples } from "../shared/episodes";
import times from "../shared/times.json";
const route = location.pathname.replace(/\/$/, "");
const studio = route === "/studio";
const producer = route === "/producer";
const showStudioInvite = studio && new URLSearchParams(location.search).get("invite") === "1";
const label = (e: ViewEpisode | undefined) => safeLabel(e);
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
  mode,
  revealedEdgeIds,
  activeEdgeIds,
  cueId,
  cutaway,
  open,
}: {
  e: ViewEpisode;
  mode: "hidden" | "progressive" | "all";
  revealedEdgeIds: Set<string>;
  activeEdgeIds: Set<string>;
  cueId: string;
  cutaway?: boolean;
  open: () => void;
}) {
  const chain = buildBoardChain(e);
  const { nodes, edges } = chain;
  const boardClass =
    "papers" + (nodes.length >= 5 ? " xlong" : nodes.length > 3 ? " long" : "");
  const hasReveal = mode !== "hidden";
  return (
    <div className={"board" + (cutaway ? " board-cutaway" : "")}>
      <div className={boardClass}>
        {nodes.map((name, i) => {
          const secret = !isNodeRevealed(i, chain, mode, revealedEdgeIds);
          const edge = edges[i];
          const prevEdge = edges[i - 1];
          const edgeRevealed =
            !!edge && (mode === "all" || revealedEdgeIds.has(edge.id));
          const edgeActive = !!edge && activeEdgeIds.has(edge.id);
          const nodeActive =
            !secret &&
            ((!!edge && activeEdgeIds.has(edge.id)) ||
              (!!prevEdge && activeEdgeIds.has(prevEdge.id)));
          const isIntermediate = i !== 0 && i !== nodes.length - 1;
          const paperClass =
            "paper" +
            (secret
              ? " hidden"
              : isIntermediate && hasReveal
                ? " flip"
                : "") +
            (nodeActive && mode === "progressive" ? " spotlight" : "");
          return (
            <div className="node" key={`${i}-${name}`}>
              {i < nodes.length - 1 && (
                <span
                  key={edgeActive ? `${cueId}-edge-${i}` : `edge-${i}`}
                  className={
                    "string" +
                    (edge?.to === name ? " reverse" : "") +
                    (edgeActive ? " active" : "") +
                    (mode === "progressive" && !edgeRevealed
                      ? " unrevealed"
                      : "")
                  }
                />
              )}
              <div className={paperClass} key={String(secret)}>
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
              {edgeRevealed && edge && (
                <button
                  className={"marker" + (edgeActive ? " active" : "")}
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
      {!edges.length && !cutaway && (
        <div className="board-empty">No verified links attached yet</div>
      )}
    </div>
  );
}
function caption(c: Cue, ms: number, total: number) {
  if (!c.text) return "";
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
  const n = (ms / Math.max(1, total)) * c.text.length;
  let len = 0;
  return groups.find((g) => (len += g.length + 1) > n) ?? groups.at(-1) ?? "";
}
function Rail({
  s,
  chat,
  chatConnected,
}: {
  s: Snapshot;
  chat?: ChatMessage[];
  chatConnected: boolean;
}) {
  return (
    <aside>
      <SuggestCase />
      <section>
        <div className="row">
          <h3>Up next</h3>
          <Clock3 size={17} />
        </div>
        {!s.next?.length && <p>Rotation standing by.</p>}
        {(s.next ?? []).map((e, i) => (
          <div className="up" key={e.id + "-" + i}>
            <div className="thumb">
              <Art name={e.topics?.[0] ?? ""} />
            </div>
            <div>
              <small>
                Case {(e.id ?? "").slice(0, 6) || "—"}
                {e.editorial?.format ? " · " + formatLabel(e.editorial.format) : ""}
              </small>
              <b>{label(e)}</b>
            </div>
          </div>
        ))}
      </section>
      <ChatPanel messages={chat} connected={chatConnected} />
      <AudienceQueue s={s} />
    </aside>
  );
}
function Sources({ e, close }: { e: ViewEpisode; close: () => void }) {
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
  const editorial = normalizeEditorial(e.editorial);
  return (
    <dialog ref={ref} onClose={close}>
      <div className="row">
        <h2>Case sources</h2>
        <button aria-label="Close sources" onClick={close}>
          <X />
        </button>
      </div>
      <h3>{label(e)}</h3>
      {editorial?.format && (
        <div className="source-meta">{formatLabel(editorial.format)}</div>
      )}
      <p>
        {e.origin === "sample"
          ? "Sample case · Historical snapshot. Check each revision below."
          : "Verified hyperlinks at the recorded revisions."}{" "}
        A link supports the path only. The theory is fictional.
      </p>
      {!(e.evidence ?? []).length && (
        <section>
          <small>No recorded links</small>
          <p>This case does not include verified hyperlink citations yet.</p>
        </section>
      )}
      {(e.evidence ?? []).map((x, i) => (
        <section key={x.id}>
          <small>
            Link {i + 1} · {x.scope} ·{" "}
            {checks[x.id] ?? (e.origin === "sample" ? "unchecked" : "verified")}
          </small>
          <h3>
            {x.from} → {x.to}
          </h3>
          {x.excerpt && <p className="excerpt">{x.excerpt}</p>}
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
function App() {
  const { snap: s, now, offline, chat, chatConnected } = useStation(!studio && !producer);
  const [local, replay] = useState<{ e: ViewEpisode; start: number }>(),
    [sound, mute] = useState(false),
    [drawer, inspect] = useState<ViewEpisode>(),
    [full, F] = useState(false),
    [cutErr, setCutErr] = useState<string>("");
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (s?.state === "standby") replay(undefined);
  }, [s?.state]);
  const e = local?.e ?? s?.episode;
  const elapsed = Math.max(
    0,
    local ? now - local.start : (s?.heldMs ?? now - (s?.startedAtMs ?? now)),
  );
  const c =
    e?.cues?.findLast((cue) => cue.startMs <= elapsed) ?? e?.cues?.[0];
  const ms = Math.max(0, elapsed - (c?.startMs ?? 0));
  const playing = !!local || s?.state === "playing";
  const av = useSound(
    c,
    ms,
    sound && playing,
    String(local?.start ?? s?.startedAtMs) + ":" + (c?.id ?? ""),
  );
  useEffect(() => {
    if (local && episodeDuration(local.e) > 0 && elapsed >= duration(local.e)) {
      replay(undefined);
    }
  }, [elapsed, local]);
  useEffect(() => {
    const change = () => F(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    setCutErr("");
  }, [e?.id, c?.id]);
  if (!s) return <main className="connecting">Connecting to Davy Jones…</main>;
  if (producer) return <Producer s={s} now={now} offline={offline} />;
  if (!e || !c) return <main className="connecting">Connecting to Davy Jones…</main>;
  const open = () => inspect(e);
  const beat = getCueBeatInfo(e, c);
  const board = ["board", "reveal", "verdict"].includes(c.shot);
  const boardMode =
    c.shot === "board"
      ? "hidden"
      : c.shot === "reveal"
        ? "progressive"
        : "all";
  const total =
    (times as Record<string, number>)[e.id + "-" + c.id] ??
    Math.max(1, c.durationMs - 650);
  const epDuration = Math.max(1, episodeDuration(e));
  const ident = e.id === "ident";
  const baseStrap = SHOT_LABELS[c.shot] ?? "Tonight’s case";
  const strap =
    beat.shotTotal > 1 ? `${baseStrap} · ${beat.shotIndex}/${beat.shotTotal}` : baseStrap;
  const status = local
    ? "Replay"
    : offline
      ? "Reconnecting"
      : playing
        ? "On air"
        : s.state;
  const editorial = normalizeEditorial(e.editorial);
  const nextEpisode = s.next?.[0];
  const skepticActive = playing && c.speaker === "skeptic" && ms < total;
  const useCutImg =
    c.shot === "cutaway" && e.origin === "sample" && cutErr !== `${e.id}:${c.id}`;
  const toggle = (
    <button onClick={() => mute(!sound)}>
      {sound ? <Volume2 /> : <VolumeX />}
      {sound ? "Mute" : "Enable sound"}
    </button>
  );
  const player = (
    <div className="player" ref={frame}>
      <div
        className="stage"
        data-shot={c.shot}
        data-cue={c.id}
        data-beat={beat.shotIndex}
        data-beats={beat.shotTotal}
      >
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
            {board && (
              <Board
                e={e}
                mode={boardMode}
                revealedEdgeIds={beat.revealedEdgeIds}
                activeEdgeIds={beat.activeEdgeIds}
                cueId={c.id}
                open={open}
              />
            )}
            {c.shot === "cutaway" && (
              <div
                className={
                  "cutaway-stage" +
                  (beat.shotIndex % 2 === 0 ? " alt-angle" : "")
                }
                key={c.id}
                data-beat={beat.shotIndex}
              >
                {useCutImg ? (
                  <img
                    className="cut"
                    src={"/cases/" + e.id + ".svg"}
                    alt="Fictional reconstruction"
                    onError={() => setCutErr(`${e.id}:${c.id}`)}
                  />
                ) : (
                  <Board
                    e={e}
                    mode="all"
                    revealedEdgeIds={beat.revealedEdgeIds}
                    activeEdgeIds={beat.activeEdgeIds}
                    cueId={c.id}
                    cutaway
                    open={open}
                  />
                )}
                {beat.shotTotal > 1 && (
                  <div className="beat-stamp">
                    Reconstruction {beat.shotIndex}/{beat.shotTotal}
                  </div>
                )}
              </div>
            )}
            {c.shot === "skeptic" && (
              <div
                className={
                  "skeptic" +
                  (beat.shotIndex > 1 ? " follow-up" : "") +
                  (skepticActive ? " live" : " idle")
                }
                key={c.id}
                data-beat={beat.shotIndex}
              >
                <div className="skeptic-head">
                  <span className="skeptic-dot" />
                  <b>
                    Skeptic · Line 0{Math.min(9, 1 + beat.shotIndex)}
                  </b>
                  {beat.shotTotal > 1 && (
                    <em>
                      {beat.shotIndex}/{beat.shotTotal}
                    </em>
                  )}
                </div>
                <div className="skeptic-wave">
                  {Array.from({ length: 24 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        animationDelay: -i * 0.31 + "s",
                        height: skepticActive
                          ? undefined
                          : 18 + ((i * 19) % 28) + "%",
                      }}
                    />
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
          <b>Case {(e.id ?? "").slice(0, 6)}</b>
        </div>
        <div className="disclosure">Fiction • AI satire</div>
        {showStudioInvite && <StudioInvite origin={s.audienceOrigin} />}
        <div className="strap" key={c.id}>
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
            <em>◆</em> AI voice <em>◆</em>{" "}
            {nextEpisode ? (
              <>
                Up next &nbsp; {label(nextEpisode)} <em>◆</em>{" "}
              </>
            ) : null}
            {!s.health?.wikipedia || s.health.wikipedia === "disabled"
              ? "Offline edition"
              : "Wikipedia · " + (s.health.feed ?? "unknown")}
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
            {av.warning || formatClock(elapsed) + " / " + formatClock(epDuration)}
          </span>
          <div className="track">
            <div
              style={{
                width: Math.min(100, (elapsed / epDuration) * 100) + "%",
              }}
            />
            {e.cues.length > 1 &&
              e.cues.slice(1).map((cue) => (
                <i
                  key={cue.id}
                  className="cue-tick"
                  title={SHOT_SHORT[cue.shot]}
                  style={{
                    left: Math.min(99.5, (cue.startMs / epDuration) * 100) + "%",
                  }}
                />
              ))}
          </div>
          {!ident && e.cues.length > 1 && (
            <span className="beat-readout">
              {beat.cueIndex + 1}/{beat.totalCues}
            </span>
          )}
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
          <StationBrand />
          <div className="audience-header-actions">
            <div className="station">
              <Radio size={19} /> {status}{" "}
              <time>{new Date(now).toLocaleTimeString("en-GB")}</time>
            </div>
            <InviteButton origin={s.audienceOrigin} />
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
                {editorial?.format ? " · " + formatLabel(editorial.format) : ""}
              </small>
              <h1>{label(e)}</h1>
            </div>
            {local && (
              <button onClick={() => replay(undefined)}>Return to live</button>
            )}
            <button onClick={open}>
              <BookOpen size={18} /> Sources ({(e.evidence ?? []).length})
            </button>
          </div>
          <section className="recent">
            <h3>
              <FolderOpen size={20} />
              {(s.history ?? []).length ? "Recent cases" : "Sample cases"}
            </h3>
            <div className="archive">
              {((s.history ?? []).length ? s.history : samples)
                .slice(0, 6)
                .map((v) => (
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
        <Rail s={s} chat={chat} chatConnected={chatConnected} />
      </main>
      {drawer && <Sources e={drawer} close={() => inspect(undefined)} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(route === "/join" ? <AudiencePage /> : <App />);
