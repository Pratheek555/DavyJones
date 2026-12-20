import { useEffect, useState } from "react";
import {
  ArrowRight,
  Binoculars,
  BookOpen,
  Clapperboard,
  CircleHelp,
  Headphones,
  MessagesSquare,
  Newspaper,
  Pause,
  PenLine,
  Play,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AgentMessage } from "../shared/types";
import { StationBrand } from "./Audience";
import "./admin.css";

const agents = [
  ["Showrunner", Headphones, "#856014"],
  ["Scout", Binoculars, "#9d4126"],
  ["Researcher", BookOpen, "#23618a"],
  ["Editor", Newspaper, "#75519f"],
  ["Writer", PenLine, "#936110"],
  ["Skeptic", CircleHelp, "#4e6372"],
  ["Verifier", ShieldCheck, "#1e7560"],
  ["Director", Clapperboard, "#ab3450"],
] as const;

function AgentIcon({ name }: { name: string }) {
  const [, Icon, color] = agents.find(([role]) => role === name) ?? [
    "",
    MessagesSquare,
    "var(--ink)",
  ];
  return (
    <span className="agent-icon" style={{ color }}>
      <Icon size={19} />
    </span>
  );
}

type Feed = ReturnType<import("../server/station").Station["agentDesk"]> & {
  creative?: import("../server/creative").CreativeRuntimeStats;
};
const clock = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium" });
const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

function sourceOf({ message }: Pick<AgentMessage, "message">) {
  return message.startsWith("AI writers’ room · ")
    ? "AI writers’ room"
    : "Station workflow";
}

function AgentProfile({
  profile,
  follow,
}: {
  profile: Feed["agents"][number];
  follow: (id: string) => void;
}) {
  const { role, objective, memory, inbox } = profile;
  return (
    <section className="agent-profile" aria-label={role + " workspace"}>
      <div className="admin-route">
        <AgentIcon name={role} />
        <h2>{role}</h2>
      </div>
      <p>{objective}</p>
      <h3>Inbox · {inbox.length}</h3>
      {!inbox.length && <p>No pending assignments.</p>}
      {inbox.map((job) => (
        <button key={job.caseId} onClick={() => follow(job.caseId)}>
          <span className="admin-meta">
            {job.busy ? "Working" : "Queued"} · From {job.from} ·{" "}
            {clock.format(job.at)}
          </span>
          {job.message}
        </button>
      ))}
      <details>
        <summary>Memory · {memory.length}</summary>
        {!memory.length && <p>No decisions recorded yet.</p>}
        {memory.map((note, i) => (
          <button
            key={note.caseId + "-" + i}
            onClick={() => follow(note.caseId)}
          >
            <span className="admin-meta">
              {day.format(note.at)} · {clock.format(note.at)} ·{" "}
              {note.topics.join(" × ")}
            </span>
            {note.decision}
          </button>
        ))}
      </details>
    </section>
  );
}

function Handoffs({
  feed,
  thread,
  select,
}: {
  feed: Feed;
  thread: string;
  select: (id: string) => void;
}) {
  const [picked, pick] = useState<string>();
  const [example, showExample] = useState(false);
  useEffect(() => {
    showExample(false);
  }, [thread]);
  const ids = [
    ...new Set(feed.messages.flatMap((m) => (m.caseId ? [m.caseId] : []))),
  ];
  const focus = thread || ids[0];
  const demo = example ? feed.walkthrough : undefined;
  const steps =
    demo?.steps ?? feed.messages.filter((m) => m.caseId === focus).reverse();
  if (!focus && !demo) return null;
  const keys = steps.map((m, i) => ("id" in m ? String(m.id) : "example-" + i));
  const index =
    picked && keys.includes(picked)
      ? keys.indexOf(picked)
      : demo
        ? 0
        : steps.length - 1;
  const step = steps[index];
  const title = (id: string) => feed.cases[id] ?? "Case " + id.slice(0, 8);
  return (
    <section className="handoffs" aria-label="Case handoffs">
      <div className="flow-head">
        <div>
          <div className="admin-meta">
            {demo
              ? "Example only · Archived evidence"
              : thread
                ? "Following case"
                : "Latest case"}
          </div>
          <h2>{demo?.title ?? title(focus)}</h2>
        </div>
        <div className="flow-actions">
          {!demo && (
            <select
              aria-label="Follow a case"
              value={thread}
              onChange={(e) => {
                select(e.target.value);
                pick(undefined);
              }}
            >
              <option value="">Follow latest</option>
              {ids.map((id) => (
                <option key={id} value={id}>
                  {title(id)} · {id.slice(0, 8)}
                </option>
              ))}
            </select>
          )}
          {feed.walkthrough && (
            <button
              onClick={() => {
                showExample(!example);
                pick(undefined);
              }}
            >
              {demo ? "Back to activity" : "Walk through example"}
            </button>
          )}
        </div>
      </div>
      <div className="flow-track">
        {steps.map((m, i) => (
          <button
            key={keys[i]}
            aria-pressed={index === i}
            onClick={() => {
              if (!demo) select(focus);
              pick(keys[i]);
            }}
          >
            <AgentIcon name={m.from} />
            <span>
              <small>
                {i + 1} · {m.from}
              </small>
              <ArrowRight size={14} /> {m.to}
            </span>
          </button>
        ))}
      </div>
      {step ? (
        <div className="flow-detail">
          <div className="admin-meta">
            <span>
              {index + 1} / {steps.length} ·{" "}
              {demo
                ? "Example"
                : "at" in step && typeof step.at === "number"
                  ? sourceOf(step) + " · " + clock.format(step.at)
                  : ""}{" "}
              · {step.from} → {step.to}
            </span>
            <div>
              <button
                disabled={!index}
                onClick={() => {
                  if (!demo) select(focus);
                  pick(keys[index - 1]);
                }}
              >
                Previous
              </button>
              <button
                disabled={index === steps.length - 1}
                onClick={() => {
                  if (!demo) select(focus);
                  pick(keys[index + 1]);
                }}
              >
                Next
              </button>
            </div>
          </div>
          <p>{step.message.replace(/^AI writers’ room · /, "")}</p>
        </div>
      ) : (
        <p>
          This case has left the recent activity log. Choose another case above.
        </p>
      )}
    </section>
  );
}

export function Admin() {
  const [feed, setFeed] = useState<Feed>();
  const [status, setStatus] = useState("Connecting");
  const [paused, setPaused] = useState(false);
  const [agent, setAgent] = useState("");
  const [query, setQuery] = useState("");
  const [thread, setThread] = useState("");

  useEffect(() => {
    document.title = "Agent desk · Davy Jones";
    if (paused) return;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const res = await fetch("/api/admin/agents", {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if ([401, 403].includes(res.status)) {
          setFeed(undefined);
          setStatus("Access denied");
          return;
        }
        if (!res.ok) throw new Error();
        const data: Feed = await res.json();
        if (controller.signal.aborted) return;
        setFeed(data);
        setStatus("Live");
      } catch {
        if (controller.signal.aborted) return;
        setStatus("Reconnecting");
      }
      timer = window.setTimeout(refresh, 3000);
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [paused]);

  const messages = feed?.messages ?? [];
  const profile = feed?.agents.find((entry) => entry.role === agent);
  const includesAgent = (m: AgentMessage, name: string) =>
    !name || m.from === name || m.to === name;
  const search = query.trim().toLowerCase();
  const visible = messages.filter(
    (m) =>
      includesAgent(m, agent) &&
      (!thread || m.caseId === thread) &&
      [m.message, m.from, m.to, m.caseId].some((value) =>
        value?.toLowerCase().includes(search),
      ),
  );
  if (thread) visible.reverse();
  function followCase(id: string) {
    setThread(id);
    setAgent("");
    setQuery("");
  }
  function clearFilters() {
    setQuery("");
    setThread("");
    setAgent("");
  }
  return (
    <div className="admin">
      <header>
        <div className="wrap row">
          <StationBrand />
          <span className="admin-meta">
            <ShieldCheck size={16} /> Admin only
          </span>
        </div>
      </header>
      <main className="wrap">
        <div className="admin-title row">
          <h1>Agent desk</h1>
          <div className="admin-tools">
            <span
              role="status"
              className="admin-meta"
              data-live={!paused && status === "Live"}
            >
              <i />
              {paused ? "Paused" : status}
            </span>
            {feed && (
              <button
                onClick={() => {
                  setPaused(!paused);
                  if (paused) setStatus("Connecting");
                }}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}
                {paused ? "Resume" : "Pause"} feed
              </button>
            )}
          </div>
        </div>
        {feed && (
          <div className="admin-production admin-meta">
            <span>
              {!feed.liveResearch
                ? "Archive rotation · Live research off"
                : feed.retrySeconds
                  ? `Discovery retries in ${feed.retrySeconds}s`
                  : feed.ready >= feed.target
                    ? "Research buffer full"
                    : "Live research on"}
            </span>
            {feed.creative?.enabled && (
              <span>
                {feed.creative.local ? "Local CLI" : "Gateway"} ·{" "}
                {feed.creative.remainingRequests} of{" "}
                {feed.creative.requestLimit} calls available
              </span>
            )}
            <span>{feed.inProgress} in production</span>
            <span>
              {feed.ready} ready · Target {feed.target}
            </span>
          </div>
        )}
        {feed?.creative?.local && feed.creative.enabled && (
          <p className="admin-models">
            {Object.entries(feed.creative.models).map(([role, model]) => (
              <span key={role}>
                <b>{role}</b> {model}
                {feed.creative?.active
                  .filter((job) => job.role === role)
                  .map((job) => (
                    <button
                      key={job.caseId}
                      onClick={() => followCase(job.caseId)}
                    >
                      Working ·{" "}
                      {feed.cases[job.caseId] ?? job.caseId.slice(0, 8)}
                    </button>
                  ))}
              </span>
            ))}
          </p>
        )}
        {feed && <Handoffs feed={feed} thread={thread} select={followCase} />}
        <div className="admin-grid">
          <nav aria-label="Filter by agent">
            <div className="admin-meta">
              Agents <span>Inbox</span>
            </div>
            {["", ...agents.map(([name]) => name)].map((name) => (
              <button
                key={name}
                aria-pressed={agent === name}
                onClick={() => setAgent(name)}
              >
                <AgentIcon name={name} />
                {name || "All agents"}
                <span>
                  {feed?.agents
                    .filter((entry) => !name || entry.role === name)
                    .reduce((sum, entry) => sum + entry.inbox.length, 0) ?? 0}
                </span>
              </button>
            ))}
          </nav>
          <div className="agent-column">
            {profile && <AgentProfile profile={profile} follow={followCase} />}
            <section className="admin-log" aria-label="Agent messages">
              <div className="admin-bar">
                <h2>Messages</h2>
                <label>
                  <Search size={17} />
                  <input
                    type="search"
                    aria-label="Search messages and cases"
                    placeholder="Search messages and cases"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </div>
              <div className="admin-summary">
                <span>
                  {visible.length} shown ·{" "}
                  {thread ? "Oldest first" : "Newest first"}
                </span>
                {thread && (
                  <button onClick={() => setThread("")}>
                    Case {thread.slice(0, 8)} <X size={14} />
                  </button>
                )}
                {(query || agent || thread) && (
                  <button onClick={clearFilters}>Clear filters</button>
                )}
              </div>
              {!visible.length && (
                <p className="admin-empty">
                  {status === "Access denied"
                    ? "Reload to sign in as an administrator."
                    : !feed
                      ? "Waiting for the station…"
                      : !messages.length
                        ? "Waiting for the first agent handoff."
                        : "No messages match these filters."}
                </p>
              )}
              <ol>
                {visible.map((m) => (
                  <li key={m.id}>
                    <AgentIcon name={m.from} />
                    <div>
                      <div className="admin-route">
                        <strong>{m.from}</strong>{" "}
                        <ArrowRight aria-label="to" size={16} /> {m.to}
                      </div>
                      <span className="admin-meta">{sourceOf(m)}</span>
                      <p>{m.message.replace(/^AI writers’ room · /, "")}</p>
                      {m.caseId && (
                        <button
                          title={"Show conversation for " + m.caseId}
                          className="admin-case"
                          onClick={() => {
                            followCase(m.caseId ?? "");
                            document
                              .querySelector(".handoffs")
                              ?.scrollIntoView({ block: "start" });
                          }}
                        >
                          Case {m.caseId.slice(0, 8)}
                        </button>
                      )}
                    </div>
                    <time
                      dateTime={new Date(m.at).toISOString()}
                      title={new Date(m.at).toLocaleString()}
                    >
                      {clock.format(m.at)}
                      <br />
                      {day.format(m.at)}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
