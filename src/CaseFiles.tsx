import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Play, X } from "lucide-react";
import { caseFileHref, type CaseReport } from "../shared/case-reports";
import type { Episode } from "../shared/types";
import "./case-files.css";

type CaseFilesProps = {
  reports: CaseReport[];
  play: (episode: Episode) => void;
  query: string;
  clear: () => void;
  detailPending: boolean;
  archiveBusy: boolean;
  archiveError: boolean;
  loadOlder?: () => void;
};

function matchesReport(report: CaseReport, search: string) {
  return (
    !search ||
    [
      report.title,
      report.category,
      ...report.topics,
      report.summary,
      report.theory,
      ...report.sections.map(({ text }) => text),
      ...report.sources.map(({ title }) => title),
    ].some((text) => text.toLowerCase().includes(search))
  );
}

function fileLabel(file: CaseReport) {
  if (!file.episode) return file.category;
  return [
    file.episode.caseFileStatus === "ready"
      ? "Upcoming broadcast"
      : file.category,
    "Fictional satire",
  ].join(" · ");
}

export function CaseFiles({
  reports,
  play,
  query,
  clear,
  detailPending,
  archiveBusy,
  archiveError,
  loadOlder,
}: CaseFilesProps) {
  const [hash, setHash] = useState(location.hash);
  const [category, setCategory] = useState("");
  const page = useRef<HTMLElement>(null);

  useEffect(() => {
    const navigate = () => setHash(location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useLayoutEffect(() => {
    page.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [hash]);

  const report = reports.find((file) => hash === caseFileHref(file.id));
  const search = query.trim().toLowerCase();
  const categories = [...new Set(reports.map((file) => file.category))];
  const results = reports.filter(
    (file) =>
      (!category || category === file.category) && matchesReport(file, search),
  );

  return (
    <section
      className="case-files"
      ref={page}
      tabIndex={-1}
      aria-labelledby="file-title"
    >
      {hash.startsWith("#case-files/") ? (
        <>
          <div className="row file-toolbar">
            <a href="#case-files">
              <ArrowLeft size={16} />
              Case Files
            </a>
            {report?.episode && report.episode.caseFileStatus !== "ready" && (
              <button className="primary" onClick={() => play(report.episode!)}>
                <Play size={14} fill="currentColor" />
                Replay
              </button>
            )}
          </div>
          {report ? (
            <Reader report={report} reports={reports} />
          ) : (
            <h1 id="file-title">
              {detailPending
                ? "Loading case file…"
                : "This case file is unavailable."}
            </h1>
          )}
        </>
      ) : (
        <>
          <div className="row file-toolbar">
            <h1 id="file-title">Case Files</h1>
            <span role="status">
              {results.length} {results.length === 1 ? "file" : "files"}
            </span>
          </div>
          <div
            className="file-filters"
            role="group"
            aria-label="Filter by category"
          >
            {["", ...categories].map((item) => (
              <button
                key={item}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item || "All"}
              </button>
            ))}
          </div>
          {search && (
            <button
              className="file-query"
              onClick={clear}
              aria-label="Clear search"
            >
              Results for “{query.trim()}” <X size={16} />
            </button>
          )}
          {!results.length && (
            <div className="no-results">
              No matching case files.{" "}
              <button
                onClick={() => {
                  clear();
                  setCategory("");
                }}
              >
                Show all files
              </button>
            </div>
          )}
          <div className="file-grid">
            {results.map((file) => (
              <a
                key={file.id}
                href={caseFileHref(file.id)}
                className="file-card"
              >
                <span className="file-category">{fileLabel(file)}</span>
                <h2>{file.title}</h2>
                <p>{file.summary}</p>
                <span className="file-meta">
                  {file.sources.length}{" "}
                  {file.sources.length === 1 ? "source" : "sources"}
                  {!!file.related.length &&
                    " · " + file.related.length + " related"}
                  <ArrowRight size={16} />
                </span>
              </a>
            ))}
          </div>
          {(archiveBusy || loadOlder) && (
            <div className="file-pagination">
              {archiveError && (
                <p role="status">The broadcast archive could not be loaded.</p>
              )}
              <button disabled={archiveBusy} onClick={loadOlder}>
                {archiveBusy
                  ? "Loading broadcasts…"
                  : archiveError
                    ? "Retry archive"
                    : "Load older broadcasts"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Reader({
  report,
  reports,
}: {
  report: CaseReport;
  reports: CaseReport[];
}) {
  const related = report.related
    .map((id) => reports.find((file) => file.id === id))
    .filter((file) => file !== undefined);
  return (
    <div className="file-reader">
      <article>
        <div className="file-category">{fileLabel(report)}</div>
        <h1 id="file-title">{report.title}</h1>
        <p className="file-summary">{report.summary}</p>
        <div className="file-question">
          <h2>{report.episode ? "The fictional theory" : "The question"}</h2>
          <p>{report.theory}</p>
        </div>
        {report.sections.map((section, index) => (
          <section key={index}>
            <h2>{section.heading}</h2>
            <p>
              {section.text}
              {section.sources.map((number) => {
                const source = report.sources[number - 1];
                return (
                  source && (
                    <a
                      className="file-citation"
                      href={source.url}
                      key={number}
                      target="_blank"
                      rel="noreferrer"
                      title={source.title}
                      aria-label={`Source ${number}, ${source.title}`}
                    >
                      [{number}]
                    </a>
                  )
                );
              })}
            </p>
          </section>
        ))}
      </article>
      <div className="file-notes">
        <section>
          <h2>Sources</h2>
          {!report.sources.length && <p>No sources recorded for this file.</p>}
          {report.sources.map((source, index) => (
            <a href={source.url} key={index} target="_blank" rel="noreferrer">
              <span>[{index + 1}]</span>
              <span>{source.title}</span>
              <ExternalLink size={14} />
            </a>
          ))}
          {report.episode && (
            <p>
              Wikipedia contributors ·{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
            </p>
          )}
        </section>
        {related.length > 0 && (
          <section>
            <h2>Related case files</h2>
            {related.map((file) => (
              <a key={file.id} href={caseFileHref(file.id)}>
                <span>
                  {file.title}
                  {file.episode && " · Fictional satire"}
                </span>
                <ArrowRight size={16} />
              </a>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
