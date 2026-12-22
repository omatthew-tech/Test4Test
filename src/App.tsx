import type { ComponentType, ReactElement } from "react";
import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import {
  BrowserRouter,
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { Alert, Button, LoadingIndicator, Stack } from "@test4test/design-system";
import { AppStateProvider, useAppState } from "./context/AppStateContext";
import { ChatProvider } from "./context/ChatContext";
import { AppShell } from "./components/Layout";
import { trackEventOncePerSession } from "./lib/analytics";
import { installEarnVisitActivity } from "./lib/earnExperimentVisits";
import { founderWorkspaceRedirect } from "./lib/accountAccess";
import { useRouteNavigation } from "./lib/routeNavigation";
import styles from "./Application.module.css";

const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const MyTestsPage = lazy(() =>
  import("./pages/MyTestsPage").then((m) => ({ default: m.MyTestsPage })),
);
const GuestClaimPage = lazy(() =>
  import("./pages/GuestClaimPage").then((m) => ({ default: m.GuestClaimPage })),
);
const MessagesPage = lazy(() =>
  import("./pages/MessagesPage").then((m) => ({ default: m.MessagesPage })),
);

const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));
const AnalyticsPage = lazy(() =>
  import("./pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })),
);
const BannedPage = lazy(() =>
  import("./pages/BannedPage").then((m) => ({ default: m.BannedPage })),
);
const BlogPage = lazy(() => import("./pages/BlogPage").then((m) => ({ default: m.BlogPage })));
const BlogPostPage = lazy(() =>
  import("./pages/BlogPostPage").then((m) => ({ default: m.BlogPostPage })),
);
const CreditsPage = lazy(() =>
  import("./pages/CreditsPage").then((m) => ({ default: m.CreditsPage })),
);
const BuyCreditsPage = lazy(() =>
  import("./pages/BuyCreditsPage").then((m) => ({ default: m.BuyCreditsPage })),
);
const EarnPage = lazy(() => import("./pages/EarnPage").then((m) => ({ default: m.EarnPage })));
const EmailPreviewPage = lazy(() =>
  import("./pages/EmailPreviewPage").then((m) => ({ default: m.EmailPreviewPage })),
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })),
);
const RecordingViewPage = lazy(() =>
  import("./pages/RecordingViewPage").then((m) => ({ default: m.RecordingViewPage })),
);
const SharedRecordingPage = lazy(() =>
  import("./pages/SharedRecordingPage").then((m) => ({ default: m.SharedRecordingPage })),
);
const SharedClipPage = lazy(() =>
  import("./pages/SharedClipPage").then((m) => ({ default: m.SharedClipPage })),
);
const ReviseSubmissionPage = lazy(() =>
  import("./pages/ReviseSubmissionPage").then((m) => ({ default: m.ReviseSubmissionPage })),
);
const SharePage = lazy(() => import("./pages/SharePage").then((m) => ({ default: m.SharePage })));
const SignInPage = lazy(() =>
  import("./pages/SignInPage").then((m) => ({ default: m.SignInPage })),
);
const SubmissionsPage = lazy(() =>
  import("./pages/SubmissionsPage").then((m) => ({ default: m.SubmissionsPage })),
);
const SubmitFlowPage = lazy(() =>
  import("./pages/SubmitFlowPage").then((m) => ({ default: m.SubmitFlowPage })),
);
const TesterLandingPage = lazy(() =>
  import("./pages/TesterLandingPage").then((m) => ({ default: m.TesterLandingPage })),
);
const TesterSignupPage = lazy(() =>
  import("./pages/TesterSignupPage").then((m) => ({ default: m.TesterSignupPage })),
);
const TestSessionPage = lazy(() =>
  import("./pages/TestSessionPage").then((m) => ({ default: m.TestSessionPage })),
);
const TestSuccessPage = lazy(() =>
  import("./pages/TestSuccessPage").then((m) => ({ default: m.TestSuccessPage })),
);
const VerifyPage = lazy(() =>
  import("./pages/VerifyPage").then((m) => ({ default: m.VerifyPage })),
);

const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

function RouteNavigation() {
  useRouteNavigation();
  return null;
}

function RouteLoading() {
  return (
    <main>
      <h1 className="ds-sr-only">Loading page</h1>
      <LoadingIndicator variant="page" />
    </main>
  );
}

function RootPage({ page }: { page?: ComponentType }) {
  const { currentUser, isLoading } = useAppState();
  const Page = page ?? HomePage;

  // Keep the public HTML in place until the account lookup resolves.
  if (isLoading && !page) {
    return <RouteLoading />;
  }

  if (currentUser?.banStatus === "banned") {
    return <Navigate to="/banned" replace />;
  }

  return currentUser ? <Navigate to="/earn" replace /> : <Page />;
}

function AppStateBoundary({ children }: { children: ReactElement }) {
  const { loadError, isLoading, retryLoad } = useAppState();
  const { pathname } = useLocation();
  const isIndependentPublicRoute =
    pathname === "/blog" ||
    pathname.startsWith("/blog/") ||
    pathname === "/recordings/shared" ||
    pathname === "/clips/shared";
  if (!loadError || isIndependentPublicRoute) {
    return <Suspense fallback={<RouteLoading />}>{children}</Suspense>;
  }

  // A failed data load must never reach an auth redirect or look like an empty
  // account. Keep the URL and provide an explicit, user-controlled retry.
  return (
    <AppShell title="Unable to load this page">
      <Stack gap="lg">
        <Alert tone="danger">{loadError}</Alert>
        <div>
          <Button onClick={() => void retryLoad()} loading={isLoading} loadingLabel="Retrying">
            Try again
          </Button>
        </div>
      </Stack>
    </AppShell>
  );
}

function BanRedirectRoute({
  children,
  publicLanding = false,
}: {
  children: ReactElement;
  publicLanding?: boolean;
}) {
  const { pathname } = useLocation();
  const { currentUser, isLoading } = useAppState();

  if (isLoading && !publicLanding) {
    return <RouteLoading />;
  }

  if (currentUser?.banStatus === "banned") {
    return <Navigate to="/banned" replace />;
  }

  if (currentUser?.isGuest && ["/profile", "/get-paid-to-test/signup"].includes(pathname))
    return <Navigate to="/claim" replace />;
  return children;
}

function FounderWorkspaceRoute({ children }: { children: ReactElement }) {
  const { currentUser, isLoading } = useAppState();
  const location = useLocation();

  if (isLoading) {
    return <RouteLoading />;
  }

  if (currentUser?.banStatus === "banned") {
    return <Navigate to="/banned" replace />;
  }

  if (founderWorkspaceRedirect(currentUser?.accountType)) {
    return <Navigate to={{ pathname: "/earn", search: location.search }} replace />;
  }

  return children;
}

function BannedOnlyRoute({ children }: { children: ReactElement }) {
  const { currentUser, isLoading } = useAppState();

  if (isLoading) {
    return <RouteLoading />;
  }

  if (!currentUser) {
    return <Navigate to="/sign-in" replace />;
  }

  if (currentUser.banStatus !== "banned") {
    return <Navigate to="/earn" replace />;
  }

  return children;
}

function AuthenticatedRoute({
  children,
  allowTester = false,
}: {
  children: ReactElement;
  allowTester?: boolean;
}) {
  const location = useLocation();
  const { currentUser, isLoading } = useAppState();

  if (isLoading) {
    return <RouteLoading />;
  }

  if (currentUser?.banStatus === "banned") {
    return <Navigate to="/banned" replace />;
  }

  if (!currentUser) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/sign-in?returnTo=${returnTo}`} replace />;
  }

  if (!allowTester && founderWorkspaceRedirect(currentUser.accountType)) {
    return <Navigate to={{ pathname: "/earn", search: location.search }} replace />;
  }

  return children;
}

function MyTestsRoute() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (params.has("response") || params.has("submission") || params.get("source") === "legacy")
    return <LegacyResultsRedirect />;
  return <MyTestsPage />;
}

function LegacyResultsRedirect() {
  const location = useLocation();
  const { submissionId } = useParams();
  const searchParams = new URLSearchParams(location.search);
  const hasResponse = Boolean(searchParams.get("response")?.trim());
  if (submissionId && !hasResponse) searchParams.set("submission", submissionId);
  const destination = hasResponse || submissionId ? "/recordings" : "/analytics";
  const search = searchParams.toString();

  return <Navigate to={`${destination}${search ? `?${search}` : ""}`} replace />;
}

export default function App({
  prerenderPath,
  blogPages,
  homePage,
  testerPage,
}: {
  prerenderPath?: string;
  blogPages?: { index?: ComponentType; post?: ComponentType };
  homePage?: ComponentType;
  testerPage?: ComponentType;
} = {}) {
  const Router = prerenderPath ? MemoryRouter : BrowserRouter;
  const BlogIndex = blogPages?.index ?? BlogPage;
  const BlogPost = blogPages?.post ?? BlogPostPage;
  const TesterPage = testerPage ?? TesterLandingPage;
  useLayoutEffect(() => {
    if (prerenderPath || (import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1")) return;
    return installEarnVisitActivity();
  }, [prerenderPath]);
  useEffect(() => {
    if (!(import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1")) {
      trackEventOncePerSession("site_visited");
    }
  }, []);

  return (
    <div className={styles.application}>
      <Router {...(prerenderPath ? { initialEntries: [prerenderPath] } : {})}>
        <RouteNavigation />
        <AppStateProvider>
          <ChatProvider>
            <AppStateBoundary>
              <Routes>
                <Route
                  path="/messages"
                  element={
                    <AuthenticatedRoute allowTester>
                      <MessagesPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/messages/:conversationId"
                  element={
                    <AuthenticatedRoute allowTester>
                      <MessagesPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route path="/" element={<RootPage page={homePage} />} />
                <Route
                  path="/sign-in"
                  element={
                    <BanRedirectRoute>
                      <SignInPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/submit"
                  element={
                    <FounderWorkspaceRoute>
                      <SubmitFlowPage />
                    </FounderWorkspaceRoute>
                  }
                />
                <Route
                  path="/verify"
                  element={
                    <BanRedirectRoute>
                      <VerifyPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/get-paid-to-test"
                  element={
                    <BanRedirectRoute publicLanding={Boolean(testerPage)}>
                      <TesterPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/get-paid-to-test/signup"
                  element={
                    <BanRedirectRoute>
                      <TesterSignupPage />
                    </BanRedirectRoute>
                  }
                />
                <Route path="/blog" element={<BlogIndex />} />
                <Route path="/blog/:slug" element={<BlogPost />} />
                <Route
                  path="/earn"
                  element={
                    <BanRedirectRoute>
                      <EarnPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/share"
                  element={
                    <AuthenticatedRoute>
                      <SharePage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/analytics"
                  element={
                    <AuthenticatedRoute>
                      <AnalyticsPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route path="/recordings/shared" element={<SharedRecordingPage />} />
                <Route path="/clips/shared" element={<SharedClipPage />} />
                <Route
                  path="/recordings"
                  element={
                    <AuthenticatedRoute>
                      <RecordingViewPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/email-preview"
                  element={
                    <FounderWorkspaceRoute>
                      <EmailPreviewPage />
                    </FounderWorkspaceRoute>
                  }
                />
                <Route
                  path="/test/:submissionId"
                  element={
                    <BanRedirectRoute>
                      <TestSessionPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/test/:submissionId/success"
                  element={
                    <BanRedirectRoute>
                      <TestSuccessPage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/my-tests"
                  element={
                    <FounderWorkspaceRoute>
                      <MyTestsRoute />
                    </FounderWorkspaceRoute>
                  }
                />
                <Route
                  path="/claim"
                  element={
                    <AuthenticatedRoute>
                      <GuestClaimPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route path="/my-tests/:submissionId" element={<LegacyResultsRedirect />} />
                <Route
                  path="/submissions"
                  element={
                    <AuthenticatedRoute>
                      <SubmissionsPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/submissions/:responseId/revise"
                  element={
                    <AuthenticatedRoute>
                      <ReviseSubmissionPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/buy-credits"
                  element={
                    <AuthenticatedRoute>
                      <BuyCreditsPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/credits"
                  element={
                    <AuthenticatedRoute>
                      <CreditsPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <BanRedirectRoute>
                      <ProfilePage />
                    </BanRedirectRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <AuthenticatedRoute>
                      <AdminPage />
                    </AuthenticatedRoute>
                  }
                />
                <Route
                  path="/banned"
                  element={
                    <BannedOnlyRoute>
                      <BannedPage />
                    </BannedOnlyRoute>
                  }
                />
                <Route
                  path="*"
                  element={
                    <BanRedirectRoute>
                      <NotFoundPage />
                    </BanRedirectRoute>
                  }
                />
              </Routes>
            </AppStateBoundary>
          </ChatProvider>
        </AppStateProvider>
      </Router>
    </div>
  );
}
