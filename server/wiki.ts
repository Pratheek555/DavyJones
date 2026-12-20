import type { Evidence, Episode } from "../shared/types.js";

export const safeTopics = [
  "Formula One",
  "Coffee",
  "Penguin",
  "Volcano",
  "Chocolate",
  "Ice cream",
  "Chess",
  "Pizza",
  "Banana",
  "Origami",
  "Bicycle",
  "Owl",
  "Glass",
  "Coral reef",
  "Kite",
  "Accordion",
  "Paper",
  "Lighthouse",
  "Orchid",
  "Tea",
  "Violin",
  "Bread",
  "Maple syrup",
  "Honey bee",
  "Hummingbird",
  "Ceramics",
  "Telescope",
  "Sundial",
  "Steam engine",
  "Waterfall",
  "Bonsai",
  "Typewriter",
  "Pineapple",
  "Jigsaw puzzle",
];

export function titleKey(title: string) {
  return title
    .normalize("NFKC")
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
}

export function safeTitle(title: string) {
  return (
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'’()&–-]{0,99}$/u.test(title) &&
    !/\b(?:ignore|instructions?|prompts?|execute|system|assassination|bombing|president|politics|medication|vaccine|murder|suicide|massacre|shooting|terrorism|sexual|abuse|genocide|war|election|cancer|disease|pandemic|terrorist|pornography)\b/i.test(
      title,
    )
  );
}

function bridge(title: string) {
  return (
    safeTitle(title) &&
    !/^(?:list of|index of|outline of|category|wiki|\d)|\b(?:identifier|authority control|disambiguation|doi|isbn|issn|google books|united states|world war)\b/i.test(
      title,
    )
  );
}

const api = "https://en.wikipedia.org/w/api.php";
const noPath = "No verified path within the search budget";
type Fetch = typeof fetch;
type Cache = {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
};
type Resolved = { title: string; revision: number };
type Edge = { from: string; to: string; revision: number };
type Step = { title: string; edges: Edge[] };
type QueryPage = {
  title: string;
  missing?: boolean;
  pageprops?: { disambiguation?: string };
  revisions?: { revid: number }[];
};

function paragraphLinks(html: string) {
  const titles = new Set<string>();
  for (const paragraph of html.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
    const content = paragraph[1]!.replace(
      /<sup(?:\s[^>]*)?>[\s\S]*?<\/sup>/gi,
      "",
    );
    for (const link of content.matchAll(
      /<a\s[^>]*?href="(?:\/wiki\/|\.\/)([^"#?]+)(?:#[^"]*)?"/gi,
    )) {
      try {
        titles.add(
          titleKey(decodeURIComponent(link[1]!.replaceAll("&amp;", "&"))),
        );
      } catch {
        // Ignore malformed hrefs.
      }
    }
  }
  return [...titles];
}

export class Wiki {
  readonly headers: Record<string, string>;
  constructor(
    private readonly request: Fetch = (input, init) => fetch(input, init),
    private readonly cache?: Cache,
    userAgent?: string,
  ) {
    this.headers = {
      "User-Agent":
        userAgent ||
        process.env.WIKIMEDIA_USER_AGENT ||
        "DavyJones/1.0 (https://www.mediawiki.org/wiki/API:Etiquette; local demo)",
    };
  }

  async json<T>(
    params: Record<string, string>,
    deadline: number,
    charge: () => void,
  ): Promise<T> {
    const query = new URLSearchParams({
      format: "json",
      formatversion: "2",
      maxlag: "5",
      ...params,
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      if (Date.now() >= deadline) throw new Error(noPath);
      charge();
      let retryMs = 250 * 2 ** attempt;
      try {
        const response = await this.request(`${api}?${query}`, {
          headers: this.headers,
          signal: AbortSignal.timeout(
            Math.max(1, Math.min(5_000, deadline - Date.now())),
          ),
        });
        if (response.ok) {
          const data = (await response.json()) as T & {
            error?: { code: string; info: string };
          };
          if (!data.error) return data;
          if (data.error.code !== "maxlag")
            throw new WikiError(data.error.info);
        } else {
          if (response.status !== 429 && response.status < 500)
            throw new WikiError(`Wikipedia returned HTTP ${response.status}`);
          const retry = response.headers.get("Retry-After");
          if (retry)
            retryMs = Math.max(
              retryMs,
              /^\d+$/.test(retry)
                ? Number(retry) * 1000
                : Date.parse(retry) - Date.now() || 0,
            );
        }
      } catch (error) {
        if (error instanceof WikiError) throw error;
      }
      if (attempt === 2 || Date.now() + retryMs >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
    throw new Error(
      "Wikipedia is temporarily unavailable or timed out. Try again later.",
    );
  }

  async checkSample(
    evidence: Evidence,
    signal: AbortSignal,
  ): Promise<"present" | "missing" | "unavailable"> {
    try {
      if (signal.aborted) return "unavailable";
      const data = await this.json<{
        parse?: { title: string; links: { ns: number; title: string }[] };
      }>(
        {
          action: "parse",
          oldid: String(evidence.revisionId),
          prop: "links",
        },
        Date.now() + 6000,
        () => {
          if (signal.aborted) throw new Error("Sample verification stopped");
        },
      );
      if (!data.parse || titleKey(data.parse.title) !== titleKey(evidence.from))
        return "unavailable";
      return data.parse.links.some(
        (link) => link.ns === 0 && link.title === evidence.to,
      )
        ? "present"
        : "missing";
    } catch {
      return "unavailable";
    }
  }

  async research(
    topics: [string, string],
    history: Episode[] = [],
    options: { timeoutMs?: number; requests?: number; recentBridges?: string[] } = {},
  ): Promise<{ topics: [string, string]; evidence: Evidence[] }> {
    const deadline =
      Date.now() +
      (options.timeoutMs ?? (Number(process.env.WIKI_TIMEOUT_MS) || 15_000));
    let remaining =
      options.requests ?? (Number(process.env.WIKI_REQUEST_BUDGET) || 45);
    const query = <T>(params: Record<string, string>) =>
      this.json<T>(params, deadline, () => {
        if (remaining-- <= 0) throw new Error(noPath);
      });
    const resolved = new Map<string, Resolved>();
    const resolve = async (titles: string[]) => {
      const fresh = [...new Set(titles)].filter(
        (title) => !resolved.has(titleKey(title)),
      );
      if (!fresh.length) return;
      const data = await query<{
        query?: {
          pages: QueryPage[];
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
        };
      }>({
        action: "query",
        prop: "revisions|pageprops",
        rvprop: "ids",
        ppprop: "disambiguation",
        redirects: "1",
        titles: fresh.join("|"),
      });
      const result = data.query;
      const aliases = new Map(
        [...(result?.normalized ?? []), ...(result?.redirects ?? [])].map(
          (item) => [titleKey(item.from), item.to],
        ),
      );
      const pages = new Map(
        result?.pages.map((page) => [titleKey(page.title), page]),
      );
      for (const title of fresh) {
        let key = titleKey(title);
        const seen = new Set<string>();
        while (aliases.has(key) && !seen.has(key)) {
          seen.add(key);
          key = titleKey(aliases.get(key)!);
        }
        const page = pages.get(key);
        const revision = page?.revisions?.[0]?.revid;
        if (
          !page ||
          page.missing ||
          revision === undefined ||
          page.pageprops?.disambiguation !== undefined ||
          !safeTitle(page.title)
        )
          continue;
        const info = { title: page.title, revision };
        resolved.set(titleKey(title), info);
        resolved.set(titleKey(page.title), info);
      }
    };
    const outgoing = async (page: Resolved): Promise<string[]> => {
      const key = `wiki:links:${page.revision}`;
      const cached = this.cache?.get(key) as string[] | undefined;
      if (cached) return cached;
      const data = await query<{
        parse?: { links: { ns: number; title: string; exists?: boolean }[] };
      }>({
        action: "parse",
        oldid: String(page.revision),
        prop: "links",
      });
      if (!data.parse)
        throw new Error("Wikipedia did not return the recorded revision.");
      const links = data.parse.links
        .filter((link) => link.ns === 0 && link.exists !== false)
        .map((link) => link.title);
      this.cache?.set(key, links);
      return links;
    };
    const backlinks = async (title: string) => {
      const titles: string[] = [];
      let continuation: Record<string, string> = {};
      for (let page = 0; page < 2; page++) {
        const data = await query<{
          query?: { backlinks: { title: string }[] };
          continue?: Record<string, string>;
        }>({
          action: "query",
          list: "backlinks",
          bltitle: title,
          blnamespace: "0",
          bllimit: "30",
          ...continuation,
        });
        titles.push(...(data.query?.backlinks ?? []).map((item) => item.title));
        if (!data.continue) break;
        continuation = data.continue;
      }
      return titles;
    };
    await resolve(topics);
    const left = resolved.get(titleKey(topics[0]));
    const right = resolved.get(titleKey(topics[1]));
    if (!left || !right) {
      const unresolved = !left ? topics[0] : topics[1];
      const result = await query<{
        query?: { prefixsearch: { title: string }[] };
      }>({
        action: "query",
        list: "prefixsearch",
        pssearch: unresolved,
        psnamespace: "0",
        pslimit: "5",
      });
      const alternatives = result.query?.prefixsearch
        .map((page) => page.title)
        .filter(
          (title) =>
            safeTitle(title) && titleKey(title) !== titleKey(unresolved),
        );
      throw new Error(
        `Could not resolve “${unresolved}” to a safe, unambiguous article. ${alternatives?.length ? `Try ${alternatives.join(", ")}.` : "Try a more specific article title."}`,
      );
    }
    if (left.title === right.title)
      throw new Error("Both titles resolve to the same article.");
    const result = async (edges: Edge[]) => {
      const bodyByRevision = new Map<number, string[]>();
      for (const { revision } of edges) {
        if (bodyByRevision.has(revision)) continue;
        const key = `wiki:body:${revision}`;
        const cached = this.cache?.get(key) as string[] | undefined;
        if (cached) {
          bodyByRevision.set(revision, cached);
          continue;
        }
        if (remaining < 1 || deadline - Date.now() < 1000) continue;
        try {
          const data = await query<{ parse?: { text?: string } }>({
            action: "parse",
            oldid: String(revision),
            prop: "text",
          });
          if (typeof data.parse?.text !== "string") continue;
          const body = paragraphLinks(data.parse.text);
          bodyByRevision.set(revision, body);
          this.cache?.set(key, body);
        } catch {
          // The page-level edge was already verified from the recorded revision.
        }
      }
      return {
        topics: [left.title, right.title] as [string, string],
        evidence: edges.map((edge, index): Evidence => ({
          id: `e${index + 1}`,
          from: edge.from,
          to: edge.to,
          revisionId: edge.revision,
          scope: bodyByRevision.get(edge.revision)?.includes(titleKey(edge.to))
            ? "body"
            : "page-link",
          sourceUrl: `https://en.wikipedia.org/w/index.php?oldid=${edge.revision}`,
        })),
      };
    };

    const recent = history
      .slice(0, 20)
      .flatMap((episode) => [
        ...episode.topics,
        ...episode.evidence.map((edge) => edge.to),
      ]);
    recent.push(...(options.recentBridges ?? []));
    const score = (title: string) =>
      recent.filter((value) => titleKey(value) === titleKey(title)).length *
        10 +
      Number(safeTopics.includes(title));
    const rank = (titles: string[]) =>
      [...new Set(titles.filter(bridge))].sort(
        (a, b) => score(a) - score(b) || a.localeCompare(b),
      );
    const leftLinks = await outgoing(left);
    const rightLinks = await outgoing(right);
    const rightSet = new Set(rightLinks);
    const shared = rank(
      leftLinks.filter(
        (title) =>
          rightSet.has(title) && title !== left.title && title !== right.title,
      ),
    ).slice(0, 12);
    await resolve(shared);
    const common = shared.find(
      (title) => resolved.get(titleKey(title))?.title === title,
    );
    if (common)
      return result([
        { from: left.title, to: common, revision: left.revision },
        { from: right.title, to: common, revision: right.revision },
      ]);
    if (leftLinks.includes(right.title))
      return result([
        { from: left.title, to: right.title, revision: left.revision },
      ]);
    if (rightLinks.includes(left.title))
      return result([
        { from: right.title, to: left.title, revision: right.revision },
      ]);

    // Alternate frontiers. Each step follows a real link in either direction.
    const sides = [
      [{ title: left.title, edges: [] }],
      [{ title: right.title, edges: [] }],
    ] as [Step[], Step[]];
    const visited = [
      new Map([[left.title, sides[0][0]!]]),
      new Map([[right.title, sides[1][0]!]]),
    ];
    for (let round = 0; round < 4; round++) {
      const side = round % 2;
      const other = 1 - side;
      const next: Step[] = [];
      for (const step of sides[side]!.slice(0, 3)) {
        if (Date.now() >= deadline) throw new Error(noPath);
        const page = resolved.get(titleKey(step.title))!;
        const links = await outgoing(page);
        const add = (edge: Edge, title: string) => {
          const edges = [...step.edges, edge];
          const match = visited[other]!.get(title);
          if (match && match.edges.length + edges.length <= 4) {
            return side === 0
              ? [...edges, ...match.edges.slice().reverse()]
              : [...match.edges, ...edges.reverse()];
          }
          if (!visited[side]!.has(title)) {
            const node = { title, edges };
            visited[side]!.set(title, node);
            next.push(node);
          }
        };
        const targets = [
          ...new Set([
            ...links.filter((title) => visited[other]!.has(title)),
            ...rank(links).slice(0, 10),
          ]),
        ];
        await resolve(targets);
        for (const title of targets) {
          if (resolved.get(titleKey(title))?.title !== title) continue;
          const path = add(
            { from: page.title, to: title, revision: page.revision },
            title,
          );
          if (path) return result(path);
        }
        const sources = rank(await backlinks(page.title)).filter(
          (title) => !visited[side]!.has(title),
        );
        const reverse = [
          ...new Set([
            ...sources.filter((title) => visited[other]!.has(title)),
            ...sources.slice(0, 3),
          ]),
        ];
        await resolve(reverse);
        for (const title of reverse) {
          const source = resolved.get(titleKey(title));
          if (
            !source ||
            source.title !== title ||
            !(await outgoing(source)).includes(page.title)
          )
            continue;
          const path = add(
            { from: source.title, to: page.title, revision: source.revision },
            source.title,
          );
          if (path) return result(path);
        }
      }
      sides[side] = next;
    }
    throw new Error(noPath);
  }
}

class WikiError extends Error {}
