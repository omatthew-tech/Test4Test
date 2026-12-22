import { useEffect } from "react";
import { matchPath } from "react-router-dom";
import { formatPageTitle } from "./pageMetadata";

export const placeholderTestPath = "/test/your-test";

export function routeRobots(pathname: string) {
  const path = pathname.replace(/\/+$/, "");
  if (path === placeholderTestPath) return "noindex";
  if (path === "/clips/shared" || path === "/email-access") return "noindex, nofollow";
  return null;
}

// Also used at build time to distinguish app routes from missing URLs.
export const appRouteTitles: Record<string, string> = {
  "/sign-in": "Sign in",
  "/submit": "Create a test",
  "/my-tests": "My tests",
  "/claim": "Claim your test",
  "/verify": "Verify your email",
  "/email-access": "Email sign-in",
  "/get-paid-to-test/signup": "Tester signup",
  "/earn": "Earn",
  "/share": "Share",
  "/analytics": "Analyze",
  "/recordings": "Recordings",
  "/recordings/shared": "Shared recording",
  "/clips/shared": "Shared clip",
  "/messages": "Messages",
  "/email-preview": "Email preview",
  "/submissions": "My reviews",
  "/credits": "Credits",
  "/buy-credits": "Buy credits",
  "/profile": "Profile",
  "/admin": "Admin",
  "/banned": "Account unavailable",
  "/test/:submissionId/success": "Feedback submitted",
  "/test/:submissionId": "Test session",
  "/submissions/:responseId/revise": "Revise feedback",
  "/messages/:conversationId": "Messages",
  "/my-tests/:submissionId": "My tests",
};

export function getRouteTitle(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  // These pages own their full metadata, including article-specific titles.
  if (
    path === "/" ||
    path === "/get-paid-to-test" ||
    path === "/blog" ||
    /^\/blog\/[^/]+$/i.test(path)
  )
    return null;
  return (
    Object.entries(appRouteTitles).find(([pattern]) => matchPath(pattern, path))?.[1] ??
    "Page not found"
  );
}

export function useRouteTitle(pathname: string) {
  const title = getRouteTitle(pathname);
  useEffect(() => {
    if (!title) return;
    document.title = formatPageTitle(title);
    const directive = routeRobots(pathname);
    if (!directive) {
      document.querySelector('meta[name="robots"]')?.remove();
      return;
    }
    const robots =
      document.querySelector<HTMLMetaElement>('meta[name="robots"]') ??
      document.createElement("meta");
    robots.name = "robots";
    robots.content = directive;
    if (!robots.isConnected) document.head.appendChild(robots);
    return () => robots.remove();
  }, [pathname, title]);
}
