import React from "react";
import ReactDOM from "react-dom/client";
import { LoadingIndicator } from "@test4test/design-system";
import { captureEmailAccessToken } from "./lib/emailAccessBootstrap";

const root = document.getElementById("root")!;

async function start() {
  if (/^\/email-access\/?$/.test(window.location.pathname)) {
    const credential = { token: captureEmailAccessToken() };
    const clientRoot = ReactDOM.createRoot(root);
    clientRoot.render(
      <main>
        <h1 className="ds-sr-only">Signing you in</h1>
        <LoadingIndicator variant="page" label="Signing you in" />
      </main>,
    );
    const [{ EmailAccessPage }, { createEmailAccessExchange }] = await Promise.all([
      import("./pages/EmailAccessPage"),
      import("./lib/emailAccess"),
    ]);
    const exchange = createEmailAccessExchange(credential.token);
    credential.token = "";
    clientRoot.render(
      <React.StrictMode>
        <EmailAccessPage exchange={exchange} />
      </React.StrictMode>,
    );
    return;
  }
  // Keep server-rendered blog content visible throughout hydration. Other entry
  // points can show the shared, cached loader while the application chunk loads.
  const clientRoot = root.dataset.prerenderedRoute ? null : ReactDOM.createRoot(root);
  clientRoot?.render(
    <main>
      <h1 className="ds-sr-only">Loading page</h1>
      <LoadingIndicator variant="page" />
    </main>,
  );
  const { default: App } = await import("./App");
  if (root.dataset.prerenderedRoute) {
    // Resolve the prerendered route before hydration so existing article content
    // is never replaced by a lazy-route fallback.
    const [{ BlogPage }, { BlogPostPage }] = await Promise.all([
      import("./pages/BlogPage"),
      import("./pages/BlogPostPage"),
    ]);
    ReactDOM.hydrateRoot(
      root,
      <React.StrictMode>
        <App blogPages={{ index: BlogPage, post: BlogPostPage }} />
      </React.StrictMode>,
    );
  } else {
    clientRoot!.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  }
}

void start();
