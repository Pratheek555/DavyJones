import { expect, test } from "@playwright/test";

test("only admins can read the desk and its feed", async ({ request }) => {
  for (const path of ["/admin", "/admin/", "/api/admin/agents"]) {
    for (const authorization of [
      "",
      "Bearer test-key",
      "Basic " + btoa("producer:test-key"),
    ]) {
      const res = await request.get(path, { headers: { authorization } });
      expect(res.status()).toBe(401);
      expect(res.headers()["cache-control"]).toContain("no-store");
    }
  }
  const snapshot = await (await request.get("/api/station")).json();
  expect(snapshot).not.toHaveProperty("messages");
  expect(snapshot).not.toHaveProperty("agentMessages");
});

test("admin can follow, pause and filter station handoffs", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    extraHTTPHeaders: { Authorization: "Basic " + btoa("admin:test-admin") },
  });
  try {
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Agent desk" }),
    ).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Live");
    const log = page.getByRole("region", { name: "Agent messages" });
    await expect(log).toContainText("Live research is off");
    const flow = page.getByRole("region", { name: "Case handoffs" });
    await expect(flow).toContainText("Station workflow");
    const agents = page.getByRole("navigation", { name: "Filter by agent" });
    const all = agents.getByRole("button", { name: /^All agents/ });
    const skeptic = agents.getByRole("button", { name: /^Skeptic/ });
    await page.setViewportSize({ width: 1280, height: 800 });
    const desktop = await Promise.all([
      all.boundingBox(),
      skeptic.boundingBox(),
    ]);
    expect(desktop[0]!.x).toBeCloseTo(desktop[1]!.x);
    expect(desktop[1]!.y).toBeGreaterThan(desktop[0]!.y);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(skeptic).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: /^Skeptic/ }).click();
    const profile = page.getByRole("region", { name: "Skeptic workspace" });
    await expect(profile).toContainText("Challenge weak scores");
    await expect(profile).toContainText("No pending assignments");
    await profile.getByText(/Memory ·/).click();
    await expect(profile).toContainText("No decisions recorded yet");
    await page.getByRole("button", { name: /^All agents/ }).click();
    await flow.getByText("Walk through example").click();
    await expect(flow).toContainText("Example only");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("Coffee → Brazil");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("Selected heist format");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("Pitch reviewed");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("Select the strongest draft");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("Our fictional theory");
    await flow.getByRole("button", { name: "Next", exact: true }).click();
    await expect(flow).toContainText("stays out of the live queue");
    await flow.getByText("Back to activity").click();
    await expect(log).not.toContainText("Selected heist format");
    await page.getByRole("button", { name: "Pause feed" }).click();
    await expect(page.getByRole("status")).toHaveText("Paused");
    await page.getByRole("searchbox").fill("no-matching-handoffs");
    await expect(log).toContainText("No messages match");
    await page.getByText("Clear filters").click();
    await log
      .getByRole("button", { name: /^Case / })
      .first()
      .click();
    await expect(log.getByText("Clear filters")).toBeVisible();
    await page.getByRole("button", { name: "Resume feed" }).click();
    await expect(page.getByRole("status")).toHaveText("Live");
  } finally {
    await page.close();
  }
});

test("sign-in form unlocks the admin page and feed in browsers without a Basic prompt", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(page.getByLabel("Username")).toHaveValue("admin");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Password").fill("test-admin");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("status")).toHaveText("Live");
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Live");
});
