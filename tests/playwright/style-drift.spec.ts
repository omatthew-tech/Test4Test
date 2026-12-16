import { expect, test } from "@playwright/test";

test("application fields retain canonical resting and focus borders", async ({ page }) => {
  await page.goto("/sign-in");
  const email = page.getByRole("textbox", { name: "Email address" });
  await expect(email).toHaveCSS("border-color", "rgb(217, 223, 227)");
  await email.focus();
  await expect(email).toHaveCSS("border-color", "rgb(0, 123, 174)");
});

test("profile actions retain destructive emphasis and dialog focus behavior", async ({ page }) => {
  await page.goto("/profile?ds-user=user-avery");
  const remove = page.getByRole("button", { name: "Delete account", exact: true });
  await expect(remove).toHaveCSS("font-size", "14px");
  await expect(remove).toHaveCSS("background-color", "rgb(184, 58, 75)");
  await remove.hover();
  await expect(remove).toHaveCSS("background-color", "rgb(152, 44, 60)");
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Confirm account deletion" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Yes, delete my account" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
});

test("shared recordings use the same labeled player controls as clips", async ({ page }) => {
  await page.goto("/recordings/shared#demo-response-palette-1");
  const player = page.getByRole("group", { name: "Palette Pilot recording player" });
  await expect(player).toBeVisible();
  await expect(player.getByRole("slider", { name: "Playback position" })).toBeVisible();
  await expect(player.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
});

test("admin error content stays inside the page at the minimum viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/admin?ds-user=user-avery");
  await expect(page.getByText("Experiment unavailable")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
