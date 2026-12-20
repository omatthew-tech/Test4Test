import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/[^/]*\.supabase\.co\//, (route) => {
    throw new Error(`Design-system journeys must not contact Supabase: ${route.request().url()}`);
  });
});

test("selected Get paid to test navigation returns to the home page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/get-paid-to-test");

  const selectedLink = page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Get paid to test" });
  await expect(selectedLink).toHaveAttribute("aria-current", "page");
  await selectedLink.click();

  await expect(page).toHaveURL("/");
  await expect(
    page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("link", { name: "Get paid to test" }),
  ).not.toHaveAttribute("aria-current", "page");
});

test("home starts a URL draft and preserves it when returning", async ({ page }) => {
  await page.goto("/");
  await page.locator("#home-url").fill("checkout.example");
  await page.locator("#home-url").press("Enter");
  await expect(page).toHaveURL(/\/submit$/);
  await page.getByLabel("Step 1").fill("Find the delivery cost.");
  await page.goto("/");
  await page.getByRole("link", { name: "Continue draft" }).click();
  await expect(page.getByLabel("Step 1")).toHaveValue("Find the delivery cost.");
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`home free-feedback methods stay visible and reflow at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    const section = page.getByTestId("free-feedback-section");
    const methods = section.getByRole("article");
    await expect(methods).toHaveCount(2);
    await expect(
      section.getByRole("heading", { level: 2, name: "2 free ways to get feedback" }),
    ).toBeVisible();
    await expect(section.getByRole("heading", { level: 3 })).toHaveText([
      "Earn credits by testing apps",
      "Bring your own testers",
    ]);
    await expect(section.locator("p")).toHaveText([
      "Earn credits 1:1 (we don't take a cut)",
      "There are no limits - bring as many as you want",
    ]);
    await expect(section.getByRole("button")).toHaveCount(0);
    await expect(section.getByRole("link")).toHaveCount(0);

    for (let index = 0; index < 2; index += 1) {
      const method = methods.nth(index);
      const illustration = method.locator("img");
      await illustration.scrollIntoViewIfNeeded();
      await expect(illustration).toHaveJSProperty("complete", true);
      await expect
        .poll(() => illustration.evaluate((image) => (image as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      const imageBounds = await illustration.boundingBox();
      const copyBounds = await method.getByRole("heading").boundingBox();
      expect(imageBounds).not.toBeNull();
      expect(copyBounds).not.toBeNull();
      if (!imageBounds || !copyBounds) throw new Error("Feedback method is not visible");
      expect(imageBounds.x).toBeGreaterThanOrEqual(0);
      expect(imageBounds.x + imageBounds.width).toBeLessThanOrEqual(viewport.width);
      if (viewport.width < 768) {
        expect(copyBounds.y).toBeGreaterThan(imageBounds.y + imageBounds.height);
      } else if (index === 0) {
        expect(copyBounds.x).toBeGreaterThan(imageBounds.x + imageBounds.width);
      } else {
        expect(imageBounds.x).toBeGreaterThan(copyBounds.x + copyBounds.width);
      }
    }
  });
}

test("home managed recruitment shows first-time business owners after testable products", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  const freeFeedbackSection = page.getByTestId("free-feedback-section");
  const testableProductsSection = page.getByTestId("home-testable-products-section");
  const managedSection = page.getByTestId("home-managed-recruitment-section");
  await expect(freeFeedbackSection.locator("xpath=following-sibling::*[1]")).toHaveAttribute(
    "data-testid",
    "home-testable-products-section",
  );
  await expect(testableProductsSection.locator("xpath=following-sibling::*[1]")).toHaveAttribute(
    "data-testid",
    "home-managed-recruitment-section",
  );

  await expect(managedSection.getByText("Test4Test Premium", { exact: true })).toBeVisible();
  await expect(managedSection.getByRole("heading", { level: 2 })).toHaveText(
    "Reach the people you’re building for",
  );
  await expect(managedSection.locator("p")).toHaveText(
    "Tell us who should try your app. Our AI agents find real users for you. They're not professional survey takers, they're actually experiencing the problem you're trying to solve.",
  );
  await expect(managedSection.getByRole("heading", { level: 3 })).toHaveText(
    "First time business owners",
  );
  await expect(managedSection.getByRole("listitem")).toHaveText([
    "Struggles to setup social media ads",
    "No idea what AI agents are",
    "Just wants to sell their homemade products",
  ]);
  await expect(managedSection).not.toContainText(
    /Paid service|Example audience for a shipping app/,
  );
  const portraits = managedSection.locator("img");
  await expect(portraits).toHaveCount(3);
  await managedSection.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      portraits.evaluateAll((images) =>
        images.every(
          (image) =>
            image instanceof HTMLImageElement && image.naturalWidth > 0 && image.alt === "",
        ),
      ),
    )
    .toBe(true);
  await managedSection.getByRole("button", { name: "Try now", exact: true }).click();
  await expect(page).toHaveURL(/\/submit$/);
});

test("home managed recruitment uses the app link from a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#home-url").fill("shipping.example");

  const section = page.getByTestId("home-managed-recruitment-section");
  const action = section.getByRole("button", { name: "Try now", exact: true });
  await section.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport({ ratio: 1 });
  await action.focus();
  await action.press("Enter");
  await expect(page).toHaveURL(/\/submit$/);
  await expect(page.getByText("https://shipping.example")).toBeVisible();
});

test("home FAQ opens one answer at a time and supports keyboard navigation", async ({ page }) => {
  await page.goto("/");
  const faq = page.getByRole("region", { name: "Frequently asked questions" });
  const questions = faq.locator("summary");
  const answers = faq.locator("details p");
  await expect(questions).toHaveCount(6);
  await expect(questions.first()).toHaveText("Is Test4Test free to use?");
  await expect(answers.first()).toBeVisible();
  await expect(faq.locator("details[open]")).toHaveCount(1);

  await questions.nth(1).click();
  await expect(answers.first()).toBeHidden();
  await expect(answers.nth(1)).toBeVisible();
  await questions.nth(1).press("Tab");
  await expect(questions.nth(2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(answers.nth(1)).toBeHidden();
  await expect(answers.nth(2)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(faq.locator("details[open]")).toHaveCount(0);
  await expect(faq.getByRole("link", { name: "Email us" })).toHaveAttribute(
    "href",
    "mailto:support@test4test.io",
  );
});

test("home Trusted by section shows six Earn cards in an accessible horizontal loop", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?ds-home-trusted=1");

  const section = page.getByTestId("home-trusted-by-section");
  const track = page.getByTestId("home-trusted-by-track");
  const list = section.getByRole("list", { name: "Top tests available on Earn" });

  await expect(
    section.getByRole("heading", {
      level: 2,
      name: /^Trusted by \d[\d,]*\+ global startups$/,
    }),
  ).toBeVisible();
  await expect(list.getByRole("article")).toHaveCount(6);
  const logos = list.getByTestId("home-trusted-logo");
  await expect(logos).toHaveCount(6);
  for (const logo of await logos.all()) {
    await expect(logo).toHaveAttribute("aria-hidden", "true");
    await expect(logo).toHaveCSS("width", "24px");
    await expect(logo).toHaveCSS("height", "24px");
    await expect(logo.locator("img")).toHaveAttribute("alt", "");
    await expect(logo.locator("img")).toHaveCSS("visibility", "visible");
    expect(
      await logo.locator("img").evaluate((image) => (image as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);
  }
  await expect(list.getByText(/^(Web|iOS|Android)$/)).toHaveCount(0);
  await expect(list.getByRole("link", { name: "View test" })).toHaveCount(0);
  const openLinks = list.getByRole("link", { name: /^Open .+ test$/ });
  await expect(openLinks).toHaveCount(6);
  await expect(openLinks.first()).toHaveAttribute("href", /^\/test\//);
  for (const description of await section.locator("article p").all()) {
    await expect(description).toBeEmpty();
    await expect(description).toHaveCSS("display", "none");
  }
  const duplicateList = section.locator('ol[aria-hidden="true"]');
  for (const list of await duplicateList.all()) {
    await expect(list).not.toHaveAttribute("inert");
  }
  for (const link of await duplicateList.locator("a").all()) {
    await expect(link).toHaveAttribute("tabindex", "-1");
  }
  await expect(section.getByTestId("home-trusted-by-pause")).toHaveCount(0);

  const cardPositions = await list.locator("li").evaluateAll((items) =>
    items.slice(0, 2).map((item) => {
      const bounds = item.getBoundingClientRect();
      return { left: bounds.left, top: bounds.top };
    }),
  );
  expect(cardPositions[1]?.left).toBeGreaterThan(cardPositions[0]?.left ?? 0);
  expect(Math.abs((cardPositions[1]?.top ?? 0) - (cardPositions[0]?.top ?? 0))).toBeLessThan(1);

  await page.getByTestId("home-trusted-by-viewport").hover();
  await expect(track).toHaveCSS("animation-play-state", "running");
  const hoveredTransform = await track.evaluate((element) => getComputedStyle(element).transform);
  await expect
    .poll(() => track.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(hoveredTransform);

  const keyframes = await track.evaluate((element) =>
    element
      .getAnimations()
      .flatMap((animation) =>
        animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [],
      )
      .map((keyframe) => keyframe.transform),
  );
  expect(keyframes[0]).toContain("-");
  expect(keyframes[keyframes.length - 1]).toMatch(/0px|matrix\(1, 0, 0, 1, 0, 0\)/);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready);
    const appGaps = await section.locator("article a").evaluateAll((links) => {
      const bounds = links.map((link) => link.getBoundingClientRect());
      return bounds
        .slice(1)
        .map((bounds, index) => bounds.left - links[index].getBoundingClientRect().right);
    });
    expect(Math.min(...appGaps)).toBeGreaterThan(0);
    expect(Math.max(...appGaps) - Math.min(...appGaps)).toBeLessThanOrEqual(1);
    const cardHeights = await list
      .getByRole("article")
      .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().height));
    expect(Math.max(...cardHeights) - Math.min(...cardHeights)).toBeLessThanOrEqual(1);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await testInfo.attach(`trusted-by-${viewport.width}.png`, {
      body: await section.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    });
  }
});

for (const initialViewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
]) {
  test(`home Trusted by fills the viewport throughout its loop at ${initialViewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(initialViewport);
    let releaseFont!: () => void;
    const fontReady = new Promise<void>((resolve) => {
      releaseFont = resolve;
    });
    await page.route("**/fonts/geist/GeistVF.woff2*", async (route) => {
      await fontReady;
      await route.continue();
    });

    try {
      await page.goto("/?ds-home-trusted=1", { waitUntil: "domcontentloaded" });
      const section = page.getByTestId("home-trusted-by-section");
      const track = page.getByTestId("home-trusted-by-track");
      await expect(section).toBeVisible();

      const expectCoverage = async (progress: number) => {
        await track.evaluate((element, position) => {
          for (const animation of element.getAnimations()) {
            animation.pause();
            animation.currentTime = Number(animation.effect?.getTiming().duration) * position;
          }
        }, progress);
        await expect
          .poll(() =>
            track.evaluate((element) => {
              const viewport = element.parentElement!.getBoundingClientRect();
              const cards = Array.from(element.querySelectorAll("article"), (card) =>
                card.getBoundingClientRect(),
              );
              const links = Array.from(element.querySelectorAll("article a"), (link) =>
                link.getBoundingClientRect(),
              );
              const gaps = links.slice(1).map((bounds, index) => bounds.left - links[index].right);
              return (
                cards[0].left <= viewport.left + 1 &&
                cards[cards.length - 1].right >= viewport.right - 1 &&
                Math.min(...gaps) > 0 &&
                Math.max(...gaps) - Math.min(...gaps) <= 1
              );
            }),
          )
          .toBe(true);
      };

      // Check the first layout while the real font is still loading.
      await expectCoverage(0);
      releaseFont();
      await page.evaluate(() => document.fonts.ready);

      // Include both sides of the reset, not just the middle of the animation.
      for (const progress of [0, 0.25, 0.5, 0.75, 0.9999, 1, 1.0001]) {
        await expectCoverage(progress);
      }
      await expect(section.getByRole("list")).toHaveCount(1);
      await expect(section.getByRole("link")).toHaveCount(6);
      await expectCoverage(0);
      await section.screenshot({ path: testInfo.outputPath("filled-app-row.png") });

      if (initialViewport.width === 1440) {
        for (const viewport of [
          { width: 390, height: 844 },
          { width: 2560, height: 1440 },
          { width: 1440, height: 900 },
        ]) {
          await page.setViewportSize(viewport);
          await expectCoverage(0);
          await expectCoverage(0.9999);
        }
      }
    } finally {
      releaseFont();
    }
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  for (const duplicate of [false, true]) {
    test(`home Trusted by ${duplicate ? "duplicate" : "primary"} cards open a new tab from their body and padding at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);

      for (const target of ["body", "padding"]) {
        await page.goto("/?ds-home-trusted=1");
        const section = page.getByTestId("home-trusted-by-section");
        const track = page.getByTestId("home-trusted-by-track");
        await section.scrollIntoViewIfNeeded();
        // Inspect the leading duplicate and original without waiting for a complete cycle.
        await track.evaluate((element, showDuplicate) => {
          for (const animation of element.getAnimations()) {
            animation.pause();
            const duration = Number(animation.effect?.getTiming().duration);
            animation.currentTime = showDuplicate ? duration - 1 : 0;
          }
        }, duplicate);

        const list = duplicate
          ? section.locator('ol[aria-hidden="true"]').first()
          : section.getByRole("list", { name: "Top tests available on Earn" });
        const card = list.locator("article").first();
        const link = card.locator("a");
        const href = await link.getAttribute("href");
        const bounds = await card.boundingBox();
        if (!bounds || !href) throw new Error("Expected a visible card with an app link");
        const position = {
          x: bounds.width / 2,
          y: target === "body" ? bounds.height - 40 : bounds.height - 8,
        };
        await card.hover({ position });
        await expect(card).toHaveCSS("opacity", "1");
        await expect(track).toHaveCSS("animation-play-state", "running");
        expect(
          await card.evaluate((element, point) => {
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.x + point.x, rect.y + point.y);
            return hit ? getComputedStyle(hit).cursor : null;
          }, position),
        ).toBe("pointer");
        const newTabPromise = page.waitForEvent("popup");
        await card.click({ position });
        const newTab = await newTabPromise;
        await expect(newTab).toHaveURL(href);
        await expect(page).toHaveURL("/?ds-home-trusted=1");
        await newTab.close();
      }
    });
  }
}

test("home Trusted by cards open a new tab from the keyboard with a full-card focus ring", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?ds-home-trusted=1");
  const card = page
    .getByRole("list", { name: "Top tests available on Earn" })
    .getByRole("article")
    .first();
  const link = card.getByRole("link");
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Expected an app link");
  await link.focus();
  await expect(card).toHaveCSS("opacity", "1");
  await expect(card).toHaveCSS("outline-style", "solid");
  const newTabPromise = page.waitForEvent("popup");
  await link.press("Enter");
  const newTab = await newTabPromise;
  await expect(newTab).toHaveURL(href);
  await expect(page).toHaveURL("/?ds-home-trusted=1");
  await newTab.close();
});

test("home Trusted by section becomes a static scroller for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?ds-home-trusted=1");

  const section = page.getByTestId("home-trusted-by-section");
  const track = page.getByTestId("home-trusted-by-track");
  const viewport = page.getByTestId("home-trusted-by-viewport");

  await expect(section.getByTestId("home-trusted-by-pause")).toHaveCount(0);
  for (const duplicate of await section.locator('ol[aria-hidden="true"]').all()) {
    await expect(duplicate).toBeHidden();
  }
  await expect(track).toHaveCSS("animation-name", "none");
  await expect(viewport).toHaveCSS("overflow-x", "auto");
  await expect(
    section.getByRole("list", { name: "Top tests available on Earn" }).getByRole("article"),
  ).toHaveCount(6);
});

test("home Trusted by logos fall back to initials without changing card geometry or links", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/images/trusted-by/*.png", (route) => route.abort());
  await page.goto("/?ds-home-trusted=1");
  const list = page.getByRole("list", { name: "Top tests available on Earn" });
  const failed = list.getByTestId("home-trusted-logo").nth(1);
  await expect(failed.locator("img")).toHaveCount(0);
  await expect(failed).toHaveText(/\S/);
  await expect(failed).toHaveCSS("width", "24px");
  await expect(list.getByRole("link", { name: /^Open .+ test$/ })).toHaveCount(6);
  await page.goto("/?ds-home-trusted=1&ds-home-logos=missing");
  await expect(list.getByTestId("home-trusted-logo").locator("img")).toHaveCount(0);
  for (const logo of await list.getByTestId("home-trusted-logo").all())
    await expect(logo).toHaveText(/\S/);
  const firstLink = list.getByRole("link", { name: /^Open .+ test$/ }).first();
  await firstLink.focus();
  await expect(firstLink).toBeFocused();
  await expect(page.getByTestId("home-trusted-by-track")).toHaveCSS("animation-name", "none");
});

test("home Trusted by long titles fit beside logos and keep equal card heights", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?ds-home-trusted=1&ds-home-logo-title=long");
  const list = page.getByRole("list", { name: "Top tests available on Earn" });
  const longCard = list
    .getByRole("article")
    .filter({ hasText: "Launch Loom collaborative planning workspace" });
  await expect(longCard.getByRole("heading")).toHaveText(
    "Launch Loom collaborative planning workspace for growing product teams",
  );
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(longCard.getByTestId("home-trusted-logo")).toHaveCSS("width", "24px");
    const heights = await list
      .getByRole("article")
      .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test("public audience selection reaches the tester landing route", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Get paid to test" }).first().click();
  await expect(page).toHaveURL(/\/get-paid-to-test$/);
  const header = page.getByRole("banner");
  await expect(header.getByText("Get started", { exact: true })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Make over $22/hour testing websites and apps",
    }),
  ).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Get started" }).click();
  await expect(page).toHaveURL("/get-paid-to-test/signup");
});

test("test-account sign-in exposes the passcode state and recovery path", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);

  const brand = page.getByRole("link", { name: "Test4Test home" });
  const card = page.locator(".sign-in-panel");
  await expect(brand).toBeVisible();
  await expect(card).toBeVisible();

  const brandPosition = await brand.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { center: bounds.left + bounds.width / 2, top: bounds.top };
  });
  const cardPosition = await card.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { center: bounds.left + bounds.width / 2, top: bounds.top };
  });
  expect(Math.abs(brandPosition.center - cardPosition.center)).toBeLessThan(0.5);
  expect(brandPosition.top).toBeLessThan(cardPosition.top);

  const email = page.getByRole("textbox", { name: "Email address" });
  await email.fill("avery@demo.test4test.app");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(brand).toBeVisible();
  await expect(page.getByRole("heading", { name: "Enter test passcode" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Test account passcode" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify and continue" })).toBeDisabled();
  await page.getByRole("button", { name: "Change email" }).click();
  await expect(page.getByRole("textbox", { name: "Email address" })).toHaveValue(
    "avery@demo.test4test.app",
  );
});

test("creator validates links and supports up to five editable recording tasks", async ({
  page,
}) => {
  await page.goto("/submit");
  await page.locator("#website-link").fill("http://localhost");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#website-link")).toHaveAttribute("aria-invalid", "true");
  await page.locator("#website-link").fill("shop.example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Review test" }).click();
  await expect(page.getByLabel("Step 1")).toHaveAttribute("aria-invalid", "true");
  for (let i = 0; i < 5; i++) {
    if (i) await page.getByRole("button", { name: "Add another step" }).click();
    await page.locator("#instruction-step-" + i).fill("Task " + (i + 1));
  }
  await expect(page.getByRole("button", { name: "Add another step" })).toHaveCount(0);
  await page.getByRole("button", { name: "Remove Step 3" }).click();
  await page.getByRole("button", { name: "Review test" }).click();
  await expect(page.locator("#app-name")).toHaveValue("Shop");
  await expect(page.getByRole("textbox", { name: /^Step \d/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Add another step|Remove Step/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Add another link" }).click();
  await page.locator("#ios-link").fill("apps.apple.com/app/shop");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("#instruction-step-2")).toHaveValue("Task 4");
  await page.getByRole("button", { name: "Review test" }).click();
  await expect(page.locator("#ios-link")).toHaveValue("apps.apple.com/app/shop");
  await expect(page.getByRole("heading", { name: "Review your test" })).toBeVisible();
});

test("legacy submission drafts migrate to the first missing three-step stage", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "test4test-submit-flow-resume:v1",
      JSON.stringify({
        version: 1,
        phase: "wizard",
        currentStep: 4,
        draft: {
          productName: "Legacy draft",
          productTypes: ["ios"],
          description: "Preserved description",
          targetAudience: "Obsolete audience choice",
          instructions: "Browse the home page and note anything confusing.",
          accessLinks: { ios: "apps.apple.com/app/example" },
          requiresRecording: false,
          needsGooglePlayClosedTesters: true,
          googlePlayClosedTestInstructions: "Obsolete closed-test instructions",
          questionMode: "custom",
        },
        updatedAt: new Date().toISOString(),
      }),
    );
  });

  await page.goto("/submit");
  await expect(
    page.getByRole("heading", { name: "Where can testers open your app?" }),
  ).toBeVisible();
  await expect(page.getByText("Google Play closed test")).toHaveCount(0);

  await page
    .getByRole("textbox", { name: "Paste your app, website or prototype link" })
    .fill("legacy.example.com");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Give testers tasks or ask questions",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Draft steps with AI" }),
  ).toHaveAccessibleDescription("Generate them based on your link");
  await expect(page.getByRole("textbox", { name: "Step 1" })).toHaveValue(
    "Browse the home page and note anything confusing.",
  );

  await page.getByRole("button", { name: "Review test" }).click();
  await expect(page.locator("#app-name")).toHaveValue("Legacy draft");
  await expect(page.getByRole("textbox", { name: "iOS app link" })).toHaveValue(
    "apps.apple.com/app/example",
  );

  const migratedResume = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem("test4test-submit-flow-resume:v1") ?? "null"),
  );
  expect(migratedResume).toMatchObject({
    version: 3,
    draft: {
      requiresRecording: true,
      needsGooglePlayClosedTesters: false,
      questionMode: "general",
    },
  });
});

test("Earn edit deep links open owned paused apps and clean the URL after close or save", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    window.localStorage.setItem("test4test:earn-platform-filter-confirmed:user-mateo", "true");
  });
  await page.goto("/earn?edit=submission-palette&ds-user=user-mateo&ds-no-live=1");

  const editDialog = page.getByRole("dialog", { name: "Edit app" });
  await expect(editDialog).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(editDialog).not.toBeVisible();
  expect(new URL(page.url()).searchParams.has("edit")).toBe(false);

  await page.goto("/earn?edit=submission-palette&ds-user=user-mateo&ds-no-live=1");
  await expect(editDialog).toBeVisible();
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(editDialog).not.toBeVisible();
  expect(new URL(page.url()).searchParams.has("edit")).toBe(false);
});

test("Earn edit switches among owned tests and protects unsaved changes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.localStorage.setItem("test4test:earn-platform-filter-confirmed:user-mateo", "true");
  });
  await page.goto("/earn?edit=submission-palette&ds-user=user-mateo&ds-multiple-tests=1");

  const editDialog = page.getByRole("dialog", { name: "Edit app" });
  const testSelect = editDialog.getByLabel("Test", { exact: true });
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByText("Edit app", { exact: true })).toHaveClass("ds-sr-only");
  await expect(
    editDialog.getByText("Update the app details, resource links, and tester instructions."),
  ).toHaveCount(0);
  const accessibilityResults = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(accessibilityResults.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await expect(testSelect.locator("option")).toHaveText([
    "Palette Pilot (currently in use)",
    "Palette Pilot Mobile (pending review)",
    "Palette Pilot Beta",
  ]);

  await testSelect.selectOption("submission-palette-beta");
  await expect(editDialog.getByRole("button", { name: "Use this test" })).toBeVisible();
  await editDialog.getByRole("button", { name: "Use this test" }).click();
  await expect(
    editDialog.getByRole("heading", {
      name: "Are you sure you want to swap to Palette Pilot Beta?",
    }),
  ).toBeFocused();
  await expect(
    editDialog.getByText(
      "Your current test will stop receiving feedback from the earn page. However, you'll continue receiving feedback from any links you've shared.",
    ),
  ).toBeVisible();
  await editDialog.getByRole("button", { name: "Use this test" }).click();
  await expect(page.getByText("Earn test updated", { exact: true })).toBeVisible();
  await expect(testSelect).toHaveValue("submission-palette-beta");
  await expect(testSelect.locator('option[value="submission-palette-beta"]')).toHaveText(
    "Palette Pilot Beta (currently in use)",
  );

  await testSelect.selectOption("submission-palette-review");
  await expect(editDialog.getByText(/pending review and cannot be used on Earn yet/)).toBeVisible();
  await expect(editDialog.getByRole("button", { name: "Use this test" })).toHaveCount(0);

  await editDialog.getByRole("textbox", { name: "App name" }).fill("Unsaved mobile name");
  await testSelect.selectOption("submission-palette");
  await expect(
    editDialog.getByRole("heading", { name: "Discard changes to Palette Pilot Mobile?" }),
  ).toBeFocused();
  await editDialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(editDialog.getByRole("textbox", { name: "App name" })).toHaveValue(
    "Unsaved mobile name",
  );
  await testSelect.selectOption("submission-palette");
  await editDialog.getByRole("button", { name: "Discard and continue" }).click();
  await expect(testSelect).toHaveValue("submission-palette");
  await expect(editDialog.getByRole("textbox", { name: "App name" })).toHaveValue("Palette Pilot");

  await editDialog.getByRole("textbox", { name: "App name" }).fill("Another unsaved name");
  await editDialog.getByRole("button", { name: "Add test" }).click();
  await expect(
    editDialog.getByRole("heading", { name: "Discard changes to Palette Pilot?" }),
  ).toBeVisible();
  await editDialog.getByRole("button", { name: "Discard and continue" }).click();
  await expect(page).toHaveURL(/\/submit$/);
});

test("Earn edit deep links reject missing or unauthorized apps and require sign in", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("test4test:earn-platform-filter-confirmed:user-mateo", "true");
  });

  for (const submissionId of ["missing-submission", "submission-pantry"]) {
    await page.goto(`/earn?edit=${submissionId}&ds-user=user-mateo`);
    await expect(page.getByText("App could not be opened", { exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.has("edit")).toBe(false);
  }

  await page.goto("/earn?edit=submission-palette");
  await expect(page).toHaveURL(/\/sign-in\?/);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe("/earn?edit=submission-palette");
});

test("Share page saves, resets, copies, and previews the current live test", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as Window & { __copiedShareText?: string }).__copiedShareText = value;
        },
      },
    });
  });
  await page.goto("/share?ds-user=user-mateo");

  await expect(page.getByRole("heading", { level: 1, name: "Share" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Share" }),
  ).toHaveAttribute("aria-current", "page");

  const shareLink = page.getByRole("textbox", { name: "Share test link" });
  await expect(shareLink).toHaveValue(/\/test\/palette-pilot$/);
  await shareLink.focus();
  await expect
    .poll(() =>
      shareLink.evaluate(
        (element) =>
          element instanceof HTMLInputElement &&
          element.selectionStart === 0 &&
          element.selectionEnd === element.value.length,
      ),
    )
    .toBe(true);

  const preview = page.getByRole("region", { name: "Shared test preview" });
  await expect(preview.getByText("palettepilot.app", { exact: true })).toBeVisible();
  await expect(
    preview.getByText("Create a board and inspect how easy it is to add references."),
  ).toBeVisible();
  await expect(preview.getByRole("heading", { name: /How easy was it/ })).toHaveCount(0);
  await expect(preview.getByText("This session needs a screen and voice recording.")).toBeVisible();

  const message = page.getByRole("textbox", { name: "Add a custom message (optional)" });
  await message.fill("Please review the board-building flow");
  await expect(page.getByText("Message saved.")).toBeVisible();
  await expect(
    preview.getByRole("heading", { level: 3, name: "Please review the board-building flow" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(page.getByText("The public test link is ready to paste.")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as Window & { __copiedShareText?: string }).__copiedShareText ?? "",
      ),
    )
    .toMatch(/\/test\/palette-pilot$/);

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(preview.getByRole("heading", { level: 3, name: /Congrats!/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset" })).toHaveCount(0);
});

test("Share page explains clipboard failure without hiding the manual link", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Clipboard unavailable");
        },
      },
    });
    document.execCommand = () => false;
  });
  await page.goto("/share?ds-user=user-mateo");

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copy failed" })).toBeVisible();
  await expect(
    page.getByText("We couldn't copy the link. Select the link above and copy it manually."),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Share test link" })).toBeVisible();
});

test("Share page redirects guests and guides members without a live test", async ({ page }) => {
  await page.goto("/share");
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fshare$/);

  await page.goto("/share?ds-user=user-mateo&ds-no-live=1");
  await expect(
    page.getByRole("heading", { level: 2, name: "No live test to share" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Submit an app" })).toHaveAttribute(
    "href",
    "/submit",
  );
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`Analytics opens selected recordings and exposes reports at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/analytics?ds-user=user-mateo&ds-recordings=2");

    if (viewport.width >= 768) {
      const navigation = page.getByRole("navigation", { name: "Primary" });
      await expect(navigation.getByRole("link")).toHaveText([
        "Earn",
        "My tests",
        "Share",
        "Feedback",
      ]);
      await expect(navigation.getByRole("link", { name: "Feedback" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    }
    await expect(page.getByRole("heading", { level: 1, name: "Transcript report" })).toBeVisible();
    await expect(
      page.getByText("2 of 2 transcripts ready for Palette Pilot.", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy report" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download report" })).toBeEnabled();

    const viewRecordings = page.getByRole("link", { name: "View recordings", exact: true });
    await expect(viewRecordings).toHaveAttribute(
      "href",
      "/recordings?ds-user=user-mateo&ds-recordings=2",
    );

    await expect(page.getByRole("link", { name: /^Recording/ })).toHaveCount(0);
    await expect(page.getByText(/^Recording [12]$/)).toHaveCount(0);
    await expect(page.getByText(/^Preview from /)).toHaveCount(0);
    // Recording cards now open playback directly without loading thumbnail images.
    await expect(
      page.getByRole("region", { name: "Recordings" }).getByRole("listitem"),
    ).toHaveCount(2);
    await expect(page.getByRole("button", { name: /^Play Recording/ })).toHaveCount(2);
    await expect(page.locator("video")).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`analytics-${viewport.width}.png`),
      fullPage: true,
    });

    const firstPlay = page.getByRole("button", { name: "Play Recording 1: Palette Pilot" });
    await firstPlay.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      /\/recordings\?ds-user=user-mateo&ds-recordings=2&response=response-palette-2$/,
    );
    await expect(page.getByText("Recording 1 of 2", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Recording 1 of 2: Palette Pilot", { exact: true })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(1);

    await page.goBack();
    await page.getByRole("button", { name: "Play Recording 2: Palette Pilot" }).click();
    await expect(page).toHaveURL(
      /\/recordings\?ds-user=user-mateo&ds-recordings=2&response=response-palette-1$/,
    );
    await expect(page.getByText("Recording 2 of 2", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Recording 2 of 2: Palette Pilot", { exact: true })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(1);
    await page.screenshot({
      path: testInfo.outputPath(`selected-recording-${viewport.width}.png`),
      fullPage: true,
    });

    await page.goBack();
    await viewRecordings.click();
    await expect(page).toHaveURL(/\/recordings\?/);
    await expect(page.getByText("Recording 1 of 2", { exact: true })).toBeVisible();
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`Analytics hides the report without recordings at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/analytics?ds-user=user-mateo&ds-recordings=1");
    await expect(page.getByRole("button", { name: "Copy report" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download report" })).toBeEnabled();
    await expect(page.getByRole("link", { name: "View recordings", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Play Recording/ })).toHaveCount(1);
    await expect(page.getByText("Recording 1", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/^Preview from /)).toHaveCount(0);

    await page.goto("/analytics?ds-user=user-mateo");
    await expect(page.getByText(/You have no recordings\./)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Transcript report" })).toHaveCount(0);
    await expect(
      page.getByText("Your transcript report will appear here when you have a recording.", {
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy report" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Download report" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Analyze" })).toHaveClass(
      "ds-sr-only",
    );
    await expect(page.getByRole("heading", { level: 2, name: "View recordings" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Recording/ })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: testInfo.outputPath(`analytics-empty-${viewport.width}.png`),
      fullPage: true,
    });
  });
}

test("Recording view opens the latest video and browses available recordings", async ({ page }) => {
  await page.goto("/analytics?ds-user=user-mateo&ds-recordings=2");
  await page.getByRole("link", { name: "View recordings", exact: true }).click();

  await expect(page).toHaveURL(/\/recordings\?ds-user=user-mateo&ds-recordings=2$/);
  await expect(page.getByRole("heading", { level: 1, name: "Palette Pilot" })).toBeVisible();
  await expect(page.getByText("Recording view", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Review your latest recording and move through earlier sessions.", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.getByText("Recording 1 of 2", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Recording 1 of 2: Palette Pilot", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Recording transcript", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Transcript unavailable", { exact: true })).toBeVisible();

  const previous = page.getByRole("button", { name: "Previous recording" });
  const next = page.getByRole("button", { name: "Next recording" });
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();

  await next.click();
  await expect(page).toHaveURL(/response=response-palette-1/);
  await expect(page.getByText("Recording 2 of 2", { exact: true })).toBeVisible();
  await expect(previous).toBeEnabled();
  await expect(next).toBeDisabled();

  await previous.click();
  await expect(page).toHaveURL(/response=response-palette-2/);
  await expect(page.getByText("Recording 1 of 2", { exact: true })).toBeVisible();
});

test("Recording view preserves invalid selections and exposes empty and error states", async ({
  page,
}) => {
  await page.goto("/recordings?ds-user=user-mateo&ds-recordings=2&response=missing-recording");
  await expect(page).toHaveURL(/response=missing-recording/);
  await expect(page.getByRole("heading", { name: "Recording unavailable" })).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);

  await page.goto("/recordings?ds-user=user-mateo");
  await expect(
    page.getByRole("heading", { level: 2, name: "No recordings available" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to analytics" })).toHaveAttribute(
    "href",
    "/analytics",
  );

  await page.goto("/recordings?ds-user=user-mateo&ds-recordings=1&ds-recording-error=1");
  await expect(page.getByRole("alert")).toContainText("Recording unavailable");
  await expect(page.getByRole("button", { name: "Reload video" })).toBeVisible();
});

test("Recording view redirects guests with the complete return URL", async ({ page }) => {
  await page.goto("/recordings?response=response-palette-1");
  await expect(page).toHaveURL(
    /\/sign-in\?returnTo=%2Frecordings%3Fresponse%3Dresponse-palette-1$/,
  );
});

test("Analytics redirects guests to sign in and stays out of guest navigation", async ({
  page,
}) => {
  await page.goto("/analytics");
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fanalytics$/);
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Analytics" }),
  ).toHaveCount(0);

  await page.goto("/");
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Analytics" }),
  ).toHaveCount(0);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`Earn saves platform preferences and applies desktop visit defaults at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/earn?ds-user=user-avery");

    const dialog = page.getByRole("dialog", {
      name: "What platforms can you reliably access?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("checkbox")).toHaveCount(3);
    await page.screenshot({ path: testInfo.outputPath("platform-preferences.png") });

    const websites = dialog.getByRole("checkbox", { name: "Websites" });
    await websites.focus();
    await page.keyboard.press("Space");
    await expect(websites).not.toBeChecked();

    await dialog.getByRole("button", { name: "Save preferences" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText("Sort by", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Filters", exact: true }).press("Enter");
    await expect(page.getByRole("group", { name: "Choose platforms you can test" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Web", exact: true })).not.toBeChecked();

    await page.reload();
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
    await expect(dialog).not.toBeVisible();

    if (viewport.width === 390) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page
        .getByRole("navigation", { name: "Account" })
        .getByRole("button", { name: "Sign out" })
        .click();
    } else {
      await page.getByRole("button", { name: "Profile menu" }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
    }
    if (viewport.width === 390) {
      await page.getByRole("button", { name: "Open navigation" }).click();
    }
    await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
    await page.goto("/");
    await page.goto("/earn?ds-user=user-avery");
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
    await expect(dialog).not.toBeVisible();
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    // Both viewport sizes use a desktop browser. Saved onboarding stays confirmed,
    // while a new desktop visit intentionally starts with website tests.
    await expect(page.getByRole("checkbox", { name: "Web", exact: true })).toBeChecked();
    await page.screenshot({ path: testInfo.outputPath("saved-preferences-return-visit.png") });
  });
}

test("legacy My Feedback URLs redirect to supported destinations and preserve queries", async ({
  page,
}) => {
  await page.goto("/my-tests?ds-user=user-mateo&source=legacy");
  await expect(page).toHaveURL(/\/analytics\?/);
  expect(new URL(page.url()).searchParams.get("source")).toBe("legacy");

  await page.goto(
    "/my-tests/submission-palette?response=response-palette-2&ds-user=user-mateo&ds-recordings=2",
  );
  await expect(page).toHaveURL(/\/recordings\?/);
  const redirectedUrl = new URL(page.url());
  expect(redirectedUrl.searchParams.get("response")).toBe("response-palette-2");
  expect(redirectedUrl.searchParams.get("ds-recordings")).toBe("2");

  await page.goto("/my-tests/submission-palette?response=response-palette-2");
  await expect(page).toHaveURL(/\/sign-in\?/);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(
    "/recordings?response=response-palette-2",
  );
});

test("recording permission denial provides recovery guidance and keeps start disabled", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => {
          throw new DOMException("Permission denied", "NotAllowedError");
        },
        getDisplayMedia: async () => {
          throw new DOMException("Permission denied", "NotAllowedError");
        },
      },
    });
  });
  await page.goto("/test/submission-palette?ds-user=user-avery&ds-recording=1");
  const enableMicrophone = page.getByRole("button", { name: "Enable microphone" });
  await enableMicrophone.click();
  await expect(
    page
      .getByText(
        "Allow microphone access so you can choose a microphone before starting the test.",
        { exact: true },
      )
      .first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Get started" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Share screen" })).toBeDisabled();
  await expect(page.getByText("Prepare to think out loud", { exact: true })).toBeVisible();
});

test("test report dialog is keyboard-dismissible and restores focus", async ({ page }) => {
  await page.goto("/test/submission-palette?ds-user=user-avery");
  const trigger = page.getByRole("button", { name: "Report" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: /Report/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Report reason" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("admin decisions require an explicit confirmation and support cancel", async ({ page }) => {
  await page.goto("/admin?ds-user=user-avery&ds-reports=1");
  const decision = page.getByRole("button", { name: "Test is OK" }).first();
  await decision.click();
  await expect(page.getByRole("button", { name: "Confirm test is OK" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Confirm test is OK" })).not.toBeVisible();
  await expect(decision).toBeVisible();
});

test("email previews expose every required transactional state", async ({ page }) => {
  await page.goto("/email-preview?ds-user=user-avery");
  await expect(page.getByRole("heading", { level: 1, name: "Email preview" })).toBeVisible();
  await expect(page.getByText("OTP delivery email")).toBeVisible();
  await expect(page.getByText("Plain feedback email")).toBeVisible();
  await expect(page.getByText("Reminder stage 1")).toBeVisible();
  await expect(page.getByText("Reminder stage 2")).toBeVisible();
  await expect(page.getByText("Final reminder")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Analytics" })).toHaveCount(4);
});
test("tester signup validates each step and exposes technology help to keyboard users", async ({
  page,
}) => {
  await page.goto("/get-paid-to-test/signup");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("link", { name: "Enter your first name." })).toBeVisible();
  await page.getByRole("textbox", { name: "First name" }).fill("Taylor");
  await page.getByRole("button", { name: "Continue" }).click();

  const stateSelect = page.getByRole("combobox", { name: "State (optional)" });
  await expect(stateSelect).toBeDisabled();
  await page.getByRole("combobox", { name: "Country" }).selectOption("US");
  await expect(stateSelect).toBeEnabled();
  await stateSelect.selectOption("New York");
  await page.getByRole("button", { name: "Continue" }).click();

  const technologyHelp = page.getByRole("button", {
    name: "About technology proficiency",
  });
  await technologyHelp.focus();
  await expect(page.getByRole("tooltip")).toContainText(
    "Founders need feedback from both technical and non-technical people",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toBeHidden();

  await page.getByRole("radio", { name: "Moderately proficient" }).check();
  await page.getByRole("checkbox", { name: "Computer" }).check();
  await page.getByRole("checkbox", { name: "iOS" }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("radio", { name: "Full time" }).check();
  const workArea = page.getByRole("combobox", {
    name: "Which area best describes your work?",
  });
  await expect(workArea).toBeVisible();
  await workArea.selectOption("software_development");
  await page.getByRole("radio", { name: "Student" }).check();
  await expect(workArea).toBeHidden();
  await page.getByRole("radio", { name: "Full time" }).check();
  await expect(
    page.getByRole("combobox", { name: "Which area best describes your work?" }),
  ).toHaveValue("");

  await page
    .getByRole("combobox", { name: "Which area best describes your work?" })
    .selectOption("software_development");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "What email should you use to sign in?" }),
  ).toBeFocused();
});

test("tester role routing exposes only Earn, Profile, and test routes", async ({ page }) => {
  await page.goto("/analytics?ds-tester=locked");
  await expect(page).toHaveURL(/\/earn\?ds-tester=locked/);
  await expect(page.getByRole("heading", { name: "Your paid-test progress" })).toBeVisible();

  const primaryNavigation = page.getByRole("navigation", { name: "Primary" });
  await expect(primaryNavigation.getByRole("link", { name: "Earn" })).toBeVisible();
  await expect(primaryNavigation.getByRole("link", { name: "Share" })).toHaveCount(0);
  await expect(primaryNavigation.getByRole("link", { name: "Analytics" })).toHaveCount(0);

  await page.goto("/profile?ds-tester=locked");
  await expect(page.getByRole("heading", { name: "Your tester profile" })).toBeVisible();
  await expect(page.getByText(/Submit your app/i)).toHaveCount(0);

  await page.goto("/test/submission-trail/success?ds-tester=locked");
  await expect(page.getByRole("link", { name: "Return to Earn" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View analytics" })).toHaveCount(0);
});

test("tester Earn separates locked progress from unlocked paid availability", async ({ page }) => {
  await page.goto("/earn?ds-tester=locked");
  await expect(page.getByText("Credited tests: 1 of 2")).toBeVisible();
  await expect(page.getByText("5-star ratings: 1 of 2")).toBeVisible();
  await expect(page.getByText("Paid test", { exact: true })).toHaveCount(0);

  await page.goto("/earn?ds-tester=unlocked&ds-paid=1");
  await expect(page.getByRole("heading", { name: "Paid tests unlocked" })).toBeVisible();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("checkbox", { name: "iOS", exact: true }).check();
  await expect(page.getByRole("heading", { name: "Paid Research Preview" })).toBeVisible();
  await expect(page.getByText("Paid test", { exact: true })).toBeVisible();

  await page.goto("/earn?ds-tester=unlocked");
  await expect(
    page.getByRole("heading", { name: "No paid tests are available right now" }),
  ).toBeVisible();
  await expect(
    page.getByText("Test4Test will email you when a new matching paid test appears."),
  ).toBeVisible();
});
