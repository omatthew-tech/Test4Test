import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { seededState } from "../../src/data/seeds";
import { invalidateResponseRecordingUrl } from "../../src/lib/recordings";
import { RecordingViewPage } from "../../src/pages/RecordingViewPage";
import type { AppState, ResponseRecording } from "../../src/types";

const backend = vi.hoisted(() => ({
  history: vi.fn(),
  openFeedback: vi.fn(),
  testAccount: false,
  state: null as AppState | null,
}));
vi.mock("../../src/lib/recordingFeedback", () => ({
  loadRecordingRating: vi.fn().mockResolvedValue(null),
  loadRecordingContact: vi.fn().mockResolvedValue(null),
  saveRecordingRating: vi.fn(),
  requestTipPaymentMethods: vi.fn(),
  recordingPaymentLinks: () => [],
}));
vi.mock("../../src/lib/recordingTranscript", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/recordingTranscript")>()),
  requestRecordingTranscript: vi.fn().mockResolvedValue({ transcript: null }),
}));
vi.mock("../../src/context/AppStateContext", () => ({
  useAppState: () => ({
    state: backend.state,
    currentUser: { email: backend.testAccount ? "test@test4test.io" : "founder@example.test" },
    openFeedback: backend.openFeedback,
  }),
}));
vi.mock("../../src/components/Layout", () => ({
  AppShell: ({ children, title }: { children: ReactNode; title?: string }) => (
    <main>
      {title ? <h1>{title}</h1> : null}
      {children}
    </main>
  ),
}));
vi.mock("../../src/lib/supabase", () => ({
  isTestAccountEmail: (email: string) => email === "test@test4test.io",
  supabaseUrl: "https://project.supabase.co",
  supabasePublishableKey: "publishable-key",
  requireSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: "user-token" } }, error: null }),
    },
    from: () => ({ select: () => ({ eq: () => ({ order: backend.history }) }) }),
  }),
}));

const recording: ResponseRecording = {
  bucket: "r2:test-response-recordings",
  path: "recordings/current.webm",
  fileName: "current.webm",
  mimeType: "video/webm",
  fileSizeBytes: 1200,
  uploadedAt: "2026-09-17T12:00:00Z",
  expiresAt: null,
};
const response = { ...seededState.responses[0], recording };
const original = {
  id: "b181493f-c044-41ce-a6b6-5c00bc302c11",
  response_id: response.id,
  version_number: 1,
  submitted_at: response.submittedAt,
  duration_seconds: response.durationSeconds,
  answers: [],
  recording_bucket: recording.bucket,
  recording_path: "recordings/original.webm",
  recording_file_name: "original.webm",
  recording_deleted_at: null as string | null,
};
const latest = { ...original, id: "cc912c45-15b2-4ae9-a97c-681d32b2ef91", version_number: 2 };

function mount(query = "") {
  return render(
    <MemoryRouter initialEntries={[`/recordings${query}`]}>
      <RecordingViewPage />
    </MemoryRouter>,
  );
}

async function endPreview() {
  await waitFor(() => expect(document.querySelector("video")).not.toBeNull());
  const video = document.querySelector("video")!;
  video.pause = vi.fn();
  video.currentTime = 15;
  fireEvent.timeUpdate(video);
  await screen.findByRole("heading", { name: "You're out of credits" });
}

function requestedMedia() {
  return vi.mocked(fetch).mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
}

function signedUrl(url = "https://media.example/current.webm") {
  return {
    ok: true,
    json: async () => ({ ok: true, url, fileName: "current.webm", expiresInSeconds: 300 }),
  };
}

it("plays only the preview before showing the in-player lock and keeps feedback tools unavailable", async () => {
  backend.openFeedback.mockResolvedValue({
    status: "insufficient_credits",
    balance: 0,
    testBackSubmissionId: "tester-app",
  });
  const { container } = mount(`?response=${response.id}`);
  await endPreview();
  expect((screen.getByRole("button", { name: "Buy credits" }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(screen.getByRole("button", { name: "Earn credits" })).toBeDefined();
  expect(container.querySelector("video")?.getAttribute("src")).toBe(
    "https://media.example/preview.mp4",
  );
  expect(backend.history).not.toHaveBeenCalled();
  expect(requestedMedia()).toEqual([{ responseId: response.id, preview: true }]);
  expect(screen.queryByRole("group", { name: "Rate video" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Download recording" })).toBeNull();
});

it("lets the test account preview the page without opening feedback or changing its balance", async () => {
  backend.testAccount = true;
  const before = structuredClone(backend.state);
  const { container } = mount("?preview=out-of-credits&previewTestBack=tester-app");
  await endPreview();
  expect((screen.getByRole("button", { name: "Buy credits" }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(screen.getByRole("button", { name: "Earn credits" })).toBeDefined();
  fireEvent.focus(window);
  expect(backend.openFeedback).not.toHaveBeenCalled();
  expect(backend.history).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(container.querySelector("video")?.getAttribute("src")).toBe(
    "/videos/feedback-preview-demo.mp4",
  );
  expect(backend.state).toEqual(before);
});

it("supports the test-account preview without any received recordings", async () => {
  backend.testAccount = true;
  backend.state!.responses = [];
  mount("?preview=out-of-credits");
  await endPreview();
  expect(screen.queryByRole("button", { name: "Test back" })).toBeNull();
  expect(backend.openFeedback).not.toHaveBeenCalled();
});

it("rejects previews for regular accounts without opening or charging for real feedback", async () => {
  const { container } = mount("?preview=out-of-credits&previewTestBack=tester-app");
  await screen.findByRole("heading", { name: "Test account required" });
  expect(container.querySelector("video")).toBeNull();
  expect(screen.queryByText("You're out of credits")).toBeNull();
  expect(backend.openFeedback).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("omits test back when the tester has no eligible app and keeps the target URL", async () => {
  backend.openFeedback.mockResolvedValue({
    status: "insufficient_credits",
    balance: -1,
    testBackSubmissionId: null,
  });
  mount(`?response=${response.id}&version=${original.id}`);
  await endPreview();
  expect(screen.queryByRole("button", { name: "Test back" })).toBeNull();
  expect(backend.openFeedback).toHaveBeenCalledWith(response.id, original.id);
});

it("does not spend a credit on a fallback recording for an invalid link", async () => {
  mount("?response=missing");
  await screen.findByRole("heading", { name: "Recording unavailable" });
  expect(backend.openFeedback).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["free", "insufficient_credits"])(
  "opens the newest recording for the linked test and keeps navigation scoped (%s)",
  async (status) => {
    const submission = seededState.submissions.find((item) => item.id === response.submissionId)!;
    const newer = { ...response, id: "linked-newer", submittedAt: "2026-10-14T12:00:00Z" };
    const unrelated = {
      ...response,
      id: "unrelated-newest",
      submissionId: "another-owned-test",
      submittedAt: "2026-10-15T12:00:00Z",
    };
    backend.state!.submissions = [
      ...seededState.submissions,
      { ...submission, id: unrelated.submissionId, productName: "Another app" },
    ];
    backend.state!.responses = [response, newer, unrelated];
    backend.openFeedback.mockResolvedValue({ status, balance: 0 });
    invalidateResponseRecordingUrl(newer.id);
    const { container } = mount(`?submission=${submission.id}&earn_entry=feedback_email`);
    await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
    expect(screen.getByRole("heading", { name: submission.productName })).toBeDefined();
    expect(screen.getByText("Recording 1 of 2")).toBeDefined();
    expect(requestedMedia()[0]).toMatchObject({ responseId: newer.id });
    expect(
      (screen.getByRole("button", { name: "Previous recording" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Next recording" }));
    await waitFor(() => expect(requestedMedia()).toHaveLength(2));
    expect(requestedMedia()[1]).toMatchObject({ responseId: response.id });
    expect(screen.getByText("Recording 2 of 2")).toBeDefined();
    expect(
      (screen.getByRole("button", { name: "Next recording" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(backend.openFeedback.mock.calls.map(([id]) => id)).toEqual([newer.id, response.id]);
  },
);

it.each(["missing", "submission-trail"])(
  "does not open unrelated feedback when the linked test is unavailable (%s)",
  async (submissionId) => {
    mount(`?submission=${submissionId}&earn_entry=feedback_email`);
    await screen.findByRole("heading", { name: "Recording unavailable" });
    expect(backend.openFeedback).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("distinguishes a temporary access failure from insufficient credits and can retry", async () => {
  backend.openFeedback
    .mockRejectedValueOnce(new Error("Connection interrupted"))
    .mockResolvedValue({ status: "unlocked", balance: 0 });
  const { container } = mount();
  await screen.findByText("Connection interrupted");
  expect(screen.queryByText("You're out of credits")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
});

it("opens successfully after spending the last credit without another balance gate", async () => {
  backend.openFeedback.mockResolvedValue({ status: "unlocked", balance: 0 });
  const { container } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(screen.queryByText("You're out of credits")).toBeNull();
  expect(backend.openFeedback).toHaveBeenCalledTimes(1);
});

it("retries the same response and revision after returning with an earned credit", async () => {
  backend.history.mockResolvedValue({ data: [latest, original], error: null });
  backend.openFeedback
    .mockResolvedValueOnce({ status: "insufficient_credits", balance: 0 })
    .mockResolvedValue({ status: "unlocked", balance: 0 });
  const { container } = mount(`?response=${response.id}&version=${original.id}`);
  await endPreview();
  fireEvent.focus(window);
  await waitFor(() =>
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "https://media.example/current.webm",
    ),
  );
  expect(backend.openFeedback.mock.calls).toEqual([
    [response.id, original.id],
    [response.id, original.id],
  ]);
});

it("keeps free feedback reachable from a locked recording at zero credits", async () => {
  const free = { ...response, id: "free-response", submittedAt: "2026-03-24T13:20:00Z" };
  backend.state!.responses = [{ ...response, recording: null, hasRecording: true }, free];
  backend.openFeedback.mockImplementation(async (id) => ({
    status: id === response.id ? "insufficient_credits" : "free",
    balance: 0,
  }));
  const { container } = mount(`?response=${response.id}`);
  await endPreview();
  fireEvent.click(screen.getByRole("button", { name: "Next recording" }));
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(requestedMedia()).toEqual([
    { responseId: response.id, preview: true },
    { responseId: free.id, download: false },
  ]);
});

beforeEach(() => {
  backend.testAccount = false;
  vi.stubEnv("VITE_DS_FIXTURES", "0");
  backend.state = { ...seededState, currentUserId: "user-mateo", responses: [response] };
  backend.history.mockReset().mockResolvedValue({ data: [], error: null });
  backend.openFeedback.mockReset().mockResolvedValue({ status: "free", balance: 0 });
  invalidateResponseRecordingUrl(response.id);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (_url, options) =>
      JSON.parse(String(options?.body)).preview
        ? {
            ok: true,
            json: async () => ({
              ok: true,
              status: "ready",
              url: "https://media.example/preview.mp4",
              previewSeconds: 15,
            }),
          }
        : signedUrl(),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["PGRST205", "42P01"])(
  "plays the current video when the history table is absent (%s)",
  async (code) => {
    backend.history.mockResolvedValue({ data: null, error: { code } });
    const { container } = mount();
    await waitFor(() =>
      expect(container.querySelector("video")?.getAttribute("src")).toBe(
        "https://media.example/current.webm",
      ),
    );
    expect(requestedMedia()).toEqual([{ responseId: response.id, download: false }]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Recording history could not be loaded/)).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Recording version" })).toBeNull();
  },
);

it("plays without waiting for history and keeps the video mounted when history arrives", async () => {
  let finishHistory!: (result: { data: (typeof original)[]; error: null }) => void;
  backend.history.mockReturnValue(
    new Promise((resolve) => {
      finishHistory = resolve;
    }),
  );
  const { container } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const video = container.querySelector("video");
  await act(async () => finishHistory({ data: [latest, original], error: null }));
  expect(container.querySelector("video")).toBe(video);
  expect(requestedMedia()).toEqual([{ responseId: response.id, download: false }]);
  expect(
    (screen.getByRole("combobox", { name: "Recording version" }) as HTMLSelectElement).value,
  ).toBe(latest.id);
});

it.each(["42501", "PGRST003"])(
  "history failures stay retryable without blocking video (%s)",
  async (code) => {
    backend.history.mockResolvedValueOnce({ data: null, error: { code } });
    const { container } = mount();
    await screen.findByText(/Recording history could not be loaded/);
    await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
    const video = container.querySelector("video");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.queryByText(/Recording history could not be loaded/)).toBeNull(),
    );
    expect(container.querySelector("video")).toBe(video);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(backend.history).toHaveBeenCalledTimes(2);
  },
);

it("plays the current video when history is empty", async () => {
  const { container } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(screen.queryByText("This recording version is unavailable.")).toBeNull();
});

it("plays an explicitly selected revision with its real version ID", async () => {
  backend.history.mockResolvedValue({ data: [latest, original], error: null });
  const { container } = mount(`?version=${original.id}`);
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(requestedMedia()).toEqual([
    { responseId: response.id, versionId: original.id, download: false },
  ]);
});

it.each(["missing-table", "failed", "empty", "missing-version", "deleted"])(
  "never substitutes the current recording for an unavailable explicit revision (%s)",
  async (reason) => {
    backend.history.mockResolvedValue({
      data:
        reason === "deleted"
          ? [{ ...original, recording_deleted_at: "2026-09-17T13:00:00Z" }]
          : reason === "missing-version"
            ? [latest]
            : [],
      error:
        reason === "missing-table"
          ? { code: "PGRST205" }
          : reason === "failed"
            ? { code: "42501" }
            : null,
    });
    const { container } = mount(`?version=${original.id}`);
    await screen.findAllByText("This recording version is unavailable.");
    expect(container.querySelector("video")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText("Loading recording")).toBeNull();
  },
);

it("renews a failed revision once, restores playback and falls back to manual recovery", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  backend.history.mockResolvedValue({ data: [original], error: null });
  const { container } = mount(`?version=${original.id}`);
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const first = container.querySelector("video")!;
  first.currentTime = 27;
  first.volume = 0.4;
  first.muted = true;
  fireEvent.play(first);
  Object.defineProperty(first, "error", { value: { code: 2 } });
  vi.mocked(fetch).mockResolvedValueOnce(
    signedUrl("https://media.example/refreshed.webm") as Response,
  );
  fireEvent.error(first);
  await waitFor(() =>
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "https://media.example/refreshed.webm",
    ),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  const next = container.querySelector("video")!;
  fireEvent.loadedMetadata(next);
  expect(next.currentTime).toBe(27);
  expect(next.volume).toBe(0.4);
  expect(next.muted).toBe(true);
  expect(play).toHaveBeenCalledOnce();
  expect(JSON.stringify(warn.mock.calls)).not.toContain("media.example");
  fireEvent.error(next);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "Download recording" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Reload video" }));
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(requestedMedia()).toEqual(
    Array(3).fill({ responseId: response.id, versionId: original.id, download: false }),
  );
  expect(backend.openFeedback).toHaveBeenCalledTimes(1);
  expect(backend.history).toHaveBeenCalledTimes(1);
});

it("renews an expired link on a paused seek without forcing autoplay", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(5_000_000);
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const { container } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const first = container.querySelector("video")!;
  clock.mockReturnValue(5_301_000);
  first.currentTime = 84;
  fireEvent.seeking(first);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  const next = container.querySelector("video")!;
  expect(next).not.toBe(first);
  fireEvent.loadedMetadata(next);
  expect(next.currentTime).toBe(84);
  expect(play).not.toHaveBeenCalled();
  expect(backend.openFeedback).toHaveBeenCalledOnce();
});

it("uses a separate signed attachment for the exact version even after a decode error", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  backend.history.mockResolvedValue({ data: [latest, original], error: null });
  const clicks: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(this.href);
    expect(this.download).toBe("current.webm");
  });
  const { container } = mount(`?version=${original.id}`);
  await screen.findByRole("button", { name: "Download recording" });
  const video = container.querySelector("video")!;
  Object.defineProperty(video, "error", { value: { code: 3 } });
  fireEvent.error(video);
  await screen.findByText(/could not decode/);
  vi.mocked(fetch).mockResolvedValueOnce(signedUrl("https://media.example/attachment") as Response);
  fireEvent.click(screen.getByRole("button", { name: "Download recording" }));
  await waitFor(() => expect(clicks).toEqual(["https://media.example/attachment"]));
  expect(requestedMedia()[1]).toEqual({
    responseId: response.id,
    versionId: original.id,
    download: true,
  });
  expect(backend.openFeedback).toHaveBeenCalledOnce();
});

it("skips repeated missing history queries and discards a late download on navigation", async () => {
  backend.history.mockResolvedValue({ data: null, error: { code: "PGRST205" } });
  backend.state!.responses.push({ ...response, id: "next", submittedAt: "2026-03-24T13:20:00Z" });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  mount();
  await screen.findByRole("button", { name: "Download recording" });
  let finish!: (v: Response) => void;
  vi.mocked(fetch).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Download recording" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "Next recording" }));
  await screen.findByText("Recording 2 of 2");
  await act(async () => finish(signedUrl() as Response));
  expect(click).not.toHaveBeenCalled();
  expect(backend.history).toHaveBeenCalledOnce();
});

it("waits for connectivity before renewing a stalled stream and cancels the timer on progress", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const { container } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const video = container.querySelector("video")!;
  Object.defineProperty(video, "paused", { value: false });
  vi.useFakeTimers();
  fireEvent.waiting(video);
  fireEvent.playing(video);
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.waiting(video);
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  expect(screen.getByText(/when you reconnect/)).toBeDefined();
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
  await act(async () => {
    window.dispatchEvent(new Event("online"));
  });
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(backend.openFeedback).toHaveBeenCalledOnce();
});

it("retries a gateway failure without requesting secondary data until the player is ready", async () => {
  vi.mocked(fetch).mockResolvedValueOnce({ status: 504, ok: false } as Response);
  const { container } = mount();
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(backend.history).not.toHaveBeenCalled();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull(), { timeout: 2500 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(backend.openFeedback).toHaveBeenCalledOnce();
  expect(backend.history).toHaveBeenCalledOnce();
});

it("keeps the player usable if a download is denied", async () => {
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const { container } = mount();
  const button = await screen.findByRole("button", { name: "Download recording" });
  const video = container.querySelector("video");
  vi.mocked(fetch).mockResolvedValueOnce({
    ok: false,
    status: 403,
    json: async () => ({ error: "denied" }),
  } as Response);
  fireEvent.click(button);
  await screen.findByText(/download could not start/);
  expect(container.querySelector("video")).toBe(video);
  expect(clicked).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("shows access failures and retries playback even without history", async () => {
  vi.mocked(fetch).mockResolvedValueOnce({
    ok: false,
    json: async () => ({ error: "You do not have permission to access this recording." }),
  } as Response);
  const { container } = mount();
  await screen.findByText("You do not have permission to access this recording.");
  expect(container.querySelector("video")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reload video" }));
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
});

it("ignores a late playback response after navigating to another recording", async () => {
  const nextResponse = { ...response, id: "response-next", submittedAt: "2026-03-24T13:20:00Z" };
  backend.state!.responses.push(nextResponse);
  let finishFirst!: (result: Response) => void;
  vi.mocked(fetch).mockReturnValueOnce(
    new Promise((resolve) => {
      finishFirst = resolve;
    }),
  );
  const { container } = mount();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Next recording" }));
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  const video = container.querySelector("video");
  await act(async () => finishFirst(signedUrl("https://media.example/old.webm") as Response));
  expect(container.querySelector("video")).toBe(video);
  expect(video?.getAttribute("src")).toBe("https://media.example/current.webm");
  expect(requestedMedia().map((request) => request.responseId)).toEqual([
    response.id,
    nextResponse.id,
  ]);
});

it("refreshes current playback when the recording is replaced with the same file name", async () => {
  const { container, rerender } = mount();
  await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
  backend.state = {
    ...backend.state!,
    responses: [{ ...response, recording: { ...recording, path: "recordings/replaced.webm" } }],
  };
  vi.mocked(fetch).mockResolvedValueOnce(
    signedUrl("https://media.example/replaced.webm") as Response,
  );
  rerender(
    <MemoryRouter>
      <RecordingViewPage />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "https://media.example/replaced.webm",
    ),
  );
  expect(requestedMedia()).toEqual([
    { responseId: response.id, download: false },
    { responseId: response.id, download: false },
  ]);
});
