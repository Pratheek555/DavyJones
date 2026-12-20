import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  FileText,
  Layers,
  Lock,
  Pause,
  Play,
  Radio,
  SkipForward,
  Sparkles,
  Square,
  Tv,
} from "lucide-react";
import { Art } from "./topics";
import {
  post,
  type ProviderHealth,
  type QueueItem,
  type Snapshot,
} from "./playback";
import {
  ACTIVE_QUEUE_STATES,
  PIPELINE_STAGES,
  SHOT_SHORT,
  episodeDuration,
  formatClock,
  formatLabel,
  getCueBeatInfo,
  normalizeEditorial,
  pipelineStageIndex,
  resolveQueueEditorial,
  safeLabel,
  scoreMeta,
  type NormalizedEditorial,
  type ShotKind,
} from "./editorial";

type QueueFilter = "active" | "pipeline" | "ready" | "pitches" | "archive";

const STAGE_LABEL: Record<string, string> = {
  proposed: "Proposed",
  researching: "Researching",
  writing: "Writing",
  validating: "Validating",
  synthesizing: "Synthesizing",
  ready: "Ready",
  playing: "On air",
  archived: "Archived",
  failed: "Failed",
  rejected: "Rejected",
};

const IN_PROGRESS_STAGES = new Set([
  "researching",
  "writing",
  "validating",
  "synthesizing",
]);

function ScoreBadge({
  score,
  compact = false,
}: {
  score: number | undefined;
  compact?: boolean;
}) {
  const meta = scoreMeta(score);
  if (compact) {
    return (
      <span
        className={`score-pill tier-${meta.tier}`}
        title={meta.raw !== undefined ? `Raw score: ${meta.raw}` : "No score"}
      >
        {meta.display}
      </span>
    );
  }
  return (
    <div
      className={`score-meter tier-${meta.tier}`}
      title={meta.raw !== undefined ? `Raw score: ${meta.raw}` : "No score"}
    >
      <div className="score-meter-top">
        <strong>{meta.display}</strong>
        <span>{meta.label}</span>
      </div>
      <div className="score-bar" aria-hidden="true">
        <i style={{ width: `${meta.percent}%` }} />
      </div>
    </div>
  );
}

function EditorialBlock({
  editorial,
  emptyText,
  sourceNote,
}: {
  editorial: NormalizedEditorial | undefined;
  emptyText: string;
  sourceNote?: string;
}) {
  if (!editorial) {
    return (
      <div className="ed-empty">
        <FileText size={15} />
        <span>{emptyText}</span>
      </div>
    );
  }
  return (
    <div className="ed-body">
      <div className="ed-metrics">
        <ScoreBadge score={editorial.score} />
        <div className="ed-tags">
          {editorial.format ? (
            <span className="tag tag-format">
              {formatLabel(editorial.format)}
            </span>
          ) : (
            <span className="tag tag-muted">Format unspecified</span>
          )}
          <span className="tag tag-muted">
            {editorial.pitches.length}{" "}
            {editorial.pitches.length === 1 ? "pitch" : "pitches"}
          </span>
          {sourceNote && <span className="tag tag-muted">{sourceNote}</span>}
        </div>
      </div>
      {editorial.reason ? (
        <p className="ed-reason">{editorial.reason}</p>
      ) : (
        <p className="ed-reason ed-muted">No editorial rationale recorded.</p>
      )}
      {editorial.pitches.length > 0 ? (
        <ol className="pitch-list">
          {editorial.pitches.map((pitch, idx) => (
            <li key={idx}>
              <span className="pitch-num">{idx + 1}</span>
              <span>{pitch}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="ed-subempty">No pitch options recorded.</div>
      )}
    </div>
  );
}

function PipelineTrack({ state }: { state: string }) {
  const idx = pipelineStageIndex(state);
  if (idx < 0) return null;
  return (
    <div className="item-pipeline" aria-label={`Pipeline stage: ${state}`}>
      {PIPELINE_STAGES.map((stage, i) => {
        const done = i < idx || state === "ready";
        const current = i === idx && state !== "ready";
        return (
          <span
            key={stage}
            className={
              "pipe-step" +
              (done ? " done" : "") +
              (current ? " current" : "")
            }
            title={STAGE_LABEL[stage]}
          >
            <i />
            <b>{STAGE_LABEL[stage]}</b>
          </span>
        );
      })}
    </div>
  );
}

export function Producer({
  s,
  now,
  offline,
}: {
  s: Snapshot;
  now: number;
  offline: boolean;
}) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [busyAction, setBusyAction] = useState<string>("");
  const [health, setHealth] = useState<ProviderHealth | null>(null);
  const [healthErr, setHealthErr] = useState(false);
  const [filter, setFilter] = useState<QueueFilter>("active");

  useEffect(() => {
    let active = true;
    fetch("/api/providers")
      .then((r) => {
        if (!r.ok) throw new Error("Providers unavailable");
        return r.json();
      })
      .then((data) => {
        if (!active) return;
        setHealth(data && typeof data === "object" ? data : {});
        setHealthErr(false);
      })
      .catch(() => {
        if (!active) return;
        setHealthErr(true);
      });
    return () => {
      active = false;
    };
  }, [s.sequence]);

  const act = (action: string, id?: string) => {
    const tag = id ? `${action}:${id}` : action;
    setBusyAction(tag);
    return post("producer", { action, id }, key)
      .then(() => setErr(""))
      .catch((e) => setErr((e as Error).message))
      .finally(() => setBusyAction(""));
  };

  const queue = Array.isArray(s.queue) ? s.queue : [];
  const nextList = Array.isArray(s.next) ? s.next : [];
  const historyList = Array.isArray(s.history) ? s.history : [];
  const episode = s.episode;
  const cues = episode?.cues ?? [];
  const epDur = Math.max(1, episodeDuration(episode));
  const elapsed = Math.max(
    0,
    s.heldMs ?? now - (s.startedAtMs ?? now),
  );
  const currentCue =
    cues.findLast((cue) => cue.startMs <= elapsed) ?? cues[0];
  const beat = getCueBeatInfo(episode, currentCue);
  const currentEditorial = normalizeEditorial(episode?.editorial);

  const stageCounts: Record<string, number> = {};
  for (const item of queue) {
    stageCounts[item.state] = (stageCounts[item.state] ?? 0) + 1;
  }

  const activeItems = queue.filter((q) => ACTIVE_QUEUE_STATES.has(q.state));
  const pipelineCount = queue.filter((q) =>
    ["proposed", "researching", "writing", "validating", "synthesizing"].includes(
      q.state,
    ),
  ).length;
  const readyCount = stageCounts.ready ?? 0;
  const issueCount =
    (stageCounts.failed ?? 0) +
    (stageCounts.rejected ?? 0) +
    (stageCounts.archived ?? 0);
  const pitchItems = queue.filter(
    (q) =>
      ACTIVE_QUEUE_STATES.has(q.state) &&
      !!resolveQueueEditorial(q, s).editorial?.pitches.length,
  );
  const activeCount = queue.filter(
    (q) => !["archived", "failed", "rejected", "playing"].includes(q.state),
  ).length;

  const visibleItems: QueueItem[] = (() => {
    switch (filter) {
      case "pipeline":
        return activeItems.filter((q) => q.state !== "ready");
      case "ready":
        return activeItems.filter((q) => q.state === "ready");
      case "pitches":
        return pitchItems;
      case "archive":
        return queue.filter((q) =>
          ["playing", "failed", "rejected", "archived"].includes(q.state),
        );
      case "active":
      default:
        return activeItems;
    }
  })();

  const sortedVisible = [...visibleItems].sort((a, b) => {
    const order = (state: string) => {
      if (state === "playing") return 0;
      if (state === "ready") return 1;
      if (IN_PROGRESS_STAGES.has(state)) return 2;
      if (state === "proposed") return 3;
      if (state === "failed") return 4;
      if (state === "rejected") return 5;
      return 6;
    };
    return order(a.state) - order(b.state) || (b.votes ?? 0) - (a.votes ?? 0);
  });

  const scoredQueue = queue
    .map((q) => resolveQueueEditorial(q, s).editorial?.score)
    .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const avgQueuePct = scoredQueue.length
    ? scoredQueue.reduce((sum, n) => sum + scoreMeta(n).percent, 0) /
      scoredQueue.length
    : undefined;
  const avgQueueDisplay =
    avgQueuePct !== undefined ? `${Math.round(avgQueuePct)}/100` : "—";

  const shotOrder: ShotKind[] = [
    "studio",
    "board",
    "reveal",
    "cutaway",
    "skeptic",
    "verdict",
  ];

  const statusText = offline
    ? "Reconnecting"
    : s.state === "playing"
      ? "On air"
      : s.state;

  const wikiStatus = s.health?.wikipedia ?? "unknown";
  const feedStatus = s.health?.feed ?? "unknown";
  const recentEdits = s.health?.recentEdits;
  const unavailableSamples = s.health?.sampleEvidenceUnavailable;
  const calls = typeof health?.calls === "number" ? health.calls : undefined;
  const limit = typeof health?.limit === "number" ? health.limit : undefined;
  const budgetPct =
    calls !== undefined && limit !== undefined && limit > 0
      ? Math.min(100, (calls / limit) * 100)
      : 0;

  return (
    <div className="prod-shell">
      <header className="prod-header">
        <div className="wrap row prod-header-inner">
          <div className="prod-brand">
            <div className="logo">
              <img src="/pin.svg" alt="" />
              DAVY <b>JONES</b>
            </div>
            <div className="prod-title-block">
              <span className="eyebrow">
                <Radio size={15} /> Newsroom
              </span>
              <h1>Producer desk</h1>
            </div>
          </div>
          <div className="prod-header-right">
            <span className={`prod-live-pill state-${offline ? "offline" : s.state}`}>
              <i />
              {statusText}
            </span>
            <span className="prod-seq">SEQ #{s.sequence ?? 0}</span>
            <time className="prod-clock">
              {new Date(now).toLocaleTimeString("en-GB")}
            </time>
            <a className="prod-channel-link" href="/admin">Agent desk</a>
            <a className="prod-channel-link" href="/">
              <ArrowLeft size={16} /> View channel
            </a>
          </div>
        </div>
      </header>

      <main className="wrap producer">
        <section className="prod-auth-bar">
          <div className="prod-auth-field">
            <Lock size={16} />
            <input
              type="password"
              aria-label="Producer secret"
              placeholder="Producer secret"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </div>
          <div className="prod-transport" role="group" aria-label="Broadcast controls">
            {(
              [
                ["opener", Radio],
                ["skip", SkipForward],
                ["hold", Pause],
                ["resume", Play],
                ["standby", Square],
              ] as const
            ).map(([action, Icon]) => {
              const isCurrent =
                (action === "hold" && s.state === "held") ||
                (action === "resume" && s.state === "playing") ||
                (action === "standby" && s.state === "standby");
              return (
                <button
                  key={action}
                  className={
                    "prod-btn" +
                    (isCurrent ? " is-active" : "") +
                    (action === "standby" ? " is-warn" : "")
                  }
                  disabled={busyAction === action}
                  onClick={() => act(action)}
                >
                  <Icon size={15} />
                  {action}
                </button>
              );
            })}
          </div>
        </section>

        <p
          role="alert"
          className={"prod-alert" + (err || s.lastError ? " has-error" : "")}
        >
          {err || s.lastError ? (
            <>
              <AlertTriangle size={16} />
              <span>{err || s.lastError}</span>
            </>
          ) : null}
        </p>

        <div className="prod-top-grid">
          <section className="prod-card prod-monitor">
            <div className="prod-card-head">
              <div>
                <span className="eyebrow">
                  <Tv size={14} /> On air · Case {(episode?.id ?? "—").slice(0, 8)}
                </span>
                <h2>{safeLabel(episode)}</h2>
                <p className="prod-sub">
                  {episode?.origin === "sample" ? "Sample case" : "Researched case"}{" "}
                  · Writer: {episode?.writer ?? "unknown"} ·{" "}
                  {(episode?.evidence ?? []).length} evidence links ·{" "}
                  {cues.length} {cues.length === 1 ? "beat" : "beats"}
                </p>
              </div>
              <div className="prod-state-tag">{s.state}</div>
            </div>

            <div className="prod-timeline-box">
              <div className="prod-timeline-head">
                <span>
                  {currentCue ? (
                    <>
                      <b>{SHOT_SHORT[currentCue.shot] ?? currentCue.shot}</b>
                      {beat.shotTotal > 1
                        ? ` ${beat.shotIndex}/${beat.shotTotal}`
                        : ""}{" "}
                      · Beat {beat.cueIndex + 1}/{Math.max(1, beat.totalCues)} ·{" "}
                      {currentCue.speaker}
                    </>
                  ) : (
                    "No active cue"
                  )}
                </span>
                <span className="mono">
                  {formatClock(elapsed)} / {formatClock(episodeDuration(episode))}
                </span>
              </div>
              <div className="prod-cue-track">
                <div
                  className="prod-cue-fill"
                  style={{
                    width: cues.length
                      ? `${Math.min(100, (elapsed / epDur) * 100)}%`
                      : "0%",
                  }}
                />
                {cues.map((cue, idx) => {
                  const left = Math.min(100, (cue.startMs / epDur) * 100);
                  const width = Math.max(1, (cue.durationMs / epDur) * 100);
                  const isCurr = currentCue?.id === cue.id;
                  return (
                    <span
                      key={cue.id}
                      className={
                        `prod-cue-seg shot-${cue.shot}` +
                        (isCurr ? " current" : "")
                      }
                      style={{ left: `${left}%`, width: `${width}%` }}
                      title={`#${idx + 1} ${SHOT_SHORT[cue.shot]} (${cue.speaker}): ${cue.text}`}
                    />
                  );
                })}
              </div>
              {currentCue?.text && (
                <p className="prod-cue-caption">“{currentCue.text}”</p>
              )}
              <div className="prod-beat-chips">
                {shotOrder
                  .filter((shot) => (beat.shotCounts[shot] ?? 0) > 0)
                  .map((shot) => (
                    <span
                      key={shot}
                      className={
                        "beat-chip" +
                        (currentCue?.shot === shot ? " current" : "")
                      }
                    >
                      {SHOT_SHORT[shot]} ×{beat.shotCounts[shot]}
                    </span>
                  ))}
              </div>
            </div>

            <div className="prod-ed-section">
              <div className="prod-mini-head">
                <Sparkles size={15} /> On-air editorial quality
              </div>
              <EditorialBlock
                editorial={currentEditorial}
                emptyText="No editorial score or pitch brief attached to the current episode."
              />
            </div>
          </section>

          <section className="prod-card prod-next-card">
            <div className="prod-card-head compact">
              <div>
                <span className="eyebrow">
                  <Clock3 size={14} /> Rotation deck
                </span>
                <h3>Up next</h3>
              </div>
              <span className="mono-count">{nextList.length}</span>
            </div>
            {!nextList.length ? (
              <div className="ed-empty">
                No upcoming cases queued yet. Rotation will replenish automatically.
              </div>
            ) : (
              <div className="prod-next-list">
                {nextList.map((ep, idx) => {
                  const ed = normalizeEditorial(ep.editorial);
                  return (
                    <article className="prod-next-item" key={`${ep.id}-${idx}`}>
                      <div className="thumb">
                        <Art name={ep.topics?.[0] ?? ""} />
                      </div>
                      <div className="prod-next-body">
                        <small>
                          Case {(ep.id ?? "—").slice(0, 6)} · {ep.origin ?? "case"} ·{" "}
                          {(ep.cues ?? []).length} beats
                        </small>
                        <b>{safeLabel(ep)}</b>
                        <div className="prod-next-tags">
                          <span className="tag tag-muted">
                            {ep.writer ?? "unknown"}
                          </span>
                          {ed?.format && (
                            <span className="tag tag-format">
                              {formatLabel(ed.format)}
                            </span>
                          )}
                          {ed?.score !== undefined && (
                            <ScoreBadge score={ed.score} compact />
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="prod-quality-summary">
              <div className="prod-mini-head">
                <Activity size={15} /> Queue quality snapshot
              </div>
              <div className="prod-stat-row">
                <div>
                  <small>Active</small>
                  <strong>{activeCount}</strong>
                </div>
                <div>
                  <small>In flight</small>
                  <strong>{pipelineCount}</strong>
                </div>
                <div>
                  <small>Avg score</small>
                  <strong>{avgQueueDisplay}</strong>
                </div>
                <div>
                  <small>With pitches</small>
                  <strong>{pitchItems.length}</strong>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="prod-card prod-pipeline-card">
          <div className="prod-card-head compact">
            <div>
              <span className="eyebrow">
                <Layers size={14} /> Live pipeline
              </span>
              <h3>
                Queue ({activeCount})
              </h3>
            </div>
            <div className="prod-filter-tabs" role="tablist" aria-label="Filter queue">
              {(
                [
                  ["active", `All active (${activeItems.length})`],
                  ["pipeline", `In pipeline (${pipelineCount})`],
                  ["ready", `Ready (${readyCount})`],
                  ["pitches", `Pitch review (${pitchItems.length})`],
                  [
                    "archive",
                    `On air / Issues (${(stageCounts.playing ?? 0) + issueCount})`,
                  ],
                ] as const
              ).map(([id, text]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={filter === id}
                  className={"filter-tab" + (filter === id ? " is-active" : "")}
                  onClick={() => setFilter(id)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="pipeline-funnel" aria-label="Pipeline stage counts">
            {PIPELINE_STAGES.map((stage) => {
              const count = stageCounts[stage] ?? 0;
              const activeStage = count > 0 && IN_PROGRESS_STAGES.has(stage);
              return (
                <div
                  key={stage}
                  className={
                    `funnel-stage stage-${stage}` +
                    (count > 0 ? " has-items" : "") +
                    (activeStage ? " is-running" : "")
                  }
                >
                  <span>{STAGE_LABEL[stage]}</span>
                  <strong>{count}</strong>
                </div>
              );
            })}
          </div>

          <div className="queue-dossier-list">
            {!sortedVisible.length ? (
              <div className="prod-empty-panel">
                <CheckCircle2 size={20} />
                <div>
                  <strong>Nothing in this lane</strong>
                  <p>
                    {filter === "pitches"
                      ? "No active queue items currently carry pitch candidates."
                      : filter === "pipeline"
                        ? "No episodes are currently researching, writing, validating, or synthesizing."
                        : filter === "ready"
                          ? "No episodes are waiting in Ready. Station will use sample rotation."
                          : "Queue items will appear here live as viewers submit topics or the feed suggests pairs."}
                  </p>
                </div>
              </div>
            ) : (
              sortedVisible.map((q) => {
                const { editorial, source } = resolveQueueEditorial(q, s);
                const canReject = ACTIVE_QUEUE_STATES.has(q.state);
                const isRunning = IN_PROGRESS_STAGES.has(q.state);
                return (
                  <article
                    key={q.id}
                    className={
                      `dossier state-${q.state}` +
                      (isRunning ? " is-running" : "")
                    }
                  >
                    <div className="dossier-head">
                      <div className="dossier-title">
                        <div className="dossier-badges">
                          <span className={`state-pill state-${q.state}`}>
                            <i />
                            {STAGE_LABEL[q.state] ?? q.state}
                          </span>
                          <span className="mono-id">
                            {(q.id ?? "—").slice(0, 8)}
                          </span>
                          <span className="vote-pill">
                            {q.votes ?? 0} {q.votes === 1 ? "vote" : "votes"}
                          </span>
                        </div>
                        <h4>{safeLabel(q)}</h4>
                      </div>
                      {canReject && (
                        <button
                          className="reject-btn"
                          disabled={busyAction === `reject:${q.id}`}
                          onClick={() => act("reject", q.id)}
                        >
                          Reject
                        </button>
                      )}
                    </div>

                    {ACTIVE_QUEUE_STATES.has(q.state) && (
                      <PipelineTrack state={q.state} />
                    )}

                    {q.error && (
                      <div className="dossier-error">
                        <AlertTriangle size={14} />
                        <span>{q.error}</span>
                      </div>
                    )}

                    <EditorialBlock
                      editorial={editorial}
                      sourceNote={
                        source === "episode" ? "From episode" : undefined
                      }
                      emptyText={
                        isRunning || q.state === "proposed"
                          ? "Awaiting editorial scoring & pitch review."
                          : "No editorial review attached."
                      }
                    />
                  </article>
                );
              })
            )}
          </div>
        </section>

        <div className="prod-bottom-grid">
          <section className="prod-card">
            <div className="prod-card-head compact">
              <div>
                <span className="eyebrow">
                  <Activity size={14} /> Telemetry
                </span>
                <h3>Sources &amp; providers</h3>
              </div>
              {healthErr && (
                <span className="tag tag-warn">Providers fetch failed</span>
              )}
            </div>
            <div className="telemetry-grid">
              <div className="tele-tile">
                <small>Wikipedia</small>
                <strong className={wikiStatus === "enabled" ? "ok" : ""}>
                  {wikiStatus}
                </strong>
              </div>
              <div className="tele-tile">
                <small>Edit feed</small>
                <strong>{feedStatus}</strong>
              </div>
              <div className="tele-tile">
                <small>Recent edits</small>
                <strong>{recentEdits ?? "—"}</strong>
              </div>
              <div className="tele-tile">
                <small>Sample gaps</small>
                <strong
                  className={
                    typeof unavailableSamples === "number" &&
                    unavailableSamples > 0
                      ? "warn"
                      : ""
                  }
                >
                  {unavailableSamples ?? "—"}
                </strong>
              </div>
              <div className="tele-tile">
                <small>Writer</small>
                <strong className={health?.writer ? "ok" : ""}>
                  {health ? (health.writer ? "ready" : "off") : "—"}
                </strong>
              </div>
              <div className="tele-tile">
                <small>Voice</small>
                <strong className={health?.voice ? "ok" : ""}>
                  {health ? (health.voice ? "ready" : "off") : "—"}
                </strong>
              </div>
              <div className="tele-tile">
                <small>Avatar</small>
                <strong className={health?.avatar ? "ok" : ""}>
                  {health ? (health.avatar ? "ready" : "off") : "—"}
                </strong>
              </div>
              <div className="tele-tile">
                <small>Studio lease</small>
                <strong className={health?.studio ? "ok" : ""}>
                  {health ? (health.studio ? "active" : "idle") : "—"}
                </strong>
              </div>
            </div>
            <div className="budget-box">
              <div className="budget-top">
                <small>Paid API budget</small>
                <span className="mono">
                  {calls !== undefined && limit !== undefined
                    ? `${calls} / ${limit} calls`
                    : "Unavailable"}
                </span>
              </div>
              <div className="score-bar" aria-hidden="true">
                <i style={{ width: `${budgetPct}%` }} />
              </div>
            </div>
            <details className="raw-debug">
              <summary>Raw health JSON</summary>
              <pre>{JSON.stringify({ ...s.health, ...(health ?? {}) }, null, 2)}</pre>
            </details>
          </section>

          <section className="prod-card">
            <div className="prod-card-head compact">
              <div>
                <span className="eyebrow">
                  <FileText size={14} /> Log
                </span>
                <h3>Recent broadcast history</h3>
              </div>
              <span className="mono-count">{historyList.length}</span>
            </div>
            {!historyList.length ? (
              <div className="ed-empty">
                No completed episodes recorded yet in this session.
              </div>
            ) : (
              <div className="history-list">
                {historyList.slice(0, 8).map((ep, idx) => {
                  const ed = normalizeEditorial(ep.editorial);
                  return (
                    <div className="history-row" key={`${ep.id}-${idx}`}>
                      <div className="history-main">
                        <b>{safeLabel(ep)}</b>
                        <small>
                          Case {(ep.id ?? "—").slice(0, 6)} · {ep.origin ?? "case"} ·{" "}
                          {ep.writer ?? "unknown"} · {(ep.cues ?? []).length} beats
                        </small>
                      </div>
                      <div className="history-meta">
                        {ed?.format && (
                          <span className="tag tag-format">
                            {formatLabel(ed.format)}
                          </span>
                        )}
                        <ScoreBadge score={ed?.score} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
