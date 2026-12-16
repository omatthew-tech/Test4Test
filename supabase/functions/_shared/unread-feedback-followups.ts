import type { SupabaseClient } from "npm:@supabase/supabase-js@2.100.1";
import { createEmailDestinationLink } from "./email-access-links.ts";
import {
  EmailDeliveryError,
  loadEmailTemplates,
  logEmailDelivery,
  renderEmailTemplate,
  sendEmail,
  type EmailEnvironment,
} from "./email-system.ts";

export const unreadFeedbackTemplateKeys = [
  "unread_feedback_followup_1",
  "unread_feedback_followup_2",
] as const;

interface Job {
  id: string;
  lease_id: string;
  stage: 1 | 2;
}
interface Context {
  ownerId: string;
  email: string;
  productName: string;
  submissionId: string;
  responseId: string;
}

async function queue(
  admin: SupabaseClient,
  action: string,
  job?: Job,
  outcome?: string,
  providerId?: string | null,
  limit = 25,
) {
  const { data, error } = await admin.rpc("unread_feedback_followup_worker", {
    p_action: action,
    p_job_id: job?.id ?? null,
    p_lease_id: job?.lease_id ?? null,
    p_outcome: outcome ?? null,
    p_provider_id: providerId ?? null,
    p_limit: limit,
  });
  if (error) throw new Error("Unread feedback follow-up database request failed.");
  return data;
}

export async function inspectUnreadFeedbackFollowups(admin: SupabaseClient) {
  return (await queue(admin, "inspect")) as { due: number; review: number; failed: number };
}

export async function processUnreadFeedbackFollowups(
  admin: SupabaseClient,
  env: EmailEnvironment,
  limit = 25,
) {
  // A missing template must fail before leasing any work.
  const templates = await loadEmailTemplates(admin, [...unreadFeedbackTemplateKeys]);
  const jobs = (await queue(admin, "claim", undefined, undefined, undefined, limit)) as Job[];
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const job of jobs) {
    let context: Context | null = null;
    let subject = "";
    let began = false;
    let accepted = false;
    let providerId: string | null = null;
    try {
      context = (await queue(admin, "prepare", job)) as Context | null;
      if (!context) {
        skipped++;
        continue;
      }
      const feedbackUrl = await createEmailDestinationLink(
        admin,
        env,
        { id: context.ownerId, email: context.email },
        { destination: "feedback", resource_id: context.responseId, entry: "feedback_email" },
      );
      const current = (await queue(admin, "begin", job)) as Context | null;
      if (!current) {
        skipped++;
        continue;
      }
      began = true;
      // A sign-in link is tied to its recipient. Reissue if the email changed
      // during preparation; never send an old credential to a new address.
      if (current.email !== context.email || current.ownerId !== context.ownerId) {
        await queue(admin, "finish", job, "rejected");
        skipped++;
        continue;
      }
      context = current;
      const rendered = renderEmailTemplate(
        templates.get(unreadFeedbackTemplateKeys[job.stage - 1])!,
        {
          ownerProductName: context.productName,
          feedbackUrl,
        },
      );
      subject = rendered.subject;
      const delivery = await sendEmail(env, {
        to: context.email,
        ...rendered,
        containsAuthenticationLink: env.emailAccessLinksEnabled === true,
        timeoutMs: 10_000,
      });
      accepted = true;
      providerId = delivery.providerMessageId;
      if ((await queue(admin, "finish", job, "sent", providerId)) !== true) {
        throw new Error("Unable to record feedback follow-up acceptance.");
      }
      sent++;
    } catch (error) {
      failed++;
      if (!accepted) {
        const outcome = !began
          ? "deferred"
          : error instanceof EmailDeliveryError && error.outcome === "rejected"
            ? "rejected"
            : "unknown";
        // If the begin response was lost, deferred cannot reset a sending row.
        // Its expired lease will be held for review, never sent automatically again.
        await queue(admin, "finish", job, outcome).catch(() => undefined);
      }
    }
    if (context && subject) {
      await logEmailDelivery(admin, {
        templateKey: unreadFeedbackTemplateKeys[job.stage - 1],
        recipientUserId: context.ownerId,
        recipientEmail: context.email,
        relatedResponseId: context.responseId,
        relatedSubmissionId: context.submissionId,
        subject,
        status: accepted ? "sent" : "failed",
        providerMessageId: providerId,
        errorMessage: accepted ? null : "Follow-up delivery failed; inspect queue state.",
        metadata: { followupId: job.id, leaseId: job.lease_id, stage: job.stage },
      }).catch(() => undefined);
    }
  }
  return { processed: jobs.length, sent, skipped, failed };
}
