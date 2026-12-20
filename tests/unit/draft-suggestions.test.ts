import { afterEach, expect, it, vi } from "vitest";
import { draftErrorMessage, suggestTest } from "../../src/lib/testCreator";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/supabase", () => ({
  requireSupabase: () => ({ functions: { invoke } }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  invoke.mockReset();
});

it.each([
  [404, "AI suggestions are unavailable"],
  [422, "We couldn’t read this page"],
  [429, "hourly limit"],
  [502, "AI suggestions are unavailable"],
  [undefined, "AI suggestions are unavailable"],
] as const)("explains a draft failure with status %s", async (status, message) => {
  vi.stubEnv("VITE_DS_FIXTURES", "0");
  invoke.mockResolvedValueOnce({
    error: new Error("Internal service details"),
    response: status ? new Response(null, { status }) : undefined,
  });
  const result = await suggestTest("https://example.com", true, new AbortController().signal).catch(
    draftErrorMessage,
  );
  expect(result).toContain(message);
  expect(result).not.toContain("Internal service details");
});
