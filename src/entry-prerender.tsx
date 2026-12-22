import { renderToString } from "react-dom/server";
import App from "./App";
import { getPublishedBlogPostBySlug, getPublishedBlogPosts } from "./data/blogPosts";
import { getBlogIndexPageMetadata, getBlogPostPageMetadata } from "./lib/blogSeo";
import { homeMetadata, resolvePageMetadata, testerMetadata } from "./lib/pageMetadata";
import { HomePage } from "./pages/HomePage";
import { TesterLandingPage } from "./pages/TesterLandingPage";
import { BlogPage } from "./pages/BlogPage";
import { BlogPostPage } from "./pages/BlogPostPage";

function getPathname(path: string) {
  return new URL(path, "https://test4test.io").pathname.replace(/\/$/, "") || "/";
}

function getPublicRouteMetadata(path: string) {
  const pathname = getPathname(path);
  if (pathname === "/") return homeMetadata;
  if (pathname === "/get-paid-to-test") return testerMetadata;
  const blogPostMatch = /^\/blog\/([^/]+)$/.exec(pathname);

  if (!blogPostMatch) {
    return getBlogIndexPageMetadata();
  }

  return getBlogPostPageMetadata(getPublishedBlogPostBySlug(decodeURIComponent(blogPostMatch[1])));
}

export function getPublicRoutes() {
  return [
    "/",
    "/get-paid-to-test",
    "/blog",
    ...getPublishedBlogPosts().map((post) => `/blog/${post.slug}`),
  ];
}

export function renderPublicRoute(path: string) {
  const pathname = getPathname(path);
  const metadata = getPublicRouteMetadata(pathname);
  const appHtml = renderToString(
    <App
      prerenderPath={pathname}
      homePage={HomePage}
      testerPage={TesterLandingPage}
      blogPages={{ index: BlogPage, post: BlogPostPage }}
    />,
  );

  return {
    appHtml,
    metadata: resolvePageMetadata(metadata, pathname),
  };
}
