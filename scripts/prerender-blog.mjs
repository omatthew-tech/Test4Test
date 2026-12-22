import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createServer } from "vite";

const rootDir = process.cwd();
const distDir = join(rootDir, "dist");
const templatePath = join(distDir, "index.html");

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function escapeJsonForHtml(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function buildHeadTags(metadata) {
  const tags = [
    `<meta name="description" content="${escapeAttribute(metadata.description)}" />`,
    `<link rel="canonical" href="${escapeAttribute(metadata.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Test4Test" />`,
    `<meta property="og:title" content="${escapeAttribute(metadata.title)}" />`,
    `<meta property="og:description" content="${escapeAttribute(metadata.description)}" />`,
    `<meta property="og:url" content="${escapeAttribute(metadata.canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeAttribute(metadata.type)}" />`,
    `<meta name="twitter:card" content="${metadata.imageUrl ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${escapeAttribute(metadata.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttribute(metadata.description)}" />`,
  ];

  if (metadata.imageUrl) {
    tags.push(`<meta property="og:image" content="${escapeAttribute(metadata.imageUrl)}" />`);
    tags.push(`<meta name="twitter:image" content="${escapeAttribute(metadata.imageUrl)}" />`);
    if (metadata.imageAlt) {
      tags.push(`<meta property="og:image:alt" content="${escapeAttribute(metadata.imageAlt)}" />`);
      tags.push(
        `<meta name="twitter:image:alt" content="${escapeAttribute(metadata.imageAlt)}" />`,
      );
    }
  }

  if (metadata.noindex) {
    tags.push('<meta name="robots" content="noindex, nofollow" />');
  }

  if (metadata.jsonLd) {
    tags.push(
      `<script type="application/ld+json" data-page-json-ld="true">${escapeJsonForHtml(metadata.jsonLd)}</script>`,
    );
  }

  return tags.map((tag) => `    ${tag}`).join("\n");
}

function routeStyles(manifest, route, template) {
  const page =
    route === "/"
      ? "HomePage"
      : route === "/get-paid-to-test"
        ? "TesterLandingPage"
        : route === "/blog"
          ? "BlogPage"
          : "BlogPostPage";
  const css = new Set();
  const seen = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error(`Missing client chunk for ${key}`);
    chunk.imports?.forEach(visit);
    chunk.css?.forEach((file) => css.add(file));
  }
  visit("src/App.tsx");
  visit(`src/pages/${page}.tsx`);
  return [...css]
    .filter((file) => !template.includes(`href="/${file}"`))
    .map((file) => `    <link rel="stylesheet" crossorigin href="/${escapeAttribute(file)}" />`)
    .join("\n");
}

function injectPrerenderedRoute(template, route, renderedRoute, manifest) {
  const headTags = buildHeadTags(renderedRoute.metadata);

  if (!/<title>[\s\S]*?<\/title>/.test(template)) {
    throw new Error("Could not find the base <title> tag in dist/index.html.");
  }

  if (!template.includes("</head>")) {
    throw new Error("Could not find the closing </head> tag in dist/index.html.");
  }

  if (!template.includes('<div id="root"></div>')) {
    throw new Error(
      'Could not find the empty <div id="root"></div> mount point in dist/index.html.',
    );
  }

  return template
    .replace(
      /<title>[\s\S]*?<\/title>/,
      `<title>${escapeHtml(renderedRoute.metadata.title)}</title>`,
    )
    .replace("</head>", () => `${headTags}\n${routeStyles(manifest, route, template)}\n  </head>`)
    .replace(
      '<div id="root"></div>',
      () =>
        `<div id="root" data-prerendered-route="${escapeAttribute(route)}">${renderedRoute.appHtml}</div>`,
    );
}

function getOutputPath(route) {
  const cleanRoute = route.replace(/^\/+|\/+$/g, "");
  return join(distDir, cleanRoute, "index.html");
}

const vite = await createServer({
  appType: "custom",
  logLevel: "error",
  // This one-shot SSR pass never serves client modules or needs live updates.
  // Avoid crawling generated reports and prebundling browser dependencies.
  optimizeDeps: { noDiscovery: true, include: [] },
  server: {
    middlewareMode: true,
    watch: null,
    hmr: false,
    ws: false,
  },
});

try {
  const template = readFileSync(templatePath, "utf8");
  const staticAssets = JSON.parse(
    readFileSync(join(distDir, "assets/static-asset-manifest.json"), "utf8"),
  );
  const manifest = JSON.parse(readFileSync(join(distDir, ".vite/manifest.json"), "utf8"));
  const { getPublicRoutes, renderPublicRoute } = await vite.ssrLoadModule(
    "/src/entry-prerender.tsx",
  );
  const routes = getPublicRoutes();

  for (const route of routes) {
    const outputPath = getOutputPath(route);
    const renderedRoute = renderPublicRoute(route);
    for (const [source, target] of Object.entries(staticAssets)) {
      renderedRoute.appHtml = renderedRoute.appHtml.replaceAll(`"${source}"`, `"${target}"`);
    }
    const html = injectPrerenderedRoute(template, route, renderedRoute, manifest);

    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, html);
  }

  // Keep the homepage out of app deep links. Only real routes receive a 200.
  const { appRouteTitles, placeholderTestPath, routeRobots } =
    await vite.ssrLoadModule("/src/lib/routeTitle.ts");
  const appShell = (title, robots) =>
    template.replace(
      "<title>Test4Test</title>",
      `<title>${escapeHtml(title)} | Test4Test</title>` +
        (robots ? `\n    <meta name="robots" content="${escapeAttribute(robots)}" />` : ""),
    );
  const rewrites = [];
  // The obsolete example URL needs its own directive, ahead of the general invitation rule.
  const shells = { [placeholderTestPath]: "Test session", ...appRouteTitles };
  for (const [path, title] of Object.entries(shells)) {
    const rewrite = path.includes(":") || path === placeholderTestPath;
    const destination = rewrite ? `/app-shell${path.replace(/:\w+/g, "id")}` : path;
    if (rewrite) {
      rewrites.push(`${path} ${destination} 200`, `${path}/ ${destination} 200`);
    }
    const output = getOutputPath(destination);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, appShell(title, routeRobots(path)));
  }
  writeFileSync(join(distDir, "_redirects"), rewrites.join("\n") + "\n");
  writeFileSync(join(distDir, "404.html"), appShell("Page not found", "noindex"));
  console.log(`Prerendered ${routes.length} public routes: ${routes.join(", ")}`);
} finally {
  await vite.close();
}
