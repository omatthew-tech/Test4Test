import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function begin(page: Page, domain = "shop.example") {
  await page.goto("/");
  await page.getByLabel("Paste your app, website or prototype link").fill(domain);
  await page.getByRole("button", { name: "Generate test" }).click();
  await expect(page.getByLabel("Step 1")).toBeVisible();
}
for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(
    "guest publishes, returns and claims one test at " + viewport.width,
    async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async () => {
              throw Error("denied");
            },
          },
        });
        document.execCommand = () => {
          throw new Error("denied");
        };
      });
      await begin(page);
      await page.getByRole("button", { name: "Draft steps with AI" }).click();
      await expect(page.getByRole("textbox", { name: "Step 3" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Generate again" })).toBeVisible();
      await expect(page.getByText(/AI suggested steps/)).toHaveCount(0);
      await page.locator("#instruction-step-0").fill("Look for fresh apples.");
      await page.getByRole("button", { name: "Review test" }).click();
      await page.locator("#app-name").fill("Local market");
      await expect(page.getByRole("textbox", { name: /^Step \d/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Add another step" })).toHaveCount(0);
      await page.reload();
      await expect(page.locator("#app-name")).toHaveValue("Local market");
      await expect(page.getByRole("textbox", { name: /^Step \d/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Create my test" }).click();
      await expect(
        page.getByRole("heading", { name: "Congratulations on creating your first test!" }),
      ).toBeVisible();
      await expect(page.getByLabel("Share test link")).toHaveValue(/\/test\/local-market$/);
      await page.getByRole("button", { name: "Copy link" }).click();
      await expect(page.getByRole("status")).toContainText("selected");
      await expect(page.locator("body")).toHaveJSProperty("scrollWidth", viewport.width);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath("created.png"), fullPage: true });
      await page.getByRole("button", { name: "Skip for now" }).click();
      await expect(page).toHaveURL(/\/earn$/);
      await page.goto("/my-tests");
      await expect(page.getByText("Local market", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Edit", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "Edit app" });
      await expect(editor.getByRole("textbox", { name: "Step 1" })).toHaveValue(
        "Look for fresh apples.",
      );
      await editor.getByRole("textbox", { name: "App name" }).fill("Fruit market");
      await editor.getByRole("button", { name: "Save changes" }).click();
      await expect(editor).toBeHidden();
      await page.goto("/my-tests");
      await expect(page.getByText("Fruit market", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "View recordings" }).click();
      await expect(page).toHaveURL(/\/recordings\?submission=/);
      await page.goto("/submit");
      await expect(page.getByRole("heading", { name: "You already have a test" })).toBeVisible();
      await page.getByRole("link", { name: "Claim with email", exact: true }).last().click();
      await page.getByLabel("Email address").fill("owner@example.test");
      await page.getByRole("button", { name: "Send one-time code" }).click();
      await page.getByLabel("One-time passcode").fill("123456");
      await page.getByRole("button", { name: "Verify and continue" }).click();
      await expect(page).toHaveURL(/\/earn$/);
      await page.goto("/submit");
      await expect(page.locator("#website-link")).toBeVisible();
    },
  );
}
test("Generate again follows the saved draft and preserves edits until confirmed", async ({
  page,
}) => {
  await begin(page);
  await page.getByRole("button", { name: "Draft steps with AI" }).click();
  const again = page.getByRole("button", { name: "Generate again" });
  await expect(again).toBeVisible();
  const first = page.getByLabel("Step 1");
  await expect(first).toHaveValue(/first impression of the home page\? How do you feel about/);
  await expect(page.getByRole("textbox", { name: "Step 2" })).toHaveValue(
    /Find something you’d consider buying/,
  );
  await expect(page.getByRole("textbox", { name: "Step 3" })).toHaveValue(
    /magic wand, what would you change/,
  );
  const original = await first.inputValue();
  await first.fill("Find apples for a picnic.");
  await page.reload();
  await again.click();
  await page.getByRole("button", { name: "Keep my steps" }).click();
  await expect(first).toHaveValue("Find apples for a picnic.");
  await again.click();
  await page.getByRole("button", { name: "Replace steps", exact: true }).click();
  await expect(first).toHaveValue(original);
  await expect(again).toBeVisible();
  await expect(page.getByText(/AI suggested steps/)).toHaveCount(0);
});

test("guest preserves manual tasks after failure and can decline a replacement", async ({
  page,
}) => {
  await begin(page, "unreachable.example");
  await page.getByLabel("Step 1").fill("Find the price.");
  await page.getByRole("button", { name: "Draft steps with AI" }).click();
  await page.getByRole("button", { name: "Keep my steps" }).click();
  await page.getByRole("button", { name: "Draft steps with AI" }).click();
  await page.getByRole("button", { name: "Replace steps", exact: true }).click();
  await expect(page.getByText(/We couldn’t read this page/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Draft steps with AI" })).toBeVisible();
  await expect(page.getByLabel("Step 1")).toHaveValue("Find the price.");
  await page.getByRole("button", { name: "Review test" }).click();
  await expect(page.getByText(/We couldn’t read this page/)).toBeVisible();
  await expect(page.locator("#app-name")).toHaveValue("Unreachable");
  await expect(page.getByLabel("Step 1")).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Step 1")).toHaveValue("Find the price.");
  await page.getByRole("button", { name: "Review test" }).click();
  await page.getByRole("button", { name: "Create my test" }).click();
  await page.getByRole("button", { name: "Sign up with email" }).click();
  await expect(page).toHaveURL(/\/claim$/);
});
test("guest confirms an existing account before combining", async ({ page }) => {
  await page.goto("/claim?existing=1&ds-guest=1");
  await page.getByLabel("Email address").fill("member@example.test");
  await page.getByRole("button", { name: "Send one-time code" }).click();
  await page.getByLabel("One-time passcode").fill("000000");
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByText("Check the code and try again.")).toBeVisible();
  await page.getByLabel("One-time passcode").fill("123456");
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByText(/remaining credits/)).toBeVisible();
  await page.getByRole("button", { name: "Combine tests and credits" }).click();
  await expect(page).toHaveURL(/\/earn$/);
});
test("homepage visitors can sign in from the header", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "My tests" })).toHaveCount(0);
  await header.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByLabel("Email address")).toBeVisible();
});
test("public search grants no owner controls and offers sign in", async ({ page }) => {
  await page.goto("/my-tests");
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).last()).toBeVisible();
  await page.getByLabel("App name or URL").fill("river.example");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: "Open test" })).toHaveAttribute(
    "href",
    "/test/river-studio",
  );
  await expect(page.getByRole("link", { name: /claim|edit|recordings/i })).toHaveCount(0);
});
test("signed-in creator publishes directly without email", async ({ page }) => {
  await page.goto("/submit?ds-user=user-mateo");
  await page.locator("#website-link").fill("shop.example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Step 1").fill("Compare delivery options.");
  await page.getByRole("button", { name: "Review test" }).click();
  await page.getByRole("button", { name: "Create my test" }).click();
  await expect(page.getByRole("button", { name: "Go to Earn" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My tests", exact: true })).toHaveCount(0);
  await expect(page.getByText("Skip for now")).toHaveCount(0);
});
