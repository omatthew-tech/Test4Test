// Run from the repository root. Only this in-memory build swaps the homepage section.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const dir = fileURLToPath(new URL(".", import.meta.url));
const preview =
  "/" + relative(process.cwd(), join(dir, "RecruitmentPreview.tsx")).replaceAll("\\", "/");
Object.assign(process.env, {
  VITE_DS_FIXTURES: "1",
  VITE_SUPABASE_URL: "",
  VITE_SUPABASE_ANON_KEY: "",
  VITE_SUPABASE_PUBLISHABLE_KEY: "",
});
const compiled = await build({
  configFile: false,
  envDir: false,
  logLevel: "error",
  resolve: { alias: { "@test4test/design-system": join(process.cwd(), "design-system/index.ts") } },
  define: { "import.meta.env.DEV": "true", "import.meta.env.VITE_DS_FIXTURES": '"1"' },
  build: { write: false, copyPublicDir: false, minify: false, reportCompressedSize: false },
  plugins: [
    react(),
    {
      name: "local-recruitment-mockups",
      enforce: "pre",
      transform(content, id) {
        if (!id.endsWith("/src/pages/HomePage.tsx")) return;
        const section = content.indexOf("function HomeManagedRecruitmentSection(");
        const start = content.indexOf("  return (", section);
        assert(section > 0 && start > section);
        return (
          `import { RecruitmentPreview } from "${preview}";\n` +
          content.slice(0, start) +
          '  if(new URLSearchParams(location.search).has("concept")) return <RecruitmentPreview inquire={() => { location.href = "mailto:support@test4test.io?subject=Managed%20testing%20inquiry"; }}/>;\n' +
          content.slice(start)
        );
      },
    },
  ],
});
const files = new Map(
  compiled.output.map((asset) => [
    asset.fileName,
    asset.type === "chunk" ? asset.code : asset.source,
  ]),
);
const base = "http://127.0.0.1/";
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  png: "image/png",
  svg: "image/svg+xml",
};
async function serve(route) {
  const url = new URL(route.request().url());
  if (url.origin !== new URL(base).origin) return route.abort();
  const path = url.pathname.slice(1) || "index.html";
  if (files.has(path))
    return route.fulfill({ body: files.get(path), contentType: types[path.split(".").at(-1)] });
  if (/^(fonts|images|brand)\/[\w./-]+$/.test(path))
    return route.fulfill({ path: join(process.cwd(), "public", path) });
  return route.fulfill({ status: 404, body: "" });
}
const browser = await chromium.launch({ headless: true });
const checks = !process.argv.includes("--draft");
const concepts = ["audience", "process", "insight"];
async function render(name, width, height, mode = "default") {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width === 390 ? 2 : 1,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    if (mode === "contrast") await page.emulateMedia({ forcedColors: "active" });
    await page.route("**/*", serve);
    page.on("pageerror", (e) => console.error(e));
    await page.goto(base + "?ds-home-trusted=1&concept=" + name, {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    const section = page.locator("[data-concept=" + name + "]");
    await section.waitFor({ state: "visible", timeout: 25000 });
    if (mode === "enlarge") {
      await page.locator("html").evaluate((element) => {
        element.style.fontSize = "200%";
      });
    }
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.ready,
        ...Array.from(
          new Set(
            Array.from(
              document.querySelectorAll("[data-concept] image"),
              (node) => node.href.baseVal,
            ),
          ),
        ).map((src) => {
          const image = new Image();
          image.src = src;
          return image.decode();
        }),
      ]);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    const rect = await section.boundingBox();
    const cta = await section.getByRole("button").boundingBox();
    const offset = await section.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const id = concepts.indexOf(name) + 1 + "-" + name;
    if (mode === "default" && (width === 390 || width === 1440)) {
      const pad = width === 390 ? 16 : 40;
      await page.screenshot({
        path: join(dir, id + "-" + width + ".png"),
        animations: "disabled",
        fullPage: true,
        clip: {
          x: 0,
          y: Math.floor(offset - pad),
          width,
          height: Math.ceil(rect.height + 2 * pad),
        },
      });
      if (checks) {
        const top = await page
          .getByTestId("home-testable-products-section")
          .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
        const bottom = await page
          .getByRole("contentinfo")
          .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
        await page.screenshot({
          path: join(dir, id + "-context-" + width + ".png"),
          scale: "css",
          animations: "disabled",
          fullPage: true,
          clip: { x: 0, y: Math.floor(top), width, height: Math.ceil(bottom - top) },
        });
        const axe = await new AxeBuilder({ page })
          .include("[data-concept]")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        assert.deepEqual(
          axe.violations.map((v) => [v.id, v.nodes.map((n) => n.failureSummary)]),
          [],
        );
      }
    }
    const horizontal = await section.evaluate((el) =>
      Array.from(el.querySelectorAll("*:not(svg *)"))
        .filter((n) => {
          const box = n.getBoundingClientRect();
          return box.left < -1 || box.right > window.innerWidth + 1;
        })
        .map((n) => n.outerHTML.slice(0, 80)),
    );
    console.log(name, width, mode, {
      height: Math.round(rect.height),
      ctaTop: Math.round(cta.y - rect.y),
      horizontal,
    });
    assert.deepEqual(horizontal, []);
    assert(cta.height >= 44 && cta.width >= 44);
  } finally {
    await context.close();
  }
}
try {
  const sizes = checks
    ? [
        [1440, 900],
        [390, 844],
        [320, 720],
        [768, 1024],
        [1024, 900],
      ]
    : [
        [1440, 900],
        [390, 844],
      ];
  for (const size of sizes) await Promise.all(concepts.map((name) => render(name, ...size)));
  if (checks) {
    await Promise.all(concepts.map((name) => render(name, 780, 844, "enlarge")));
    await Promise.all(concepts.map((name) => render(name, 390, 844, "contrast")));
  }
} finally {
  await browser.close();
}
