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
    await expect(
      page.getByRole("textbox", { name: "Paste your app, website or prototype link" }),
    ).toBeVisible();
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

  for (const existing of [false, true]) {
    test(
      "publishes before signup and " +
        (existing
          ? "confirms a verified founder merge at "
          : "converts the same guest through email verification at ") +
        width,
      async ({ page }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const guestId = "19720f20-b72f-402f-844b-63788170617a";
        const ownerId = existing ? "19720f20-b72f-402f-844b-63788170617b" : guestId;
        const testId = "c39091d0-21e1-4d39-89a0-c103462fd6ac";
        const created_at = "2026-11-05T12:00:00.000Z";
        let guest = true;
        let accounts = 0;
        let publications = 0;
        let merges = 0;
        const session = (anonymous = guest) => {
          const id = anonymous ? guestId : ownerId;
          const expires = Math.floor(Date.now() / 1000) + 3600;
          const access_token = [
            "eyJhbGciOiJIUzI1NiJ9",
            Buffer.from(
              JSON.stringify({ sub: id, exp: expires, is_anonymous: anonymous }),
            ).toString("base64url"),
            "c2lnbmF0dXJl",
          ].join(".");
          return {
            access_token,
            refresh_token: "test-only",
            expires_in: 3600,
            expires_at: expires,
            token_type: "bearer",
            user: {
              id,
              created_at,
              aud: "authenticated",
              role: "authenticated",
              app_metadata: {},
              user_metadata: {},
              is_anonymous: anonymous,
              ...(!anonymous
                ? { email: "owner@example.test", email_confirmed_at: created_at }
                : {}),
            },
          };
        };
        await page.routeWebSocket(/wss:\/\/.*\.supabase\.co/, () => {});
        await page.route("**/functions/v1/generate-test-draft", async (r) => {
          expect(r.request().postDataJSON()).toEqual({
            url: "https://shop.example",
            includeSteps: false,
          });
          await r.fulfill({
            json: {
              productName: "Market",
              description: "Buy seasonal fruit.",
              instructionSteps: [],
            },
          });
        });
        await page.route("**/auth/v1/**", async (r) => {
          const url = new URL(r.request().url());
          if (url.pathname.endsWith("/signup")) {
            accounts++;
            await r.fulfill({ json: session() });
            return;
          }
          if (url.pathname.endsWith("/user")) {
            if (existing && r.request().method() === "PUT") {
              await r.fulfill({
                status: 422,
                json: { error_code: "email_exists", msg: "Email is already registered." },
              });
              return;
            }
            await r.fulfill({ json: session().user });
            return;
          }
          if (url.pathname.endsWith("/otp")) {
            expect(r.request().postDataJSON()).toMatchObject({
              email: "owner@example.test",
              create_user: false,
            });
            await r.fulfill({ json: {} });
            return;
          }
          if (url.pathname.endsWith("/verify")) {
            expect(r.request().postDataJSON()).toMatchObject({
              type: existing ? "email" : "email_change",
              email: "owner@example.test",
              token: "123456",
            });
            if (existing) {
              await r.fulfill({ json: session(false) });
              return;
            }
            guest = false;
          }
          await r.fulfill({ json: session() });
        });
        await page.route("**/functions/v1/claim-guest-test", async (r) => {
          const token = r.request().headers().authorization?.replace("Bearer ", "");
          const identity = (jwt: string) =>
            JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")).sub;
          expect(identity(token!)).toBe(guestId);
          expect(identity(r.request().postDataJSON().destinationToken)).toBe(ownerId);
          merges++;
          guest = false;
          await r.fulfill({ json: { ownerId } });
        });
        await page.route("**/rest/v1/profiles**", (r) =>
          r.fulfill({
            json: [
              {
                id: guest ? guestId : ownerId,
                email: guest ? null : "owner@example.test",
                display_name: guest ? "Guest" : "Owner",
                created_at,
                account_type: "founder",
                ban_status: "clear",
              },
            ],
          }),
        );
        await page.route("**/rest/v1/submissions**", (r) =>
          r.fulfill({
            json: publications
              ? [
                  {
                    id: testId,
                    user_id: guest ? guestId : ownerId,
                    product_name: "Market",
                    created_at,
                    status: "live",
                    is_open_for_more_tests: true,
                    requires_recording: true,
                    public_share_slug: "market-2",
                    access_links: { website: "https://shop.example" },
                    instruction_steps: ["Compare prices."],
                  },
                ]
              : [],
          }),
        );
        await page.route("**/rest/v1/rpc/publish_recording_test", async (r) => {
          expect(r.request().postDataJSON()).toMatchObject({
            p_product_name: "Market",
            p_instruction_steps: ["Compare prices."],
            p_expected_owner: null,
          });
          publications++;
          await r.fulfill({ json: { id: testId, slug: "market-2" } });
        });
        await page.goto("/");
        await page.locator("#home-url").fill("shop.example");
        await page.getByRole("button", { name: "Generate test" }).click();
        await page.getByLabel("Step 1").fill("Compare prices.");
        await page.getByRole("button", { name: "Review test" }).click();
        await expect(page.locator("#app-name")).toHaveValue("Market");
        expect(accounts).toBe(0);
        await page.getByRole("button", { name: "Create my test" }).click();
        await expect(page.getByLabel("Share test link")).toHaveValue(/\/test\/market-2$/);
        await page.reload();
        await expect(page.getByLabel("Share test link")).toHaveValue(/\/test\/market-2$/);
        await page.getByRole("button", { name: "Sign up with email" }).click();
        await page.getByLabel("Email address").fill("owner@example.test");
        await page.getByRole("button", { name: "Send one-time code" }).click();
        await page.getByLabel("One-time passcode").fill("123456");
        await page.getByRole("button", { name: "Verify and continue" }).click();
        if (existing) {
          await expect(page.getByRole("heading", { name: "Combine your tests?" })).toBeVisible();
          expect(guest).toBe(true);
          expect(merges).toBe(0);
          await page.getByRole("button", { name: "Combine tests and credits" }).click();
        }
        await expect(page).toHaveURL(/\/earn$/);
        expect(merges).toBe(existing ? 1 : 0);
        expect(guest).toBe(false);
        expect(accounts).toBe(1);
        expect(publications).toBe(1);
      },
    );
  }
}

test("production preview keeps missing JavaScript assets as 404s", async ({ request }) => {
  expect((await request.get("/assets/missing-chunk.js")).status()).toBe(404);
});

const comparisonPath = "/blog/top-5-free-user-testing-platforms-2026";
const publicPages = ["/", "/get-paid-to-test", "/blog", comparisonPath];

test("public and app metadata follow navigation without leaking across pages", async ({ page }) => {
  await page.goto("/");
  const canonical = page.locator('link[rel="canonical"]');
  const robots = page.locator('meta[name="robots"]');
  await page.getByRole("link", { name: "Compare free user testing options" }).click();
  await expect(page.locator("article h1")).toContainText("User Testing Platforms");
  await expect(canonical).toHaveAttribute("href", `https://test4test.io${comparisonPath}`);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await page.getByRole("link", { name: "Sign in", exact: true }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(canonical).toHaveCount(0);
  await page.getByRole("link", { name: "Test4Test home" }).first().click();
  await expect(canonical).toHaveAttribute("href", "https://test4test.io/");
  await expect(robots).toHaveCount(0);
  await expect(page.locator('meta[name="description"]')).toHaveCount(1);
});

test("only the placeholder invitation gets a recovery link and search exclusion", async ({
  page,
}) => {
  await page.goto("/test/your-test");
  await expect(page.getByRole("link", { name: "browse available tests" })).toHaveAttribute(
    "href",
    "/earn",
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.goto("/test/another-test");
  await expect(page.getByText("Try returning to the Earn page", { exact: false })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

test("shared clips have one title and one directive after rendering", async ({ page }) => {
  await page.goto("/clips/shared");
  await expect(page.getByRole("heading", { name: "View clip" })).toBeVisible();
  await expect(page.locator("head title")).toHaveCount(1);
  await expect(page).toHaveTitle("Shared clip | Test4Test");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
});

test("the sitemap lists public content with unique metadata and accessible links", async ({
  request,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const path of publicPages) {
    const url = `https://test4test.io${path}`;
    expect(sitemap).toContain(`<loc>${url}</loc>`);
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("noindex");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html.match(/rel="canonical"/g)).toHaveLength(1);
    expect(html).toContain(`rel="canonical" href="${url}"`);
    for (const name of [
      "og:title",
      "og:description",
      "og:url",
      "og:image",
      "twitter:title",
      "twitter:description",
      "twitter:image",
    ]) {
      expect(html.split(`="${name}"`)).toHaveLength(2);
    }
    expect(html).toContain(`property="og:url" content="${url}"`);
    const title = html.match(/<title>(.*?)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    expect(title).toBeTruthy();
    expect(description).toBeTruthy();
    titles.add(title!);
    descriptions.add(description!);
    if (path === "/" || path === "/blog") expect(html).toContain(`href="${comparisonPath}"`);
    if (path === "/") {
      expect(title).toBe("Free User Testing for Apps and Websites | Test4Test");
      expect(description).toBe(
        "Watch real people try your app, website or prototype. Invite your own testers for free or earn credits by testing someone else’s app.",
      );
      expect(html).toContain("The only 100% free UX platform");
      expect(html).toContain("Compare free user testing options");
    }
    if (path === comparisonPath) {
      expect(html).toContain('"@type":"BlogPosting"');
      expect(html).toContain("Which platforms include testers for free?");
      expect(html).toContain("If you just vibe coded your first app");
      expect(html).toContain("Top 5 Free User Testing Platforms in 2026");
    }
  }
  expect(titles.size).toBe(publicPages.length);
  expect(descriptions.size).toBe(publicPages.length);
});

test("app deep links stay usable and missing pages return 404 without homepage content", async ({
  request,
}) => {
  for (const path of [
    "/sign-in",
    "/email-access",
    "/test/your-test",
    "/test/your-test/",
    "/test/example",
    "/test/example/success",
    "/messages/example",
    "/my-tests/example",
    "/submissions/example/revise",
    "/submit",
    "/get-paid-to-test/signup",
    "/gameDetails/24",
    "/blog/not-published",
    "/missing-page",
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(
      ["/gameDetails/24", "/blog/not-published", "/missing-page"].includes(path) ? 404 : 200,
    );
    const html = await response.text();
    const excluded =
      response.status() === 404 || path.startsWith("/test/your-test") || path === "/email-access";
    expect(html.includes('name="robots" content="noindex'), path).toBe(excluded);
    expect(html).not.toContain("home-hero-title");
  }
});

for (const width of [390, 1440])
  for (const path of publicPages) {
    test(`production hydration retains public content at ${width}: ${path}`, async ({ page }) => {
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
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `https://test4test.io${path}`,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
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
