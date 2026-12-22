import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import { versionStaticAssets } from "./scripts/version-static-assets.mjs";

export default defineConfig({
  plugins: [versionStaticAssets(), react()],
  server: {
    watch: {
      // Skip local work copies, browser profiles and generated reports during
      // Vite's initial scan. These trees can delay serving app modules by minutes.
      ignored: [
        "**/.tmp/**",
        "**/.codex-*/**",
        "**/local-design-archive/**",
        "**/output/**",
        "**/artifacts/**",
        "**/storybook-static/**",
      ],
    },
  },
  optimizeDeps: {
    // Only the app is a development entry point; generated reports, Storybook
    // output, and archived mockups do not need dependency discovery.
    entries: ["index.html"],
  },
  build: {
    manifest: true,
    // Keep fresh URLs after the Windows asset-directory casing correction.
    assetsDir: "assets/earn-activation-v1",
  },
  resolve: {
    alias: {
      "@test4test/design-system": fileURLToPath(
        new URL("./design-system/index.ts", import.meta.url),
      ),
    },
  },
});
