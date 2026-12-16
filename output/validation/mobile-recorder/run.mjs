import { createServer } from "vite";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
Object.assign(process.env, { VITE_DS_FIXTURES: "1", VITE_TEST_ACCOUNT_EMAIL: "avery@demo.test4test.app", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", VITE_SUPABASE_ANON_KEY: "" });
const server = await createServer({ server: { host: "127.0.0.1", port: 4173, strictPort: true, watch: null } });
await server.listen();
try {
  const browser = await chromium.launch();
  try { const page = await browser.newPage(); await page.goto("http://127.0.0.1:4173"); await page.locator("main").waitFor({ timeout: 120000 }); }
  finally { await browser.close(); }
  process.exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["node_modules/@playwright/test/cli.js", "test", "--config=playwright.a11y.config.ts", ...process.argv.slice(2)], { stdio: "inherit", env: process.env });
    child.on("error", reject); child.on("exit", resolve);
  });
} finally { await server.close(); }
