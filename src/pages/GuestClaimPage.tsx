import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Cluster, Link, Stack, TextField } from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { VerificationFlowShell } from "../components/VerificationFlowShell";
import { useAppState } from "../context/AppStateContext";
import { createGuestClaim, type ClaimPath } from "../lib/guestClaim";
import { getAuthErrorMessage } from "../lib/authTransport";

export function GuestClaimPage() {
  const { currentUser, state } = useAppState();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [path, setPath] = useState<ClaimPath>(params.has("existing") ? "existing" : "new");
  const [step, setStep] = useState<"email" | "code" | "confirm">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const control = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLHeadingElement>(null);
  const fixture = import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1";
  const [claim] = useState(() =>
    fixture || !currentUser?.isGuest ? null : createGuestClaim(currentUser.id),
  );
  useEffect(() => {
    if (step === "confirm") confirm.current?.focus();
    else control.current?.focus();
  }, [step]);
  if (!currentUser?.isGuest) return <Navigate to="/earn" replace />;
  const test = state.submissions.find((t) => t.userId === currentUser.id);
  const existing = path === "existing";
  async function submit(resend = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const address = email.trim().toLowerCase();
      if (step === "email" || resend) {
        const mode = claim ? await claim.request(address, path) : path;
        setEmail(address);
        setPath(mode);
        setCode("");
        setStep("code");
        if (resend) control.current?.focus();
        return;
      }
      if (step === "code") {
        if (fixture && code !== "123456") throw new Error("Check the code and try again.");
        await claim?.verify(address, code.trim(), path);
        if (existing) {
          setStep("confirm");
          return;
        }
      } else await claim?.merge();
      if (fixture) {
        sessionStorage.setItem(
          "ds-creator-workspace",
          JSON.stringify({
            ...state,
            users: state.users.map((u) =>
              u.id === currentUser?.id ? { ...u, email: address, isGuest: false } : u,
            ),
          }),
        );
      }
      navigate("/earn", { replace: true });
    } catch (e) {
      setError(
        e instanceof Error ? getAuthErrorMessage(e) : "We couldn’t verify your email. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell eyebrowLabel={null}>
      <VerificationFlowShell
        title={
          step === "confirm"
            ? "Combine your tests?"
            : step === "code"
              ? "Verify your email"
              : existing
                ? "Sign in to claim your test"
                : "Save your test with email"
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Stack gap="lg">
            {step === "email" ? (
              <>
                <p>
                  Get notified when someone completes your test and access your recordings and
                  credits from any device.
                </p>
                <TextField
                  ref={control}
                  label="Email address"
                  type="email"
                  value={email}
                  autoComplete="email"
                  required
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={busy}
                />
              </>
            ) : step === "code" ? (
              <>
                <p>
                  Enter the six-digit code we sent to <strong>{email}</strong>.{" "}
                  {existing && "You’ll confirm before we combine your tests."}
                </p>
                <TextField
                  ref={control}
                  label="One-time passcode"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  readOnly={busy}
                />
                <Cluster>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => {
                      setStep("email");
                      setPath("new");
                      setCode("");
                      setError("");
                    }}
                  >
                    Change email
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => void submit(true)}
                  >
                    Resend code
                  </Button>
                </Cluster>
              </>
            ) : (
              <>
                <h2 ref={confirm} tabIndex={-1}>
                  {test?.productName ?? "Your guest test"}
                </h2>
                <p>
                  Move your guest test, recordings, and remaining credits to{" "}
                  <strong>{email}</strong>? Your guest test will replace your current listing on
                  Earn. Earlier test links will keep working.
                </p>
                <p>This change can’t be undone.</p>
              </>
            )}
            {error && <Alert tone="danger">{error}</Alert>}
            <Button
              type="submit"
              loading={busy}
              loadingLabel={
                step === "confirm" ? "Combining…" : step === "email" ? "Sending…" : "Verifying…"
              }
            >
              {step === "confirm"
                ? "Combine tests and credits"
                : step === "email"
                  ? "Send one-time code"
                  : "Verify and continue"}
            </Button>
            {!busy && <Link to="/my-tests">Back to My tests</Link>}
          </Stack>
        </form>
      </VerificationFlowShell>
    </AppShell>
  );
}
