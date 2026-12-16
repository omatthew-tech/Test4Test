import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trackEvent, trackEventOncePerSession } from "../../src/lib/analytics";

const backend = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("../../src/lib/supabase", () => ({
  supabase: { auth: { getSession: backend.getSession } },
  supabaseUrl: "https://analytics.example.test",
  supabasePublishableKey: "sb_publishable_test",
}));

let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
let beacon: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  backend.getSession.mockReset().mockResolvedValue({ data: { session: null } });
  fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"ok":true}'));
  beacon = vi.fn().mockReturnValue(true);
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("navigator", { sendBeacon: beacon });
});
afterEach(() => vi.unstubAllGlobals());

it("sends guest funnel events with the API key and without credentialed beacon CORS", async () => {
  trackEvent("product_name_entered", { source: "home" });
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(beacon).not.toHaveBeenCalled();
  const [url, request] = fetcher.mock.calls[0];
  expect(url).toBe("https://analytics.example.test/functions/v1/track-analytics-event");
  expect(request).toMatchObject({
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: "sb_publishable_test" },
    credentials: "omit",
    keepalive: true,
  });
  expect(request?.headers).not.toHaveProperty("Authorization");
  expect(JSON.parse(String(request?.body))).toMatchObject({
    eventName: "product_name_entered",
    visitorId: expect.any(String),
    sessionId: expect.any(String),
    metadata: { source: "home" },
  });
});

it("preserves signed-in attribution without sending browser cookies", async () => {
  backend.getSession.mockResolvedValue({ data: { session: { access_token: "user-token" } } });
  trackEvent("email_verified");
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    headers: { apikey: "sb_publishable_test", Authorization: "Bearer user-token" },
    credentials: "omit",
  });
});

it("deduplicates guest page visits within the session", async () => {
  trackEventOncePerSession("site_visited");
  trackEventOncePerSession("site_visited");
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(backend.getSession).toHaveBeenCalledTimes(1);
});

it("keeps analytics network failures from interrupting signup or retrying automatically", async () => {
  fetcher.mockRejectedValue(new TypeError("Failed to fetch"));
  expect(() => trackEvent("email_signup_requested")).not.toThrow();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("keeps an unavailable auth session from throwing into the product flow", async () => {
  backend.getSession.mockRejectedValue(new Error("Session unavailable"));
  expect(() => trackEvent("site_visited")).not.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetcher).not.toHaveBeenCalled();
});
