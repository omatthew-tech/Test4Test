import type { SubmissionDraft } from "../types";
import { normalizeAccessUrl } from "./format";
import { requireSupabase } from "./supabase";

export function validateDestination(value: string) {
  const url = normalizeAccessUrl(value);
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (
      /^https?:$/.test(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      !/[\s\\]/.test(url) &&
      /^https?:\/\/[^/]/i.test(url) &&
      /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) &&
      !/\.(local|localhost|internal|onion)$/i.test(host)
    ) {
      return { valid: true, url, message: "" };
    }
  } catch {
    /* Invalid or incomplete domain. */
  }
  return { valid: false, url, message: "Enter a public link, such as https://example.com." };
}

export function suggestedName(url: string) {
  const name = new URL(url).hostname
    .replace(/^www\./, "")
    .split(".")[0]
    .replace(/[-_]/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export interface DraftSuggestions {
  productName: string;
  description: string;
  instructionSteps: string[];
}

class DraftRequestError extends Error {
  constructor(readonly status?: number) {
    super("Could not generate draft suggestions.");
  }
}

export function draftErrorMessage(error: unknown) {
  const status = error instanceof DraftRequestError ? error.status : undefined;
  if (status === 429) {
    return "You’ve reached the hourly limit for AI suggestions. Try again later or continue manually.";
  }
  if (status === 400 || status === 422) {
    return "We couldn’t read this page. Check that the link opens without signing in, or continue manually.";
  }
  return "AI suggestions are unavailable right now. Your entries are safe. Try again later or continue manually.";
}

export async function suggestTest(
  url: string,
  includeSteps: boolean,
  signal: AbortSignal,
): Promise<DraftSuggestions> {
  if (import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1") {
    if (new URL(url).hostname === "unreachable.example") throw new DraftRequestError(422);
    return {
      productName: suggestedName(url),
      description: "A shop for finding and comparing everyday essentials.",
      instructionSteps: includeSteps
        ? [
            "What’s your first impression of the home page? How do you feel about the way the products are laid out?",
            "Find something you’d consider buying and talk us through what caught your eye.",
            "If you had a magic wand, what would you change about this site?",
          ]
        : [],
    };
  }
  const { data, error, response } = await requireSupabase().functions.invoke<DraftSuggestions>(
    "generate-test-draft",
    { body: { url, includeSteps }, signal },
  );
  if (
    error ||
    !data?.productName ||
    !data.description ||
    !Array.isArray(data.instructionSteps) ||
    (includeSteps && data.instructionSteps.length !== 3)
  ) {
    throw new DraftRequestError(response?.status);
  }
  return data;
}

export interface PublishedTest {
  id: string;
  slug: string;
}

export async function publishTest(
  draft: SubmissionDraft,
  requestId: string,
  expectedOwner: string | null,
): Promise<PublishedTest> {
  const client = requireSupabase();
  const publish = async () => {
    const {
      data: { session },
      error,
    } = await client.auth.getSession();
    if (error) throw error;
    if (
      (session &&
        expectedOwner !== session.user.id &&
        !(expectedOwner === null && session.user.is_anonymous)) ||
      (!session && expectedOwner)
    ) {
      throw new Error("Your sign-in changed. Refresh before publishing.");
    }
    if (!session) {
      const result = await client.auth.signInAnonymously();
      if (result.error || !result.data.session)
        throw new Error("We couldn’t start your guest session. Try again or sign in.");
    }
    const { data, error: publishError } = await client.rpc("publish_recording_test", {
      p_request_id: requestId,
      p_product_name: draft.productName.trim(),
      p_description: draft.description.trim(),
      p_instruction_steps: draft.instructionSteps.map((step) => step.trim()),
      p_access_links: draft.accessLinks,
      p_expected_owner: expectedOwner,
    });
    if (publishError || !data?.slug || !data?.id)
      throw new Error(
        publishError?.code === "P0001"
          ? publishError.message
          : "We couldn’t publish your test. Your draft is saved. Try again.",
      );
    return data as PublishedTest;
  };
  // Coordinate first publication across tabs before an anonymous session exists.
  return navigator.locks ? navigator.locks.request("test4test-publish", publish) : publish();
}
