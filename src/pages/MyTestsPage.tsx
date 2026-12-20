import { useState } from "react";
import { Copy, Search } from "lucide-react";
import {
  Alert,
  Button,
  Cluster,
  Link,
  Stack,
  Surface,
  TestRow,
  TextField,
} from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { useAppState } from "../context/AppStateContext";
import { buildShareUrlFromSlug, copyTextToClipboard } from "../lib/shareLinks";
import { recordShareLinkCopyClick } from "../lib/shareCopyActivity";
import { requireSupabase } from "../lib/supabase";
import type { Submission } from "../types";
import styles from "./MyTestsPage.module.css";

interface PublicTest {
  name: string;
  domain: string;
  slug: string;
}
export function MyTestsPage() {
  const { state, currentUser, upsertSubmissionShareLink } = useAppState();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PublicTest[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState("");
  const [copy, setCopy] = useState<{ id: string; message: string; url?: string } | null>(null);
  const tests = currentUser
    ? state.submissions
        .filter((s) => s.userId === currentUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const hasGuestTest = currentUser?.isGuest && tests.length > 0;
  async function copyLink(test: Submission) {
    try {
      const slug =
        test.publicShareSlug ||
        (await upsertSubmissionShareLink(test.id, test.publicShareMessage ?? "")).slug;
      const url = buildShareUrlFromSlug(slug);
      if (currentUser) void recordShareLinkCopyClick(test.id, currentUser.id);
      const copied = await copyTextToClipboard(url);
      setCopy({
        id: test.id,
        message: copied ? "Link copied." : "Select the link and copy it manually.",
        url: copied ? undefined : url,
      });
    } catch {
      setCopy({ id: test.id, message: "We couldn’t get your link. Try again." });
    }
  }
  async function search() {
    if (searching) return;
    setMatches(null);
    setProblem("");
    if (query.trim().length < 2) {
      setProblem("Enter at least two characters.");
      return;
    }
    setSearching(true);
    try {
      if (import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1") {
        const examples = [
          { name: "River Studio", domain: "river.example", slug: "river-studio" },
          ...(hasGuestTest
            ? tests.map((t) => ({
                name: t.productName,
                domain: new URL(t.accessLinks.website!).hostname,
                slug: t.publicShareSlug!,
              }))
            : []),
        ];
        setMatches(
          examples.filter((t) =>
            (t.name + " " + t.domain).toLowerCase().includes(
              query
                .trim()
                .toLowerCase()
                .replace(/^https?:\/\//, ""),
            ),
          ),
        );
        return;
      }
      const { data, error } = await requireSupabase().rpc("search_unclaimed_tests", {
        p_query: query.trim(),
      });
      if (error) throw error;
      setMatches(data ?? []);
    } catch {
      setProblem("We couldn’t search right now. Please try again.");
    } finally {
      setSearching(false);
    }
  }
  return (
    <AppShell
      title="My tests"
      contentWidth="data"
      actions={currentUser ? <Link to="/submissions">My reviews</Link> : null}
    >
      <Stack gap="xl">
        {(!currentUser || currentUser.isGuest) && (
          <Surface tone="subtle">
            <Cluster className={styles.between}>
              {hasGuestTest && (
                <Stack gap="xs">
                  <strong>Your test is saved in this browser.</strong>
                  <p>Claim it to receive email notifications and manage it on any device.</p>
                  <Link to="/claim">Claim with email</Link>
                </Stack>
              )}
              <p>
                Already have an account?{" "}
                <Link
                  to={currentUser?.isGuest ? "/claim?existing=1" : "/sign-in?returnTo=%2Fmy-tests"}
                >
                  Sign in
                </Link>
              </p>
            </Cluster>
          </Surface>
        )}
        <section aria-labelledby="recent-tests">
          <Stack>
            <Cluster className={styles.between}>
              <h2 id="recent-tests">Recent tests</h2>
              {!hasGuestTest && <Link to="/submit">Create a test</Link>}
            </Cluster>
            {!tests.length ? (
              <Surface>
                <p>
                  {currentUser
                    ? "You haven’t created a test yet."
                    : "No tests in this browser. Sign in or open the browser you used to create your test."}
                </p>
              </Surface>
            ) : (
              tests.map((test) => (
                <Stack key={test.id} gap="sm">
                  <TestRow
                    title={test.productName}
                    status={
                      test.status === "live"
                        ? test.isOpenForMoreTests
                          ? "On Earn"
                          : "Link only"
                        : test.status.replace(/_/g, " ")
                    }
                    statusTone={test.status === "live" ? "success" : "neutral"}
                    metadata={
                      test.responseCount +
                      " " +
                      (test.responseCount === 1 ? "response" : "responses")
                    }
                    actions={
                      <>
                        {test.status === "live" && (
                          <Button variant="secondary" onClick={() => void copyLink(test)}>
                            <Copy size={16} aria-hidden="true" />
                            Copy link
                          </Button>
                        )}
                        <Link to={"/earn?edit=" + encodeURIComponent(test.id)}>Edit</Link>
                        <Link to={"/recordings?submission=" + encodeURIComponent(test.id)}>
                          View recordings
                        </Link>
                      </>
                    }
                  />
                  {copy?.id === test.id && (
                    <div role="status">
                      {copy.message}
                      {copy.url && (
                        <TextField
                          readOnly
                          label="Share test link"
                          value={copy.url}
                          onFocus={(e) => e.target.select()}
                        />
                      )}
                    </div>
                  )}
                </Stack>
              ))
            )}
          </Stack>
        </section>
        <Surface as="section" aria-labelledby="find-test">
          <Stack>
            <h2 id="find-test">Find an unclaimed test</h2>
            <p>
              Search public tests by app name or URL. Only the browser that created a test can claim
              it.
            </p>
            <form
              className={styles.search}
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <TextField
                label="App name or URL"
                type="search"
                maxLength={250}
                value={query}
                readOnly={searching}
                onChange={(e) => {
                  setProblem("");
                  setMatches(null);
                  setQuery(e.target.value);
                }}
              />
              <Button type="submit" loading={searching} loadingLabel="Searching">
                <Search aria-hidden="true" size={16} />
                Search
              </Button>
            </form>
            {problem && <Alert tone="warning">{problem}</Alert>}
            {matches && (
              <div role="status">
                {matches.length
                  ? matches.length + (matches.length === 1 ? " result" : " results")
                  : "No matching unclaimed tests found."}
              </div>
            )}
            {matches?.map((match) => (
              <TestRow
                key={match.slug}
                title={match.name}
                metadata={match.domain}
                actions={
                  hasGuestTest && tests.some((t) => t.publicShareSlug === match.slug) ? (
                    <Link to="/claim">Claim with email</Link>
                  ) : (
                    <Link to={"/test/" + match.slug}>Open test</Link>
                  )
                }
              />
            ))}
          </Stack>
        </Surface>
      </Stack>
    </AppShell>
  );
}
