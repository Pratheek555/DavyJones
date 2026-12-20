import { useState, useRef, useEffect, useMemo, memo } from "react";
import { createRoot } from "react-dom/client";
import {
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ListVideo,
  Plus,
  BookOpen,
  Search,
  PanelLeft,
  Sun,
  Moon,
  Radio,
  Users,
  ArrowLeft,
  X,
  ExternalLink,
} from "lucide-react";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource-variable/inter";
import "./style.css";
import "./channel.css";
import { Chat, Archive } from "./community";
import "./player.css";
import "./rail.css";
import "./secondary.css";
import { Art } from "./topics";
import {
  duration,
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
import { Admin } from "./Admin";
import { Producer } from "./Producer";
import { CaseFiles } from "./CaseFiles";
import { buildCaseReports, caseFileHref } from "../shared/case-reports";
import {
  AudiencePage,
  AudienceQueue,
  InviteButton,
  StudioInvite,
  SuggestCase,
} from "./Audience";
import type { Cue } from "../shared/types";
import { samples } from "../shared/episodes";
import times from "../shared/times.json";
const route = location.pathname.replace(/\/$/, "");
const studio = route === "/studio";
const producer = route === "/producer";
const showStudioInvite =
  studio && new URLSearchParams(location.search).get("invite") === "1";
const label = (e: ViewEpisode | undefined) =>
  e?.id === "debate" ? e.headline : safeLabel(e);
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
            (secret ? " hidden" : isIntermediate && hasReveal ? " flip" : "") +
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
function Rail({ s, close }: { s: Snapshot; close: () => void }) {
  return (
    <aside id="submit">
      <div className="rail-title">
        <h3>
          <ListVideo size={18} /> Up next
        </h3>
        <button onClick={close} aria-label="Close sidebar">
          <X size={18} />
        </button>
      </div>
      <section>
        {!s.next?.length && <p>Rotation standing by.</p>}
        {(s.next ?? []).map((e, i) => (
          <div className="up" key={e.id + "-" + i}>
            <span className="position">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <small>
                Case {e.id.slice(0, 6)}
                {e.editorial?.format
                  ? " · " + formatLabel(e.editorial.format)
                  : ""}
              </small>
              <b>{label(e)}</b>
            </div>
          </div>
        ))}
      </section>
      <AudienceQueue s={s} />
      <SuggestCase showDeskLabel={false} />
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
  const {
    snap: s,
    now,
    offline,
    chat,
    chatConnected,
  } = useStation(!studio && !producer);
  const [local, replay] = useState<{ e: ViewEpisode; start: number }>(),
    [sound, mute] = useState(false),
    [drawer, inspect] = useState<ViewEpisode>(),
    [full, F] = useState(false);
  const [query, setQuery] = useState("");
  const [fileQuery, setFileQuery] = useState("");
  const [hash, setHash] = useState(location.hash);
  const onFiles =
    !studio &&
    !producer &&
    (hash === "#case-files" || hash.startsWith("#case-files/"));
  const [archived, setArchived] = useState<ViewEpisode[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState(false);
  const [directCase, setDirectCase] = useState<ViewEpisode>();
  const [directPending, setDirectPending] = useState(false);
  const archiveRequest = useRef<AbortController>(null);
  const latestPublication = [
    s?.episode.id,
    ...(s?.queue ?? [])
      .filter(({ state }) => ["ready", "playing", "rejected"].includes(state))
      .map(({ id, state }) => id + ":" + state)
      .sort(),
  ].join("|");
  const loadArchive = async (before?: number) => {
    archiveRequest.current?.abort();
    const controller = new AbortController();
    archiveRequest.current = controller;
    setArchiveBusy(true);
    setArchiveError(false);
    try {
      const response = await fetch(
        "/api/case-files" + (before ? "?before=" + before : ""),
        { signal: controller.signal },
      );
      if (!response.ok) throw Error("Archive unavailable");
      const {
        episodes,
        next,
      }: { episodes: ViewEpisode[]; next: number | null } =
        await response.json();
      if (controller.signal.aborted) return;
      setArchived((current) => (before ? [...current, ...episodes] : episodes));
      setCursor(next);
    } catch {
      if (!controller.signal.aborted) setArchiveError(true);
    } finally {
      if (!controller.signal.aborted) setArchiveBusy(false);
    }
  };
  useEffect(() => {
    const navigate = () => setHash(location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    if (!onFiles) return;
    void loadArchive();
    return () => archiveRequest.current?.abort();
  }, [latestPublication, onFiles]);
  const indexedReports = useMemo(
    () => buildCaseReports([...archived, ...samples]),
    [archived],
  );
  const directMatch =
    directCase && caseFileHref(directCase.id) === hash ? directCase : undefined;
  const reports = useMemo(
    () =>
      directMatch
        ? buildCaseReports([...archived, directMatch, ...samples])
        : indexedReports,
    [archived, directMatch, indexedReports],
  );
  const unknownFile =
    onFiles &&
    hash.startsWith("#case-files/") &&
    !indexedReports.some(({ id }) => caseFileHref(id) === hash);
  useEffect(() => {
    if (!unknownFile) {
      setDirectPending(false);
      return;
    }
    const encodedId = hash.slice("#case-files/".length);
    if (!/^[\w-]+$/.test(encodedId)) return;
    const controller = new AbortController();
    setDirectPending(true);
    fetch("/api/case-files/" + encodedId, { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) {
          const { episode } = await response.json();
          if (!controller.signal.aborted) setDirectCase(episode);
        } else if (!controller.signal.aborted && response.status === 404) {
          setDirectCase(undefined);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setDirectPending(false);
      });
    return () => controller.abort();
  }, [hash, unknownFile, latestPublication]);
  const [railOpen, setRailOpen] = useState(() => window.innerWidth >= 1100);
  const [light, setLight] = useState(
    () => localStorage.getItem("channel-theme") === "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("channel-theme", light ? "light" : "dark");
  }, [light]);
  useEffect(() => {
    const wide = matchMedia("(min-width: 1100px)");
    const resize = () => setRailOpen(wide.matches);
    const dismiss = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !wide.matches) setRailOpen(false);
    };
    wide.addEventListener("change", resize);
    document.addEventListener("keydown", dismiss);
    return () => {
      wide.removeEventListener("change", resize);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (s?.state === "standby") replay(undefined);
  }, [s?.state]);
  const e = local?.e ?? s?.episode;
  const elapsed = Math.max(
    0,
    local ? now - local.start : (s?.heldMs ?? now - (s?.startedAtMs ?? now)),
  );
  const c = e?.cues?.findLast((cue) => cue.startMs <= elapsed) ?? e?.cues?.[0];
  const ms = Math.max(0, elapsed - (c?.startMs ?? 0));
  const playing = !!local || s?.state === "playing";
  const av = useSound(
    c,
    ms,
    sound && playing && !onFiles,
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
  if (s && producer) return <Producer s={s} now={now} offline={offline} />;
  if (!s || !e || !c)
    return (
      <main className="loading" role="status">
        {offline
          ? "Connection lost. Reconnecting…"
          : "Connecting to Davy Jones…"}
      </main>
    );

  const open = () => inspect(e);
  const beat = getCueBeatInfo(e, c);
  const board = ["board", "reveal", "verdict"].includes(c.shot);
  const boardMode =
    c.shot === "board" ? "hidden" : c.shot === "reveal" ? "progressive" : "all";
  const total =
    (times as Record<string, number>)[e.id + "-" + c.id] ??
    Math.max(1, c.durationMs - 650);
  const epDuration = Math.max(1, episodeDuration(e));
  const ident = e.id === "ident";
  const baseStrap = SHOT_LABELS[c.shot] ?? "Tonight’s case";
  const strap =
    beat.shotTotal > 1
      ? `${baseStrap} · ${beat.shotIndex}/${beat.shotTotal}`
      : baseStrap;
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
            {c.shot === "cutaway" &&
              (e.origin !== "sample" || beat.shotTotal > 1) && (
                <div
                  className={
                    "cutaway-stage" +
                    (beat.shotIndex % 2 === 0 ? " alt-angle" : "")
                  }
                  key={c.id}
                  data-beat={beat.shotIndex}
                >
                  <Board
                    e={e}
                    mode="all"
                    revealedEdgeIds={beat.revealedEdgeIds}
                    activeEdgeIds={beat.activeEdgeIds}
                    cueId={c.id}
                    cutaway
                    open={open}
                  />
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
                  <b>Skeptic · Line 0{Math.min(9, 1 + beat.shotIndex)}</b>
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
        <div className="bug" data-live={status === "On air"}>
          <span>
            <i />
            {status === "On air" ? "LIVE" : status}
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
            {av.warning ||
              formatClock(elapsed) + " / " + formatClock(epDuration)}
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
                    left:
                      Math.min(99.5, (cue.startMs / epDuration) * 100) + "%",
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
  const cases = [
    ...s.history,
    ...samples.filter(
      (sample) => !s.history.some((item) => item.id === sample.id),
    ),
  ];
  const search = query.trim().toLowerCase();
  const results = cases.filter((item) =>
    [
      item.headline,
      ...item.topics,
      item.id,
      ...item.cues.map((cue) => cue.text),
    ].some((field) => field.toLowerCase().includes(search)),
  );
  const showLive = () => {
    replay(undefined);
    window.scrollTo(0, 0);
  };
  const newCase = () => {
    setRailOpen(true);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>("#submit input")?.focus(),
    );
  };
  return (
    <>
      <header className="channel-header">
        <div className="brand">
          <button
            aria-label="Toggle sidebar"
            aria-controls="submit"
            aria-expanded={railOpen}
            onClick={() => setRailOpen(!railOpen)}
          >
            <PanelLeft size={20} />
          </button>
          <a href="#live" onClick={showLive}>
            Davy <span>Jones</span>
          </a>
        </div>
        <nav aria-label="Channel">
          <a
            href="#live"
            onClick={showLive}
            aria-current={!onFiles && hash !== "#replays" ? "page" : undefined}
          >
            <Radio size={17} />
            Live
          </a>
          <a
            href="#replays"
            aria-current={hash === "#replays" ? "page" : undefined}
          >
            Replays
          </a>
          <a
            className="files-tab"
            href="#case-files"
            aria-current={onFiles ? "page" : undefined}
          >
            <BookOpen size={16} />
            Case Files
          </a>
        </nav>
        <form
          className="search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (onFiles) location.hash = "case-files";
            else document.getElementById("replays")?.scrollIntoView();
          }}
        >
          <input
            type="search"
            aria-label={onFiles ? "Search case files" : "Search cases"}
            value={onFiles ? fileQuery : query}
            placeholder={onFiles ? "Search case files" : "Search cases"}
            onChange={(event) =>
              (onFiles ? setFileQuery : setQuery)(event.target.value)
            }
          />
          <button aria-label="Search">
            <Search size={18} />
          </button>
        </form>
        <div className="actions">
          <InviteButton origin={s.audienceOrigin} />
          <button
            aria-label={light ? "Use dark theme" : "Use light theme"}
            onClick={() => setLight(!light)}
          >
            {light ? <Moon size={19} /> : <Sun size={19} />}
          </button>
          <button className="primary" onClick={newCase}>
            <Plus size={17} />
            New case
          </button>
        </div>
      </header>
      <div className="workspace" data-open={railOpen}>
        {railOpen && (
          <button
            className="veil"
            aria-label="Dismiss sidebar"
            onClick={() => setRailOpen(false)}
          />
        )}
        <Rail s={s} close={() => setRailOpen(false)} />
        <main className="channel">
          {onFiles ? (
            <CaseFiles
              reports={reports}
              query={fileQuery}
              clear={() => setFileQuery("")}
              detailPending={directPending || archiveBusy}
              archiveBusy={archiveBusy}
              archiveError={archiveError}
              loadOlder={
                cursor !== null || archiveError
                  ? () => void loadArchive(cursor ?? undefined)
                  : undefined
              }
              play={(episode) => {
                replay({ e: episode, start: now });
                location.hash = "live";
                window.scrollTo(0, 0);
              }}
            />
          ) : (
            <>
              <div className="hero" id="live">
                {player}
                <Chat
                  station={s}
                  messages={chat}
                  offline={!chatConnected}
                  viewers={s.viewerCount}
                  episode={s.episode}
                />
              </div>
              <div className="info">
                <div className="about">
                  <h1>{label(e)}</h1>
                  <div className="byline">
                    <b>Davy Jones</b>
                    <span>Case {e.id.slice(0, 6)}</span>
                    <span>
                      {e.origin === "sample"
                        ? "Sample case"
                        : "Wikipedia research"}
                      {editorial?.format
                        ? " · " + formatLabel(editorial.format)
                        : ""}
                    </span>
                  </div>
                </div>
                <div className="case-actions">
                  {!offline && s.viewerCount !== undefined && (
                    <span className="audience">
                      <Users size={16} />
                      {s.viewerCount}{" "}
                      {s.viewerCount === 1 ? "viewer" : "viewers"}
                    </span>
                  )}
                  {local && (
                    <button className="primary" onClick={showLive}>
                      <ArrowLeft size={16} />
                      Return to live
                    </button>
                  )}
                  <button onClick={open}>
                    <BookOpen size={16} />
                    Sources ({e.evidence?.length ?? 0})
                  </button>
                  {!ident && (
                    <a className="read-file" href={caseFileHref(e.id)}>
                      Read case file
                    </a>
                  )}
                </div>
              </div>
              <Archive
                cases={results}
                query={query.trim()}
                clear={() => setQuery("")}
                disabled={ident}
                play={(episode) => {
                  replay({ e: episode, start: now });
                  window.scrollTo(0, 0);
                }}
              />
            </>
          )}
        </main>
      </div>
      {drawer && <Sources e={drawer} close={() => inspect(undefined)} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  route === "/admin" ? (
    <Admin />
  ) : route === "/join" ? (
    <AudiencePage />
  ) : (
    <App />
  ),
);
