import {
  corsHeaders,
  createAdminClient,
  getEmailEnvironment,
  json,
  loadEmailTemplates,
} from "../_shared/email-system.ts";
import {
  loadUnnotifiedNewFeedbackResponses,
  newFeedbackTemplateKey,
  processNewFeedbackNotificationForResponse,
} from "../_shared/new-feedback-notifications.ts";
import {
  loadDueReminderSequences,
  processReminderSequence,
  reminderTemplateKeys,
} from "../_shared/test-back-reminders.ts";
import {
  loadDueReportShareReminders,
  processReportShareReminder,
  reportShareReminderTemplateKeys,
} from "../_shared/report-share-reminders.ts";
import {
  inspectUnreadFeedbackFollowups,
  processUnreadFeedbackFollowups,
  unreadFeedbackTemplateKeys,
} from "../_shared/unread-feedback-followups.ts";

interface ReminderRunRequest {
  dryRun?: boolean;
  limit?: number;
  feedbackLimit?: number;
  feedbackLookbackHours?: number;
  reportShareLimit?: number;
  unreadFeedbackLimit?: number;
}

function getSuppliedSecret(request: Request) {
  const directHeader = request.headers.get("x-reminder-secret")?.trim();

  if (directHeader) {
    return directHeader;
  }

  const authHeader = request.headers.get("Authorization") ?? "";
  return authHeader.replace(/^Bearer\s+/i, "").trim();
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const expectedSecret = Deno.env.get("TEST_BACK_REMINDER_CRON_SECRET")?.trim() ?? "";

  if (!expectedSecret) {
    return json({ error: "Missing reminder cron secret." }, 500);
  }

  const suppliedSecret = getSuppliedSecret(request);

  if (!suppliedSecret || suppliedSecret !== expectedSecret) {
    return json({ error: "Unauthorized." }, 401);
  }

  let env;

  try {
    env = getEmailEnvironment();
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Notification setup is incomplete." },
      500,
    );
  }

  const payload = (await request.json().catch(() => ({}))) as ReminderRunRequest;
  const limit = typeof payload.limit === "number" ? payload.limit : 25;
  const feedbackLimit = typeof payload.feedbackLimit === "number" ? payload.feedbackLimit : limit;
  const feedbackLookbackHours =
    typeof payload.feedbackLookbackHours === "number" ? payload.feedbackLookbackHours : 24 * 7;
  const reportShareLimit =
    typeof payload.reportShareLimit === "number" ? payload.reportShareLimit : limit;

  const admin = createAdminClient(env);
  if (payload.dryRun === true) {
    const [feedback, reminders, shares, unreadFeedback] = await Promise.all([
      loadUnnotifiedNewFeedbackResponses(admin, feedbackLimit, feedbackLookbackHours),
      loadDueReminderSequences(admin, limit),
      loadDueReportShareReminders(admin, reportShareLimit),
      inspectUnreadFeedbackFollowups(admin),
    ]);
    await loadEmailTemplates(admin, [
      newFeedbackTemplateKey,
      ...reminderTemplateKeys,
      ...reportShareReminderTemplateKeys,
      ...unreadFeedbackTemplateKeys,
    ]);
    return json({
      ok: true,
      dryRun: true,
      feedbackDue: feedback.length,
      remindersDue: reminders.length,
      reportSharesDue: shares.length,
      unreadFeedback,
    });
  }
  const unnotifiedFeedbackResponses = await loadUnnotifiedNewFeedbackResponses(
    admin,
    feedbackLimit,
    feedbackLookbackHours,
  );
  const dueReportShareReminders = await loadDueReportShareReminders(admin, reportShareLimit);
  const feedbackTemplateMap =
    unnotifiedFeedbackResponses.length > 0
      ? await loadEmailTemplates(admin, [newFeedbackTemplateKey])
      : new Map();
  const reportShareTemplateMap =
    dueReportShareReminders.length > 0
      ? await loadEmailTemplates(admin, [...reportShareReminderTemplateKeys])
      : new Map();

  const errors: string[] = [];
  let feedbackSent = 0;
  let feedbackSkipped = 0;
  let sent = 0;
  let resolved = 0;
  let cancelled = 0;
  let reportShareSent = 0;
  let reportShareSkipped = 0;
  let reportShareCancelled = 0;

  for (const response of unnotifiedFeedbackResponses) {
    try {
      const result = await processNewFeedbackNotificationForResponse(
        admin,
        env,
        response,
        feedbackTemplateMap,
      );

      if (result.outcome === "sent") {
        feedbackSent += 1;
      } else {
        feedbackSkipped += 1;
      }
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : "Failed to process a feedback notification.",
      );
    }
  }

  // Feedback delivery advances stage zero; select reminders only afterwards.
  const dueReminders = await loadDueReminderSequences(admin, limit);
  const templateMap =
    dueReminders.length > 0
      ? await loadEmailTemplates(admin, [...reminderTemplateKeys])
      : new Map();

  for (const reminder of dueReminders) {
    try {
      const result = await processReminderSequence(admin, env, reminder, templateMap);

      if (result.outcome === "sent") {
        sent += 1;
      } else if (result.outcome === "resolved") {
        resolved += 1;
      } else if (result.outcome === "cancelled") {
        cancelled += 1;
      }
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : "Failed to process a reminder sequence.",
      );
    }
  }

  for (const reminder of dueReportShareReminders) {
    try {
      const result = await processReportShareReminder(admin, env, reminder, reportShareTemplateMap);

      if (result.outcome === "sent") {
        reportShareSent += 1;
      } else if (result.outcome === "cancelled") {
        reportShareCancelled += 1;
      } else {
        reportShareSkipped += 1;
      }
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : "Failed to process a report invitation reminder.",
      );
    }
  }

  let unreadFeedback = { processed: 0, sent: 0, skipped: 0, failed: 0 };
  try {
    unreadFeedback = await processUnreadFeedbackFollowups(
      admin,
      env,
      typeof payload.unreadFeedbackLimit === "number" ? payload.unreadFeedbackLimit : limit,
    );
    if (unreadFeedback.failed > 0) errors.push("Failed to process unread feedback follow-ups.");
  } catch {
    errors.push("Unread feedback follow-up worker unavailable.");
  }

  return json(
    {
      ok: errors.length === 0,
      processed:
        dueReminders.length +
        dueReportShareReminders.length +
        unnotifiedFeedbackResponses.length +
        unreadFeedback.processed,
      feedbackProcessed: unnotifiedFeedbackResponses.length,
      feedbackSent,
      feedbackSkipped,
      remindersProcessed: dueReminders.length,
      sent,
      resolved,
      cancelled,
      reportSharesProcessed: dueReportShareReminders.length,
      reportShareSent,
      reportShareSkipped,
      reportShareCancelled,
      unreadFeedback,
      errors,
    },
    errors.length > 0 ? 500 : 200,
  );
});
