import assert from "node:assert/strict";
import { test } from "node:test";
import { Wiki } from "./wiki.js";

type Graph = Record<string, { revision: number; links: string[] }>;
const mock = (
  graph: Graph,
  options: {
    limited?: boolean;
    redirects?: Record<string, string>;
    reverse?: Record<string, string[]>;
    body?: Record<number, string>;
  } = {},
) => {
  const requests: URLSearchParams[] = [];
  const fetch: typeof globalThis.fetch = async (input) => {
    const q = new URL(String(input)).searchParams;
    requests.push(q);
    if (options.limited && requests.length === 1)
      return new Response("", { status: 429, headers: { "Retry-After": "0" } });
    if (q.get("action") === "parse") {
      const page = Object.values(graph).find(
        (entry) => entry.revision === Number(q.get("oldid")),
      )!;
      if (q.get("prop") === "text")
        return Response.json({
          parse: { text: options.body?.[page.revision] },
        });
      return Response.json({
        parse: {
          links: page.links.map((title) => ({ title, ns: 0, exists: true })),
        },
      });
    }
    if (q.get("list") === "backlinks") {
      const title = q.get("bltitle")!;
      const candidates = options.reverse?.[title] ?? [];
      if (!q.has("blcontinue") && candidates.length) {
        return Response.json({
          query: { backlinks: [] },
          continue: { blcontinue: "next", continue: "-||" },
        });
      }
      return Response.json({
        query: { backlinks: candidates.map((title) => ({ title })) },
      });
    }
    const titles = q.get("titles")!.split("|");
    return Response.json({
      query: {
        redirects: Object.entries(options.redirects ?? {}).map(
          ([from, to]) => ({ from, to }),
        ),
        pages: titles.map((original) => {
          const title = options.redirects?.[original] ?? original;
          return graph[title]
            ? { title, revisions: [{ revid: graph[title].revision }] }
            : { title, missing: true };
        }),
      },
    });
  };
  return { fetch, requests };
};

test("shared links resolve redirects, retry a 429 and cite each exact revision", async () => {
  const { fetch, requests } = mock(
    {
      Penguin: { revision: 1, links: ["Antarctica"] },
      Volcano: { revision: 2, links: ["Antarctica"] },
      Antarctica: { revision: 3, links: [] },
    },
    {
      limited: true,
      redirects: { Penguins: "Penguin" },
      body: {
        1: '<p>Penguins inhabit <a href="/wiki/Antarctica">Antarctica</a>.</p>',
        2: '<nav><a href="/wiki/Antarctica">Antarctica</a></nav>',
      },
    },
  );
  const result = await new Wiki(fetch).research(["Penguins", "Volcano"]);
  assert.deepEqual(result.topics, ["Penguin", "Volcano"]);
  assert.deepEqual(
    result.evidence.map((edge) => [
      edge.from,
      edge.to,
      edge.revisionId,
      edge.scope,
    ]),
    [
      ["Penguin", "Antarctica", 1, "body"],
      ["Volcano", "Antarctica", 2, "page-link"],
    ],
  );
  assert.equal(
    result.evidence[0]?.sourceUrl,
    "https://en.wikipedia.org/w/index.php?oldid=1",
  );
  assert.equal(requests[0]?.toString(), requests[1]?.toString());
});

test("longer graph preserves arrow direction and verifies paginated backlinks against revisions", async () => {
  const { fetch, requests } = mock(
    {
      Apple: { revision: 10, links: ["Bicycle"] },
      Bicycle: { revision: 11, links: ["Apple"] },
      Coffee: { revision: 12, links: [] },
      Donut: { revision: 13, links: ["Bicycle", "Coffee"] },
      Bogus: { revision: 14, links: [] },
    },
    { reverse: { Coffee: ["Bogus", "Donut"] } },
  );
  const result = await new Wiki(fetch).research(["Apple", "Coffee"]);
  assert.deepEqual(
    result.evidence.map((edge) => [edge.from, edge.to, edge.revisionId]),
    [
      ["Apple", "Bicycle", 10],
      ["Donut", "Bicycle", 13],
      ["Donut", "Coffee", 13],
    ],
  );
  assert.ok(requests.some((q) => q.get("blcontinue") === "next"));
  assert.ok(requests.some((q) => q.get("oldid") === "14"));
});

test("request budget and deadline end a search with no verified result", async () => {
  const { fetch, requests } = mock({
    Apple: { revision: 10, links: [] },
    Coffee: { revision: 12, links: [] },
  });
  await assert.rejects(
    new Wiki(fetch).research(["Apple", "Coffee"], [], { requests: 2 }),
    /No verified path/,
  );
  assert.equal(requests.length, 2);
  await assert.rejects(
    new Wiki(fetch).research(["Apple", "Coffee"]),
    /No verified path/,
  );
  await assert.rejects(
    new Wiki(fetch).research(["Apple", "Coffee"], [], { timeoutMs: 0 }),
    /No verified path/,
  );
});

test(
  "live Wikipedia smoke test",
  { skip: process.env.WIKI_SMOKE !== "true" },
  async () => {
    const result = await new Wiki().research(["Penguin", "Volcano"]);
    assert.ok(result.evidence.length > 0 && result.evidence.length <= 4);
    assert.ok(
      result.evidence.every(
        (edge) =>
          edge.revisionId > 0 &&
          edge.sourceUrl.endsWith(String(edge.revisionId)),
      ),
    );
  },
);
