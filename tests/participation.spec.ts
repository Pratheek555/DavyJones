import { expect, test } from "@playwright/test";

test("phone invite, live chat and a shared case suggestion", async ({
  page,
  browser,
  baseURL,
}) => {
  const phone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Join by QR" }).click();
    const invite = page.getByRole("dialog", { name: "Join the audience" });
    await expect(
      invite.getByRole("img", { name: "QR code to join the audience" }),
    ).toHaveAttribute("src", /^data:image\/png;base64,/);
    const link = invite.getByRole("link", { name: /^http/ });
    await expect(link).toHaveAttribute("href", new URL("/join", baseURL).href);
    const mobile = await phone.newPage();
    await mobile.goto((await link.getAttribute("href"))!);
    await invite.getByRole("button", { name: "Close invite" }).click();

    const mobileLog = mobile.getByRole("log", { name: "Chat messages" });
    const desktopLog = page.getByRole("log", { name: "Chat messages" });
    await mobile
      .getByLabel("Message", { exact: true })
      .fill("Hello from the audience!");
    await mobile.getByRole("button", { name: "Send message" }).click();
    await expect(desktopLog).toContainText("Hello from the audience!", {
      timeout: 2500,
    });

    await page
      .getByLabel("Message", { exact: true })
      .fill("The desk hears you.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(mobileLog).toContainText("The desk hears you.", {
      timeout: 2500,
    });
    await mobile.reload();
    await expect(mobileLog).toContainText("The desk hears you.");
    await expect(mobileLog).toContainText("Hello from the audience!");

    await mobile.getByRole("button", { name: "Suggest a case" }).click();
    await mobile.getByLabel("Topic A").fill("Pizza");
    await mobile.getByLabel("Topic B").fill("Banana");
    await mobile.getByRole("button", { name: "Submit a case" }).click();
    const highlight = desktopLog
      .locator(".chat-highlight")
      .filter({ hasText: "Pizza × Banana" });
    await expect(highlight).toContainText("Est. airtime");
    await expect(highlight).toContainText("Audience pick");
    const desktopRequest = page
      .locator(".request")
      .filter({ hasText: "Pizza × Banana" });
    const mobileRequest = mobile
      .locator(".request")
      .filter({ hasText: "Pizza × Banana" });
    await expect(desktopRequest).toBeVisible({ timeout: 2500 });
    await mobileRequest.getByRole("button", { name: "Vote" }).click();
    await expect(
      desktopRequest.getByRole("button", { name: "Vote" }),
    ).toHaveText("1", { timeout: 2500 });
    await mobile.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(mobileLog).toContainText("The desk hears you.");
    await expect(
      mobileLog
        .locator(".chat-highlight")
        .filter({ hasText: "Pizza × Banana" }),
    ).toContainText("Est. airtime");
    expect(
      await mobile.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  } finally {
    await phone.close();
  }
});

test("chat validates input and throttles rapid posts", async ({ request }) => {
  for (const text of ["   ", "a".repeat(501)]) {
    expect((await request.post("/api/chat", { data: { text } })).status()).toBe(
      400,
    );
  }
  const first = await request.post("/api/chat", {
    data: { text: "  Tuning in  " },
  });
  expect(first.status()).toBe(201);
  expect(await first.json()).toMatchObject({
    author: expect.stringMatching(/^Guest [a-f0-9]{6}$/),
    text: "Tuning in",
  });
  expect(
    (await request.post("/api/chat", { data: { text: "Too soon" } })).status(),
  ).toBe(429);
});
