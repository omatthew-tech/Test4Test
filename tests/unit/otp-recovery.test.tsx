import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState } from "../../src/context/AppStateContext";
import { getStoredOtpChallenge } from "../../src/lib/pendingSubmission";
import { AUTH_UNAVAILABLE_MESSAGE } from "../../src/lib/authTransport";
import { SignInPage } from "../../src/pages/SignInPage";

const backend = vi.hoisted(() => ({ send: vi.fn(), verify: vi.fn() }));
vi.mock("../../src/lib/analytics", () => ({
  trackAuthenticatedVisit: vi.fn(),
  trackEvent: vi.fn(),
}));
vi.mock("../../src/lib/supabase", () => ({
  hasSupabaseConfig: true,
  isTestAccountEmail: () => false,
  requireSupabase: () => ({
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithOtp: backend.send,
      verifyOtp: backend.verify,
    },
  }),
}));

let app: ReturnType<typeof useAppState>;
function Probe() {
  app = useAppState();
  return <output>{app.isLoading ? "loading" : "ready"}</output>;
}
async function mount(page?: ReactNode) {
  render(
    <MemoryRouter initialEntries={["/sign-in"]}>
      <AppStateProvider>
        <Probe />
        {page}
      </AppStateProvider>
    </MemoryRouter>,
  );
  await screen.findByText("ready");
}
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  backend.send.mockReset();
  backend.verify.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function requestSignInCode() {
  backend.send.mockResolvedValue({ error: null });
  await mount(<SignInPage />);
  vi.useFakeTimers();
  fireEvent.change(screen.getByLabelText(/Email address/), {
    target: { value: "member@example.test" },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send one-time code" }));
  });
  return screen.getByLabelText<HTMLInputElement>(/One-time passcode/);
}

it("keeps a sign-in code entered as soon as the field appears", async () => {
  const input = await requestSignInCode();
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: "123456" } });
  const verify = screen.getByRole<HTMLButtonElement>("button", { name: "Verify and continue" });
  expect(verify.disabled).toBe(false);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(input.value).toBe("123456");
  expect(verify.disabled).toBe(false);
});

it("preserves a replacement code entered while a resend is pending", async () => {
  const input = await requestSignInCode();
  fireEvent.change(input, { target: { value: "123456" } });
  // Let the duplicate request window expire so this starts a second send.
  vi.advanceTimersByTime(10000);
  let finishSend!: (result: { error: null }) => void;
  backend.send.mockReturnValueOnce(
    new Promise((resolve) => {
      finishSend = resolve;
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Resend code" }));
  fireEvent.change(input, { target: { value: "654321" } });
  await act(async () => finishSend({ error: null }));
  expect(input.value).toBe("654321");
  expect(backend.send).toHaveBeenCalledTimes(2);
});

it("guides a new visitor from sign-in to signup without silently creating an account", async () => {
  backend.send.mockResolvedValue({
    error: { code: "otp_disabled", message: "Signups not allowed for otp", status: 422 },
  });
  await mount();
  await act(async () => {
    await expect(app.requestOtp("new@example.test", { intent: "sign_in" })).rejects.toThrow(
      "Check your email address, or choose Sign up if you're new to Test4Test.",
    );
  });
  expect(backend.send).toHaveBeenCalledWith({
    email: "new@example.test",
    options: { shouldCreateUser: false },
  });
  expect(getStoredOtpChallenge()).toBeNull();
});

it("preserves a real signup-disabled error in the registration flow", async () => {
  backend.send.mockResolvedValue({
    error: { code: "otp_disabled", message: "Signups not allowed for otp", status: 422 },
  });
  await mount();
  await act(async () => {
    await expect(app.requestOtp("new@example.test", { intent: "founder_signup" })).rejects.toThrow(
      "Signups not allowed for otp",
    );
  });
  expect(getStoredOtpChallenge()).toBeNull();
});

it("does not save a failed send as a challenge and allows a fresh user retry", async () => {
  backend.send
    .mockResolvedValueOnce({
      error: { name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 },
    })
    .mockResolvedValueOnce({ error: null });
  await mount();
  await act(async () => {
    await expect(app.requestOtp("member@example.test", { intent: "sign_in" })).rejects.toThrow(
      AUTH_UNAVAILABLE_MESSAGE,
    );
  });
  expect(app.state.otpChallenge).toBeNull();
  expect(getStoredOtpChallenge()).toBeNull();
  await act(async () => {
    await app.requestOtp("member@example.test", { intent: "sign_in" });
  });
  expect(app.state.otpChallenge?.email).toBe("member@example.test");
  expect(backend.send).toHaveBeenCalledTimes(2);
  expect(backend.send).toHaveBeenLastCalledWith({
    email: "member@example.test",
    options: { shouldCreateUser: false },
  });
});

it("retains the challenge after a verification outage without resending or signing in", async () => {
  backend.send.mockResolvedValue({ error: null });
  backend.verify.mockResolvedValue({
    data: {},
    error: { name: "AuthRetryableFetchError", message: "Gateway Timeout", status: 504 },
  });
  await mount();
  await act(async () => {
    await app.requestOtp("member@example.test", { intent: "sign_in" });
  });
  await act(async () => {
    expect(await app.verifyOtp("123456")).toEqual({ ok: false, message: AUTH_UNAVAILABLE_MESSAGE });
  });
  expect(app.state.otpChallenge?.email).toBe("member@example.test");
  expect(app.currentUser).toBeNull();
  expect(backend.send).toHaveBeenCalledTimes(1);
});
