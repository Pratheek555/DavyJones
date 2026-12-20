import { expect, test, type Page } from "@playwright/test";
import { makeEpisode } from "../shared/episodes";

async function openFiles(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "Case Files", exact: true }).click();
  await expect(page).toHaveURL(/#case-files$/);
  await expect(
    page.getByRole("heading", { name: "Case Files", exact: true }),
  ).toBeVisible();
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
}

test("case citations, related files and back navigation", async ({ page }) => {
  await openFiles(page);
  await page.getByRole("link", { name: /The Watergate Tapes/ }).click();
  await expect(page).toHaveURL(/#case-files\/watergate-tapes-nixon$/);
  await expect(
    page.getByRole("heading", { name: "The Watergate Tapes" }),
  ).toBeVisible();
  const citation = page.getByRole("link", {
    name: "Source 1, Watergate chronology, National Archives",
  });
  await expect(citation.first()).toHaveAttribute(
    "href",
    "https://www.archives.gov/education/lessons/watergate-constitution/chronology.html",
  );
  await expect(citation.first()).toHaveAttribute("target", "_blank");
  await page.getByRole("link", { name: "The Pentagon Papers" }).click();
  await expect(page).toHaveURL(/#case-files\/pentagon-papers-nixon$/);
  await expect(
    page.getByRole("heading", { name: "The Pentagon Papers" }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "The Watergate Tapes" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Case Files", exact: true })
    .last()
    .click();
  await expect(page).toHaveURL(/#case-files$/);
});

test("search and category filters narrow and reset results", async ({
  page,
}) => {
  await openFiles(page);
  await page
    .getByRole("group", { name: "Filter by category" })
    .getByRole("button", { name: "World leaders" })
    .click();
  await expect(
    page.getByRole("button", { name: "World leaders" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("searchbox", { name: "Search case files" })
    .fill("Watergate");
  await expect(
    page.getByRole("link", { name: /The Watergate Tapes/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /The Pentagon Papers/ }),
  ).toHaveCount(0);
  await page
    .getByRole("searchbox", { name: "Search case files" })
    .fill("no matching case xyz");
  await expect(page.getByText("No matching case files.")).toBeVisible();
  await page.getByRole("button", { name: "Show all files" }).click();
  await expect(
    page.getByRole("searchbox", { name: "Search case files" }),
  ).toBeEmpty();
  await expect(
    page.getByRole("button", { name: "All", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("link", { name: /The Pentagon Papers/ }),
  ).toBeVisible();
});

test("mobile case files fit and a fictional case can be replayed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFiles(page);
  await noOverflow(page);
  const fictional = page
    .locator(".file-card")
    .filter({ hasText: "Fictional satire" })
    .first();
  await expect(fictional).toBeVisible();
  await fictional.click();
  await expect(
    page.getByRole("heading", { name: "The fictional theory" }),
  ).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Return to live" }),
  ).toBeVisible();
  await noOverflow(page);
});

test("approved broadcast case files show evidence and unlock replay after airing", async ({
  page,
}) => {
  const evidenceUrl = "https://en.wikipedia.org/w/index.php?oldid=100";
  const episode = makeEpisode(
    "researched-violin",
    ["Violin", "Lighthouse"],
    [
      {
        id: "verified-link",
        from: "Violin",
        to: "Lighthouse",
        scope: "body",
        revisionId: 100,
        sourceUrl: evidenceUrl,
      },
    ],
  );
  let caseFileStatus: "ready" | "aired" = "ready";
  await page.route("**/api/case-files", (route) =>
    route.fulfill({
      json: { episodes: [{ ...episode, caseFileStatus }], next: null },
    }),
  );
  await page.route(`**/api/case-files/${episode.id}`, (route) =>
    route.fulfill({ json: { episode: { ...episode, caseFileStatus } } }),
  );

  await openFiles(page);
  await page.getByRole("link", { name: /Violin × Lighthouse/ }).click();
  await expect(
    page.getByText("Upcoming broadcast · Fictional satire"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replay", exact: true }),
  ).toHaveCount(0);
  const citation = page.getByRole("link", { name: /^Source 1,/ }).first();
  await expect(citation).toHaveAttribute("href", evidenceUrl);

  caseFileStatus = "aired";
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Replay", exact: true }),
  ).toBeVisible();
  await expect(citation).toHaveAttribute("href", evidenceUrl);
});
