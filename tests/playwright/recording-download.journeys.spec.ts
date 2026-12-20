import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`downloads the recording from the player and from the failure state at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const failed of [false, true]) {
      await page.goto(
        `/recordings?ds-user=user-mateo&ds-recordings=2&ds-recording-error=${Number(failed)}`,
      );
      const button = page.getByRole("button", { name: "Download recording" });
      await expect(button).toBeVisible();
      await expect(page.getByRole("button", { name: "Reload video" })).toHaveCount(failed ? 1 : 0);
      await expect(page.getByRole("group", { name: "Rate video" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({
        path: testInfo.outputPath(`download-${width}-${failed ? "error" : "ready"}.png`),
        fullPage: true,
      });
      const pending = page.waitForEvent("download");
      await button.click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe("fixture-recording.mp4");
      expect(await download.failure()).toBeNull();
      await expect(page).toHaveURL(/\/recordings\?/);
    }
  });
}

test("recovering a video does not reopen the feedback or lose its position", async ({ page }) => {
  await page.goto("/recordings?ds-user=user-mateo&ds-recordings=2&ds-recording-media=demo");
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 1;
    v.muted = true;
    v.dataset.beforeRecovery = "yes";
    v.dispatchEvent(new Event("error"));
  });
  await expect(page.locator("video[data-before-recovery]")).toHaveCount(0);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(1, 1);
  await expect(video).toHaveJSProperty("muted", true);
  await expect(video).toHaveJSProperty("paused", true);
  await video.evaluate((element) => element.dispatchEvent(new Event("error")));
  await expect(page.getByRole("button", { name: "Reload video" })).toBeVisible();
});

test("shared playback can recover without offering owner downloads", async ({ page }) => {
  await page.goto("/recordings/shared#demo-response-palette-1");
  const video = page.locator("video");
  const download = page.getByRole("button", { name: "Download recording" });
  await expect(video).toBeAttached();
  await expect(download).toHaveCount(0);
  await video.evaluate((element) => {
    element.dataset.original = "yes";
    element.dispatchEvent(new Event("error"));
  });
  await expect(page.locator("video[data-original]")).toHaveCount(0);
  await expect(video).toBeAttached();
  await video.evaluate((element) => element.dispatchEvent(new Event("error")));
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(download).toHaveCount(0);
});
