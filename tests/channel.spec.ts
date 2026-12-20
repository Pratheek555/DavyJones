import { test, expect } from "@playwright/test";
test("broadcast compositions", async ({ page, request }) => {
  const s = await (await request.get("/api/station")).json();
  let offset = 0;
  await page.addInitScript((snapshot) => {
    Object.defineProperty(window, "EventSource", {
      value: class {
        onmessage?: (ev: MessageEvent) => void;
        constructor() {
          queueMicrotask(() =>
            this.onmessage?.(
              new MessageEvent("message", {
                data: JSON.stringify({
                  ...snapshot,
                  startedAtMs:
                    snapshot.serverNowMs - Number(location.hash.slice(1)),
                }),
              }),
            ),
          );
        }
        addEventListener() {}
        close() {}
      },
    });
  }, s);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const shot of ["studio", "reveal", "verdict"]) {
      offset = s.episode.cues.find((c: any) => c.shot === shot).startMs + 100;
      await page.goto(
        (width === 1920 ? "/studio" : "/") + "?shot=" + shot + "#" + offset,
      );
      await expect(page.locator(".stage")).toHaveAttribute("data-shot", shot);
      await page.locator(".anchor svg").waitFor();
      if (width === 1920) await page.getByText("Enable sound").click();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(650);
      await page.screenshot({
        path: "screenshots/" + width + "-" + shot + ".png",
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});
test("two synced viewers, vote, local replay, sources and studio controls", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const other = await browser.newPage({ baseURL });
  const action = async (action: string) => {
    const res = await request.post("/api/producer", {
      headers: { Authorization: "Bearer test-key" },
      data: { action },
    });
    expect(res.ok()).toBeTruthy();
  };
  await page.goto("/");
  await page.getByRole("button", { name: "Enable sound" }).click();
  await expect(page.getByRole("button", { name: "Mute" })).toBeVisible();
  await other.goto("/");
  await expect(
    other.getByRole("button", { name: "Enable sound" }),
  ).toBeVisible();
  await page.getByLabel("Topic A").fill("Penguin");
  await page.getByLabel("Topic B").fill("Volcano");
  await page.getByText("Submit a case").click();
  await page.getByRole("button", { name: "Vote" }).click();
  await expect(other.getByRole("button", { name: "Vote" })).toHaveText("1");
  await action("skip");
  for (const p of [page, other])
    await expect(p.locator("h1")).toHaveText("Penguin × Volcano");
  await page.locator(".archive button").first().click();
  await expect(page.getByText("Return to live")).toBeVisible();
  await expect(other.locator("h1")).toHaveText("Penguin × Volcano");
  await page.getByText("Return to live").click();
  await other.reload();
  await expect(other.locator(".stage")).toHaveAttribute("data-shot", "studio");
  await expect(page.locator(".paper.hidden")).toBeVisible({ timeout: 9000 });
  await expect(page.locator(".paper.flip")).toContainText("Antarctica", {
    timeout: 15000,
  });
  await expect(other.locator(".paper.flip")).toContainText("Antarctica");
  await page.getByRole("button", { name: /Sources/ }).click();
  for (const id of [1388707675, 1390785106])
    await expect(
      page.locator("dialog a").filter({ hasText: String(id) }),
    ).toHaveAttribute(
      "href",
      "https://en.wikipedia.org/w/index.php?oldid=" + id,
    );
  await page.keyboard.press("Escape");
  await action("hold");
  await expect(page.locator(".bug span")).toHaveText("held");
  await action("resume");
  await action("standby");
  await expect(page.locator(".ident")).toBeVisible();
  await action("resume");
  await other.close();
});
test("mocked avatar disconnect restores the illustration and captions", async ({
  page,
}) => {
  await page.route("**/api/studio", (r) =>
    r.fulfill({ json: { lease: "mock", token: "fake" } }),
  );
  await page.route("**/simli-client.js*", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
 export const LogLevel={INFO:0}
 export class SimliClient {
 on(event,fn){if(event==='stop')window.simulateDisconnect=fn}
 async start(){} async stop(){} sendAudioData(){} ClearBuffer(){}
 } export default {SimliClient, LogLevel}`,
    }),
  );
  page.on("dialog", (d) => d.accept("fake"));
  await page.goto("/studio");
  await page.getByText("Authorize studio").click();
  await page.waitForFunction(
    () => !!(window as any).simulateDisconnect,
    undefined,
    { timeout: 3000 },
  );
  await page.getByText("Enable sound").click();
  await expect(page.locator("video")).toHaveCSS("opacity", "1");
  await page.evaluate(() => (window as any).simulateDisconnect());
  await expect(page.locator("video")).toHaveCSS("opacity", "0");
  await expect(page.locator(".anchor svg")).toBeVisible();
  await expect(page.locator(".caption")).not.toBeEmpty();
});
