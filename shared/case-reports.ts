import type { Episode } from "./types.js";
import { diplomacyCases } from "./diplomacy-cases.js";
import { israelCases } from "./israel-cases.js";
import { politicsCases } from "./politics-cases.js";
import { religionCases } from "./religion-cases.js";

export type CaseReport = {
  id: string;
  topics: [string, string];
  title: string;
  category: string;
  summary: string;
  theory: string;
  sections: { heading: string; text: string; sources: number[] }[];
  sources: { title: string; url: string }[];
  related: string[];
  episode?: Episode;
};

const editorialReports = [
  ...israelCases,
  ...diplomacyCases,
  ...politicsCases,
  ...religionCases,
];

export const caseFileHref = (id: string) =>
  "#case-files/" + encodeURIComponent(id);

export function buildCaseReports(episodes: Episode[]): CaseReport[] {
  const seen = new Set(editorialReports.map(({ id }) => id));
  const broadcasts: CaseReport[] = [];
  for (const episode of episodes) {
    if (episode.id === "ident" || seen.has(episode.id)) continue;
    seen.add(episode.id);
    const { evidence, topics, cues } = episode;
    const [left, right] = topics;
    const first = evidence[0];
    const second = evidence[1];
    const sharedPage =
      evidence.length === 2 &&
      first.from !== second.from &&
      first.to === second.to;
    const summary = sharedPage
      ? `The recorded Wikipedia revisions for ${first.from} and ${second.from} both point to ${first.to}, the starting point for the show’s fictional theory.`
      : first
        ? `Starting with a link from ${first.from} to ${first.to}, the broadcast follows a Wikipedia trail connecting ${left} and ${right}.`
        : `The broadcast pairs ${left} and ${right} for a fictional investigation. No link evidence is attached to the episode.`;
    const theory =
      cues.find(({ id }) => id === "theory") ??
      cues.find(({ kind, shot }) => kind === "fiction" && shot !== "verdict");
    const sections: CaseReport["sections"] = evidence.map((edge, index) => ({
      heading: `From ${edge.from} to ${edge.to}`,
      text:
        (edge.scope === "snapshot"
          ? "The sample records this link in a historical snapshot. Open the cited revision to inspect it."
          : edge.scope === "body"
            ? "The station found a link to the destination in the source article’s body."
            : "The station found the destination among the page’s links. The link may appear outside the main article text.") +
        (edge.excerpt ? ` Recorded excerpt: “${edge.excerpt}”` : ""),
      sources: [index + 1],
    }));
    sections.push({
      heading: "What the trail establishes",
      text: sharedPage
        ? `The two articles point to a shared subject, ${first.to}. That is the documented connection. The show invents the events in its theory.`
        : first
          ? "The cited revisions record the hyperlinks used in the episode. A hyperlink establishes that one page references another. The theory’s events and motives were invented for the broadcast."
          : "The broadcast is fictional and supplies no documentary sources for this pairing.",
      sources: evidence.map((_, index) => index + 1),
    });
    broadcasts.push({
      id: episode.id,
      topics,
      title: topics.join(" × "),
      category: "Broadcasts",
      summary,
      theory:
        theory?.text.replace(/^Our theory\?\s*/i, "") || "No theory recorded.",
      sections,
      sources: evidence.map((edge) => ({
        title: `${edge.from} → ${edge.to} · Wikipedia revision ${edge.revisionId}`,
        url: edge.sourceUrl,
      })),
      related: [],
      episode,
    });
  }
  const byTopic = new Map<string, string[]>();
  const normalize = (topic: string) =>
    topic
      .toLowerCase()
      .replace(/[_\s]+/g, " ")
      .trim();
  for (const report of broadcasts) {
    for (const topic of report.topics.map(normalize)) {
      const list = byTopic.get(topic) ?? [];
      list.push(report.id);
      byTopic.set(topic, list);
    }
  }
  for (const report of broadcasts) {
    report.related = [
      ...new Set(
        report.topics.flatMap((topic) => byTopic.get(normalize(topic)) ?? []),
      ),
    ]
      .filter((id) => id !== report.id)
      .slice(0, 5);
  }
  return [...editorialReports, ...broadcasts];
}
