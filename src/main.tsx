import React from "react";
import ReactDOM from "react-dom/client";
import { LoadingIndicator } from "@test4test/design-system";
import { captureEmailAccessToken } from "./lib/emailAccessBootstrap";

const root = document.getElementById("root")!;

async function loadPublicPage(route: string) {
  if (route === "/") return { homePage: (await import("./pages/HomePage")).HomePage };
  if (route === "/get-paid-to-test")
    return { testerPage: (await import("./pages/TesterLandingPage")).TesterLandingPage };
  if (route === "/blog")
    return { blogPages: { index: (await import("./pages/BlogPage")).BlogPage } };
  return { blogPages: { post: (await import("./pages/BlogPostPage")).BlogPostPage } };
}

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
  // Keep public content visible throughout hydration. Other entry
  // points can show the shared, cached loader while the application chunk loads.
  const route = root.dataset.prerenderedRoute;
  const hydrate = route && route === (window.location.pathname.replace(/\/+$/, "") || "/");
  const clientRoot = hydrate ? null : ReactDOM.createRoot(root);
  clientRoot?.render(
    <main>
      <h1 className="ds-sr-only">Loading page</h1>
      <LoadingIndicator variant="page" />
    </main>,
  );
  const [{ default: App }, pages] = await Promise.all([
    import("./App"),
    hydrate ? loadPublicPage(route) : {},
  ]);
  if (hydrate) {
    ReactDOM.hydrateRoot(
      root,
      <React.StrictMode>
        <App {...pages} />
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
