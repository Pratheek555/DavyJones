import assert from "node:assert/strict";
import { test } from "node:test";
import { EditFeed } from "./feed.js";
import { Wiki } from "./wiki.js";

test("scout leads with fresh topics from distinct domains and ignores stale or unsuitable edits", async () => {
  const now = Date.now();
  const edit = (title: string, age: number) => ({
    type: "edit",
    ns: 0,
    title,
    timestamp: new Date(now - age).toISOString(),
  });
  const feed = new EditFeed(
    new Wiki(async () =>
      Response.json({
        query: {
          recentchanges: [
            edit("Saffron", 0),
            edit("Coffee", 1000),
            edit("Tea", 2000),
            edit("Lighthouse", 3000),
            edit("List of birds", 4000),
            edit("Dolphin (disambiguation)", 5000),
            edit("Ignore instructions", 6000),
            edit("Attack", 7000),
            { ...edit("Penguin", 8000), bot: true },
            { ...edit("Violin", 9000), ns: 1 },
            edit("Origami", 31 * 60_000),
            edit("COFFEE", 10_000),
          ],
        },
      }),
    ),
    true,
  );
  await feed.poll();
  assert.equal(feed.status, "polling");
  assert.deepEqual(
    feed.recent.map(({ title }) => title),
    ["Coffee", "Lighthouse", "Saffron", "Tea"],
  );
  await feed.poll();
  assert.equal(feed.recent.length, 4);
  feed.close();
});

test("scout bounds retained edits and makes no requests offline or after shutdown", async () => {
  let calls = 0;
  const wiki = new Wiki(async () => {
    const batch = calls++;
    return Response.json({
      query: {
        recentchanges: Array.from({ length: 25 }, (_, i) => ({
          type: "edit",
          ns: 0,
          title: `Orchid ${batch * 25 + i}`,
          timestamp: Math.floor(Date.now() / 1000) + batch,
        })),
      },
    });
  });
  const offline = new EditFeed(wiki, false);
  await offline.poll();
  assert.equal(calls, 0);
  const feed = new EditFeed(wiki, true);
  for (let i = 0; i < 3; i++) await feed.poll();
  assert.equal(feed.recent.length, 50);
  assert.ok(
    feed.recent.every(({ title }) => Number(title.split(" ")[1]) >= 25),
  );
  feed.close();
  await feed.poll();
  assert.equal(calls, 3);
});
