// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: vi.fn() }));
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  log: vi.fn(),
  templates: vi.fn(),
  link: vi.fn(),
}));
vi.mock("../../supabase/functions/_shared/email-system.ts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendEmail: mocks.send,
  logEmailDelivery: mocks.log,
  loadEmailTemplates: mocks.templates,
}));
vi.mock("../../supabase/functions/_shared/email-access-links.ts", () => ({
  createEmailDestinationLink: mocks.link,
}));
const modulePath = "../../supabase/functions/_shared/unread-feedback-followups.ts";
const { processUnreadFeedbackFollowups } = await import(modulePath);
const emailPath = "../../supabase/functions/_shared/email-system.ts";
const { EmailDeliveryError } = await import(emailPath);
const context = {
  ownerId: "owner",
  email: "owner@example.test",
  productName: "Sprout <Habit> & Friends",
  responseId: "response",
  submissionId: "app",
};
let jobs: Array<{ id: string; lease_id: string; stage: number }>;
let rpc: ReturnType<typeof vi.fn>;
const env = { appBaseUrl: "https://example.test", emailAccessLinksEnabled: true };
beforeEach(() => {
  vi.clearAllMocks();
  jobs = [{ id: "first", lease_id: "lease", stage: 1 }];
  mocks.templates.mockResolvedValue(
    new Map(
      [1, 2].map((stage) => [
        `unread_feedback_followup_${stage}`,
        {
          subject_template: "Your feedback for {{ownerProductName}}",
          text_template: "{{ownerProductName}}\n{{feedbackUrl}}",
          html_template:
            '<strong>{{ownerProductName}}</strong><a href="{{feedbackUrl}}">View Feedback</a>',
        },
      ]),
    ),
  );
  mocks.send.mockResolvedValue({ providerMessageId: "smtp-1" });
  mocks.log.mockResolvedValue(undefined);
  mocks.link.mockResolvedValue("https://example.test/email-access#token=example");
  rpc = vi.fn(async (_name, args) => ({
    data: args.p_action === "claim" ? jobs : args.p_action === "finish" ? true : context,
    error: null,
  }));
});
const run = () => processUnreadFeedbackFollowups({ rpc }, env);
const finishes = () =>
  rpc.mock.calls.filter(([, args]) => args.p_action === "finish").map(([, args]) => args);

it.each([1, 2])(
  "personalizes stage %i and creates a fresh link to the exact test",
  async (stage) => {
    jobs[0].stage = stage;
    expect(await run()).toMatchObject({ sent: 1, failed: 0 });
    expect(mocks.link).toHaveBeenCalledWith(
      expect.anything(),
      env,
      { id: "owner", email: context.email },
      { destination: "feedback", resource_id: "response", entry: "feedback_email" },
    );
    expect(mocks.send).toHaveBeenCalledWith(
      env,
      expect.objectContaining({
        to: context.email,
        subject: "Your feedback for Sprout <Habit> & Friends",
        htmlBody: expect.stringContaining("Sprout &lt;Habit&gt; &amp; Friends"),
        containsAuthenticationLink: true,
      }),
    );
    expect(mocks.log).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        templateKey: `unread_feedback_followup_${stage}`,
        relatedResponseId: "response",
        status: "sent",
      }),
    );
    expect(rpc.mock.calls.map(([, args]) => args.p_action)).toEqual([
      "claim",
      "prepare",
      "begin",
      "finish",
    ]);
  },
);

it("does not send if feedback is viewed while its link is being prepared", async () => {
  rpc.mockImplementation(async (_name, args) => ({
    data: args.p_action === "claim" ? jobs : args.p_action === "begin" ? null : context,
    error: null,
  }));
  expect(await run()).toMatchObject({ skipped: 1, sent: 0 });
  expect(mocks.send).not.toHaveBeenCalled();
});

it("defers preparation errors without contacting the provider", async () => {
  mocks.link.mockRejectedValue(new Error("Temporary link failure"));
  expect(await run()).toMatchObject({ failed: 1 });
  expect(finishes()).toEqual([expect.objectContaining({ p_outcome: "deferred" })]);
  expect(mocks.send).not.toHaveBeenCalled();
});

it("does not reset an ambiguous begin transition to retryable sending", async () => {
  rpc.mockImplementation(async (_name, args) => {
    if (args.p_action === "begin") throw new Error("Response lost");
    return { data: args.p_action === "claim" ? jobs : context, error: null };
  });
  expect(await run()).toMatchObject({ failed: 1 });
  expect(mocks.send).not.toHaveBeenCalled();
  expect(finishes()[0].p_outcome).toBe("deferred");
});

it.each(["rejected", "unknown"])(
  "records a provider %s outcome for safe recovery",
  async (outcome) => {
    mocks.send.mockRejectedValue(new EmailDeliveryError("Failed", outcome));
    expect(await run()).toMatchObject({ failed: 1 });
    expect(finishes()[0].p_outcome).toBe(outcome);
  },
);

it("never retries SMTP after provider acceptance if the database acknowledgement fails", async () => {
  rpc.mockImplementation(async (_name, args) => ({
    data: args.p_action === "claim" ? jobs : context,
    error: args.p_action === "finish" ? { message: "Database unavailable" } : null,
  }));
  expect(await run()).toMatchObject({ failed: 1 });
  expect(mocks.send).toHaveBeenCalledTimes(1);
  expect(finishes()).toHaveLength(1);
  expect(mocks.log).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ status: "sent" }),
  );
});

it("does not send a link tied to an address that changed during preparation", async () => {
  rpc.mockImplementation(async (_name, args) => ({
    data:
      args.p_action === "claim"
        ? jobs
        : args.p_action === "begin"
          ? { ...context, email: "changed@example.test" }
          : context,
    error: null,
  }));
  expect(await run()).toMatchObject({ sent: 0, skipped: 1 });
  expect(mocks.send).not.toHaveBeenCalled();
  expect(finishes()[0].p_outcome).toBe("rejected");
});

it("fails missing templates before claiming work and never sends an empty batch", async () => {
  mocks.templates.mockRejectedValueOnce(new Error("Template missing"));
  await expect(run()).rejects.toThrow("Template missing");
  expect(rpc).not.toHaveBeenCalled();
  jobs = [];
  expect(await run()).toEqual({ processed: 0, sent: 0, skipped: 0, failed: 0 });
  expect(mocks.send).not.toHaveBeenCalled();
});
