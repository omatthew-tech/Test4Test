import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";
export default defineConfig({
  testDir: fileURLToPath(new URL("../../tests/playwright", import.meta.url)),
  testMatch: /(?:a11y|journeys|style-drift)\.spec\.ts/,
  outputDir: "./test-results",
  workers: 1,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4190" },
});
