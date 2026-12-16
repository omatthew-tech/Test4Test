import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/[^/]*\.supabase\.co\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/get_home_submitted_test_count")
      ? "100"
      : path.startsWith("/rest/v1/")
        ? "[]"
        : "{}";
    return route.fulfill({ status: 200, contentType: "application/json", body });
  });
});

for (const width of [390, 1440]) {
  test(`new visitor can recover from the sign-in error at ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    let sends = 0;
    await page.route("**/auth/v1/otp", async (route) => {
      sends += 1;
      expect(route.request().postDataJSON()).toMatchObject({ create_user: false });
      await route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({ error_code: "otp_disabled", msg: "Signups not allowed for otp" }),
      });
    });
    await page.goto("/sign-in");
    await page.getByRole("textbox", { name: "Email address" }).fill("new@example.test");
    await page.getByRole("button", { name: "Send one-time code", exact: true }).click();
    await expect(
      page.getByText("Check your email address, or choose Sign up if you're new to Test4Test."),
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Email address" })).toHaveValue(
      "new@example.test",
    );
    expect(sends).toBe(1);
    await page.screenshot({ path: testInfo.outputPath("sign-in-recovery.png"), fullPage: true });
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
    await expect(page).toHaveURL(/\/submit$/);
    await expect(page.getByRole("textbox", { name: "App name" })).toBeVisible();
  });

  for (const path of [
    "/",
    "/sign-in",
    "/submit",
    "/get-paid-to-test",
    "/get-paid-to-test/signup",
  ]) {
    test(`production guest entry renders without errors at ${width}: ${path}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const errors: string[] = [];
      const failedAssets: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => {
        if (response.url().includes("/assets/") && response.status() >= 400) {
          failedAssets.push(new URL(response.url()).pathname);
        }
      });
      const visit = page.waitForRequest((request) =>
        request.url().endsWith("/functions/v1/track-analytics-event"),
      );
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: "Loading page", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator("main").last()).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const analytics = await visit;
      expect(analytics.headers().apikey).toBeTruthy();
      expect(analytics.headers().authorization).toBeUndefined();
      expect(errors).toEqual([]);
      expect(failedAssets).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await testInfo.attach("startup-measurements", {
        body: JSON.stringify(
          await page.evaluate(() => ({
            navigation: performance.getEntriesByType("navigation").map((entry) => entry.toJSON()),
            paint: performance.getEntriesByType("paint").map((entry) => entry.toJSON()),
          })),
        ),
        contentType: "application/json",
      });
      await testInfo.attach("page", {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }
}

test("production preview keeps missing JavaScript assets as 404s", async ({ request }) => {
  expect((await request.get("/assets/missing-chunk.js")).status()).toBe(404);
});

for (const width of [390, 1440])
  for (const path of ["/blog", "/blog/top-5-free-user-testing-platforms-2026"]) {
    test(`production hydration retains existing article DOM at ${width}: ${path}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (/hydration|Minified React error/.test(message.text())) errors.push(message.text());
      });
      let release!: () => void;
      const scripts = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/*.js", async (route) => {
        await scripts;
        await route.continue();
      });
      await page.goto(path, { waitUntil: "commit" });
      await expect(page.locator("h1")).toBeVisible();
      const original = await page.locator("h1").elementHandle();
      release();
      await page.waitForFunction(() =>
        Object.keys(document.querySelector("h1") ?? {}).some((key) =>
          key.startsWith("__reactFiber$"),
        ),
      );
      expect(await original!.evaluate((node) => node === document.querySelector("h1"))).toBe(true);
      expect(errors).toEqual([]);
      const fontUrls = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => name.includes("GeistVF.woff2")),
      );
      expect(fontUrls).toHaveLength(1);
      expect(fontUrls[0]).toContain("/assets/static/");
    });
  }
