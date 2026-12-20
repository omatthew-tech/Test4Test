import { readStoredStarRating } from "../lib/starRatings";
import { syncAccountDraftOwner } from "../lib/accountDrafts";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Session, User as SupabaseAuthUser } from "@supabase/supabase-js";
import { useLocation } from "react-router-dom";
import {
  getPrimaryAccessLink,
  normalizeAccessLinks,
  normalizeProductTypes,
  productTypesBadges,
} from "../lib/format";
import {
  clearPendingSubmission,
  clearSubmitFlowResume,
  clearStoredOtpChallenge,
  getPendingSubmission,
  getStoredOtpChallenge,
  storeOtpChallenge,
} from "../lib/pendingSubmission";
import { trackAuthenticatedVisit, trackEvent } from "../lib/analytics";
import { ensureEarnVisit } from "../lib/earnExperiment";
import { markEarnAuthentication } from "../lib/earnExperimentVisits";
import { calculateTesterEarnAccess } from "../lib/testerEligibility";
import { estimateSubmissionMinutes } from "../lib/estimateMinutes";
import { normalizeInstructionSteps, serializeInstructionSteps } from "../lib/instructions";
import { notifySubmissionOwnerAboutNewResult } from "../lib/testResultNotifications";
import { notifyTipPaymentMethodsAdded } from "../lib/tipRequests";
import { wait } from "../lib/timing";
import { getAuthErrorMessage, getTestAccountLoginErrorMessage } from "../lib/authTransport";
import { getActiveQuestionSet, getCurrentUser } from "../lib/selectors";
import { slugifyShareName } from "../lib/shareLinks";
import { publishTest, type PublishedTest } from "../lib/testCreator";
import { getPublicTesterKey } from "../lib/publicTesterKey";
import { openReceivedFeedback, type OpenFeedbackResult } from "../lib/feedbackAccess";
import type { NewFeedbackSource } from "../lib/feedbackSource";
import { hasSupabaseConfig, isTestAccountEmail, requireSupabase } from "../lib/supabase";
import {
  AppState,
  CreditTransaction,
  StarRating,
  GooglePlayClosedTestCheckIn,
  GooglePlayClosedTestParticipation,
  GooglePlayClosedTestParticipationStatus,
  ModerationAction,
  OTPChallenge,
  PaymentMethods,
  Question,
  QuestionMode,
  Submission,
  SubmissionDraft,
  SubmissionVersion,
  TestAnswer,
  TestResponse,
  ResponseRecording,
  OtpIntent,
  TesterEarnAccessSummary,
  TesterProfile,
  TesterProfileDraft,
  User,
} from "../types";

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  account_type?: User["accountType"];
  ban_status: User["banStatus"];
  banned_at: string | null;
  paypal_handle?: string | null;
  venmo_handle?: string | null;
  cash_app_handle?: string | null;
  created_at: string;
}
interface TesterProfileRow {
  id: string;
  first_name: string;
  country_code: string;
  region: string | null;
  technology_proficiency: TesterProfile["technologyProficiency"];
  devices: TesterProfile["devices"];
  employment_status: TesterProfile["employmentStatus"];
  work_area: TesterProfile["workArea"] | null;
  paid_test_email_enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface SubmissionRow {
  id: string;
  user_id: string;
  product_name: string;
  product_type?: Submission["productTypes"][number] | null;
  product_types?: Submission["productTypes"] | null;
  description: string;
  target_audience: string;
  instructions: string;
  instruction_steps?: string[] | null;
  google_play_closed_test_instructions?: string | null;
  access_links?: Submission["accessLinks"] | null;
  access_url: string;
  access_method: string;
  requires_recording?: boolean | null;
  needs_google_play_closed_testers?: boolean | null;
  public_share_slug?: string | null;
  public_share_message?: string | null;
  status: Submission["status"];
  question_mode: Submission["questionMode"];
  is_open_for_more_tests: boolean;
  reward_type?: Submission["rewardType"] | null;
  estimated_minutes: number;
  response_count: number;
  last_response_at: string | null;
  promoted?: boolean | null;
  created_at: string;
}

interface SubmissionVersionRow {
  id: string;
  submission_id: string;
  version_number: number;
  title: string;
  description: string | null;
  created_at: string;
  is_active: boolean;
}

interface QuestionSetVersionRow {
  id: string;
  submission_id: string;
  version_number: number;
  created_at: string;
  is_active: boolean;
  mode: QuestionMode;
  questions: Question[];
}

interface TestResponseRow {
  feedback_source?: TestResponse["feedbackSource"];
  feedback_access?: TestResponse["feedbackAccess"];
  has_recording?: boolean;
  id: string;
  submission_id: string;
  submission_version_id?: string | null;
  tester_user_id: string | null;
  public_tester_key?: string | null;
  question_set_version_id: string;
  anonymous_label: string;
  status: TestResponse["status"];
  quality_score: number;
  credit_awarded: boolean;
  submitted_at: string;
  duration_seconds: number;
  answers: TestAnswer[];
  recording_bucket?: string | null;
  recording_path?: string | null;
  recording_file_name?: string | null;
  recording_mime_type?: string | null;
  recording_file_size_bytes?: number | null;
  recording_uploaded_at?: string | null;
  recording_expires_at?: string | null;
  recording_deleted_at?: string | null;
  recording_thumbnail_bucket?: string | null;
  recording_thumbnail_path?: string | null;
  recording_thumbnail_content_type?: string | null;
  recording_thumbnail_size_bytes?: number | null;
  recording_thumbnail_width?: number | null;
  recording_thumbnail_height?: number | null;
  recording_thumbnail_status?: "pending" | "queued" | "processing" | "ready" | "failed" | null;
  recording_thumbnail_attempt_count?: number | null;
  recording_thumbnail_last_attempt_at?: string | null;
  recording_thumbnail_error?: string | null;
  recording_thumbnail_timestamp_ms?: number | null;
  recording_thumbnail_duration_ms?: number | null;
  recording_thumbnail_generation_version?: string | null;
  internal_flags: string[];
}

interface FeedbackRatingRow {
  id: string;
  test_response_id: string;
  rated_by_user_id: string;

  star_rating: StarRating | null;
  rating_value?: string | null;
  created_at: string;
  updated_at: string;
}

interface CreditTransactionRow {
  id: string;
  user_id: string;
  type: CreditTransaction["type"];
  amount: number;
  reason: string;
  related_test_response_id?: string | null;
  created_at: string;
}

interface TestAccountLoginResponse {
  ok?: boolean;
  message?: string;
  error?: string;
  session?: Session | null;
}

interface GooglePlayClosedTestParticipationRow {
  id: string;
  submission_id: string;
  tester_user_id: string;
  founder_user_id: string;
  attempt_number: number;
  started_on: string;
  status: GooglePlayClosedTestParticipationStatus;
  required_days: number;
  completed_at?: string | null;
  missed_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface GooglePlayClosedTestCheckInRow {
  id: string;
  participation_id: string;
  check_in_date: string;
  created_at: string;
}

interface SubmissionRpcResult {
  responseId?: string;
  ok?: boolean;
  message?: string;
  status?: TestResponse["status"];
  qualityScore?: number;
  creditAwarded?: boolean;
}

interface ShareLinkRpcResult {
  slug?: string;
  message?: string | null;
}

interface GooglePlayClosedTestActionResult {
  ok: boolean;
  message: string;
}

interface AppStateContextValue {
  state: AppState;
  currentUser: User | null;
  isLoading: boolean;
  loadError: string | null;
  retryLoad: () => Promise<void>;
  openFeedback: (responseId: string, versionId?: string) => Promise<OpenFeedbackResult>;
  isConfigured: boolean;
  requestOtp: (
    email: string,
    options: { intent: OtpIntent; submissionId?: string },
  ) => Promise<OTPChallenge>;
  verifyOtp: (code: string) => Promise<{
    ok: boolean;
    message: string;
    submissionId?: string | null;
    accountType?: User["accountType"];
  }>;
  completeTesterSignup: (draft: TesterProfileDraft) => Promise<{ ok: boolean; message: string }>;
  updateTesterProfile: (draft: TesterProfileDraft) => Promise<{ ok: boolean; message: string }>;
  getTesterEarnAccessSummary: () => Promise<TesterEarnAccessSummary>;
  createSubmission: (draft: SubmissionDraft, requestId: string) => Promise<PublishedTest>;
  updateSubmissionDetails: (
    submissionId: string,
    draft: SubmissionDraft,
    currentStatus?: Submission["status"],
  ) => Promise<void>;
  activateEarnSubmission: (submissionId: string) => Promise<void>;
  upsertSubmissionShareLink: (
    submissionId: string,
    customMessage: string,
  ) => Promise<{ slug: string; message: string | null }>;
  completeTest: (
    submissionId: string,
    answers: TestAnswer[],
    durationSeconds: number,
    recording?: ResponseRecording | null,
    questionSetVersionId?: string,
    submissionVersionId?: string,
    feedbackSource?: NewFeedbackSource,
  ) => Promise<{ ok: boolean; message: string; creditAwarded: boolean }>;
  reviseTestResponse: (
    responseId: string,
    recording: ResponseRecording,
    durationSeconds: number,
    expectedVersionNumber: number,
  ) => Promise<{ ok: boolean; message: string }>;
  addModerationAction: (
    responseId: string,
    userId: string,
    action: ModerationAction["action"],
    notes: string,
  ) => Promise<void>;
  resetDemo: () => Promise<void>;
  changeEmail: (nextEmail: string) => Promise<{ ok: boolean; message: string }>;
  updatePaymentMethods: (
    paymentMethods: PaymentMethods,
  ) => Promise<{ ok: boolean; message: string }>;
  listEarnSubmissions: (productTypes: Submission["productTypes"]) => Promise<Submission[]>;
  startGooglePlayClosedTestParticipation: (
    submissionId: string,
  ) => Promise<GooglePlayClosedTestActionResult>;
  recordGooglePlayClosedTestCheckIn: (
    submissionId: string,
  ) => Promise<GooglePlayClosedTestActionResult>;
  deleteAccount: () => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
}

const OTP_REQUEST_DEDUPE_WINDOW_MS = 10000;
const emptyState: AppState = {
  currentUserId: null,
  users: [],
  submissions: [],
  submissionVersions: [],
  questionSetVersions: [],
  responses: [],
  feedbackRatings: [],
  creditTransactions: [],
  googlePlayClosedTestParticipations: [],
  googlePlayClosedTestCheckIns: [],
  emailLogs: [],
  moderationActions: [],
  otpChallenge: null,
};

const AppStateContext = createContext<AppStateContextValue | null>(null);
type AppActions = Omit<
  AppStateContextValue,
  "state" | "currentUser" | "isLoading" | "isConfigured" | "loadError"
>;
type AccountState = Pick<AppStateContextValue, "currentUser" | "isLoading" | "isConfigured">;
const AppActionsContext = createContext<AppActions | null>(null);
const AccountStateContext = createContext<AccountState | null>(null);

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function createOtpChallenge(email: string, intent: OtpIntent, submissionId?: string): OTPChallenge {
  return {
    id: createId("otp"),
    email,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 1000 * 60 * 10).toISOString(),
    resendCount: 0,
    submissionId,
    intent,
  };
}

function resolveDisplayName(email: string, authUser?: SupabaseAuthUser | null) {
  const metadataName =
    typeof authUser?.user_metadata?.display_name === "string"
      ? authUser.user_metadata.display_name
      : typeof authUser?.user_metadata?.full_name === "string"
        ? authUser.user_metadata.full_name
        : "";

  if (metadataName.trim()) {
    return metadataName.trim();
  }

  return email
    .split("@")[0]
    .replace(/[._-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function mapTesterProfile(row: TesterProfileRow): TesterProfile {
  return {
    userId: row.id,
    firstName: row.first_name,
    countryCode: row.country_code,
    region: row.region ?? "",
    technologyProficiency: row.technology_proficiency,
    devices: Array.isArray(row.devices) ? row.devices : [],
    employmentStatus: row.employment_status,
    workArea: row.work_area ?? "",
    paidTestEmailEnabled: row.paid_test_email_enabled !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProfile(row: ProfileRow, testerProfile: TesterProfile | null = null): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    accountType: row.account_type ?? "founder",
    testerProfile,
    status: "active",
    createdAt: row.created_at,
    banStatus: row.ban_status === "banned" ? "banned" : "clear",
    bannedAt: row.banned_at,
    paypalHandle: row.paypal_handle ?? null,
    venmoHandle: row.venmo_handle ?? null,
    cashAppHandle: row.cash_app_handle ?? null,
  };
}

function normalizeQuestions(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as Question[];
  }

  return value.map((question, index) => {
    const current = question as Partial<Question>;

    return {
      id:
        typeof current.id === "string" && current.id.trim() ? current.id : `question-${index + 1}`,
      title: typeof current.title === "string" ? current.title : "Untitled question",
      type: current.type === "paragraph" ? "paragraph" : "multiple",
      required: current.required !== false,
      sortOrder: typeof current.sortOrder === "number" ? current.sortOrder : index + 1,
      options: Array.isArray(current.options)
        ? current.options.map((option) => String(option))
        : undefined,
    } satisfies Question;
  });
}

function mapResponseRecording(row: TestResponseRow): ResponseRecording | null {
  if (
    !row.recording_bucket ||
    !row.recording_path ||
    !row.recording_file_name ||
    !row.recording_mime_type ||
    typeof row.recording_file_size_bytes !== "number" ||
    !row.recording_uploaded_at
  ) {
    return null;
  }

  return {
    bucket: row.recording_bucket,
    path: row.recording_path,
    fileName: row.recording_file_name,
    mimeType: row.recording_mime_type,
    fileSizeBytes: row.recording_file_size_bytes,
    uploadedAt: row.recording_uploaded_at,
    expiresAt: row.recording_expires_at ?? null,
    deletedAt: row.recording_deleted_at,
    thumbnail: {
      bucket: row.recording_thumbnail_bucket ?? null,
      path: row.recording_thumbnail_path ?? null,
      contentType: row.recording_thumbnail_content_type ?? null,
      sizeBytes: row.recording_thumbnail_size_bytes ?? null,
      width: row.recording_thumbnail_width ?? null,
      height: row.recording_thumbnail_height ?? null,
      status: row.recording_thumbnail_status ?? null,
      attemptCount: row.recording_thumbnail_attempt_count ?? null,
      lastAttemptAt: row.recording_thumbnail_last_attempt_at ?? null,
      error: row.recording_thumbnail_error ?? null,
      timestampMs: row.recording_thumbnail_timestamp_ms ?? null,
      durationMs: row.recording_thumbnail_duration_ms ?? null,
      generationVersion: row.recording_thumbnail_generation_version ?? null,
    },
  };
}

function mapSubmission(row: SubmissionRow): Submission {
  const accessLinks = normalizeAccessLinks(
    row.access_links && typeof row.access_links === "object"
      ? row.access_links
      : row.access_url && row.product_type
        ? { [row.product_type]: row.access_url }
        : {},
  );
  const productTypes = normalizeProductTypes(
    Array.isArray(row.product_types) && row.product_types.length > 0
      ? row.product_types
      : row.product_type
        ? [row.product_type]
        : (Object.keys(accessLinks) as Submission["productTypes"]),
  );
  const instructionSteps = normalizeInstructionSteps(row.instruction_steps, row.instructions);

  return {
    id: row.id,
    userId: row.user_id,
    productName: row.product_name,
    productTypes,
    description: row.description ?? "",
    targetAudience: row.target_audience ?? "",
    instructions: row.instructions ?? "",
    instructionSteps,
    googlePlayClosedTestInstructions: row.google_play_closed_test_instructions ?? "",
    accessLinks,
    requiresRecording: row.requires_recording === true,
    needsGooglePlayClosedTesters: row.needs_google_play_closed_testers === true,
    publicShareSlug: row.public_share_slug ?? null,
    publicShareMessage: row.public_share_message ?? null,
    status: row.status,
    questionMode: row.question_mode,
    isOpenForMoreTests: row.is_open_for_more_tests,
    rewardType: row.reward_type === "paid" ? "paid" : "credit",
    promoted: row.promoted === true,
    createdAt: row.created_at,
    estimatedMinutes: row.estimated_minutes,
    responseCount: row.response_count ?? 0,
    lastResponseAt: row.last_response_at,
    tags: productTypesBadges(productTypes),
  };
}

function mapSubmissionVersion(row: SubmissionVersionRow): SubmissionVersion {
  return {
    id: row.id,
    submissionId: row.submission_id,
    versionNumber: row.version_number,
    title: row.title,
    description:
      typeof row.description === "string" && row.description.trim() ? row.description.trim() : null,
    createdAt: row.created_at,
    isActive: row.is_active,
  };
}

function mapQuestionSetVersion(row: QuestionSetVersionRow) {
  return {
    id: row.id,
    submissionId: row.submission_id,
    versionNumber: row.version_number,
    createdAt: row.created_at,
    isActive: row.is_active,
    mode: row.mode,
    questions: normalizeQuestions(row.questions),
  };
}

function mapTestResponse(row: TestResponseRow): TestResponse {
  return {
    feedbackSource: row.feedback_source,
    feedbackAccess: row.feedback_access,
    hasRecording: row.has_recording,
    id: row.id,
    submissionId: row.submission_id,
    submissionVersionId: row.submission_version_id ?? row.question_set_version_id,
    testerUserId: row.tester_user_id,
    publicTesterKey: row.public_tester_key ?? null,
    questionSetVersionId: row.question_set_version_id,
    anonymousLabel: row.anonymous_label,
    status: row.status,
    qualityScore: row.quality_score,
    creditAwarded: row.credit_awarded,
    submittedAt: row.submitted_at,
    durationSeconds: row.duration_seconds,
    answers: Array.isArray(row.answers) ? row.answers : [],
    recording: mapResponseRecording(row),
    internalFlags: Array.isArray(row.internal_flags) ? row.internal_flags : [],
  };
}

function mapFeedbackRating(row: FeedbackRatingRow) {
  return {
    id: row.id,
    testResponseId: row.test_response_id,
    ratedByUserId: row.rated_by_user_id,

    starRating: readStoredStarRating(row.star_rating, row.rating_value),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCreditTransaction(row: CreditTransactionRow) {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amount: row.amount,
    reason: row.reason,
    relatedTestResponseId: row.related_test_response_id ?? undefined,
    createdAt: row.created_at,
  };
}

function mapGooglePlayClosedTestParticipation(
  row: GooglePlayClosedTestParticipationRow,
): GooglePlayClosedTestParticipation {
  return {
    id: row.id,
    submissionId: row.submission_id,
    testerUserId: row.tester_user_id,
    founderUserId: row.founder_user_id,
    attemptNumber: row.attempt_number,
    startedOn: row.started_on,
    status: row.status,
    requiredDays: row.required_days,
    completedAt: row.completed_at ?? null,
    missedAt: row.missed_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGooglePlayClosedTestCheckIn(
  row: GooglePlayClosedTestCheckInRow,
): GooglePlayClosedTestCheckIn {
  return {
    id: row.id,
    participationId: row.participation_id,
    checkInDate: row.check_in_date,
    createdAt: row.created_at,
  };
}

function mergeUniqueById<T extends { id: string }>(items: T[]) {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function normalizePathname(pathname: string) {
  return pathname.replace(/\/+$/g, "") || "/";
}

function shouldLoadFullStateForPath(pathname: string, currentUserId: string | null) {
  const normalizedPathname = normalizePathname(pathname);

  if (normalizedPathname === "/test" || normalizedPathname.startsWith("/test/")) {
    return true;
  }

  if (!currentUserId) {
    return false;
  }

  return !(
    normalizedPathname === "/" ||
    normalizedPathname === "/earn" ||
    normalizedPathname === "/analytics" ||
    normalizedPathname === "/buy-credits" ||
    normalizedPathname === "/recordings/shared" ||
    normalizedPathname === "/clips/shared" ||
    normalizedPathname === "/banned" ||
    normalizedPathname === "/get-paid-to-test/signup" ||
    normalizedPathname === "/profile" ||
    normalizedPathname === "/sign-in" ||
    normalizedPathname === "/verify" ||
    normalizedPathname === "/get-paid-to-test" ||
    normalizedPathname === "/blog" ||
    normalizedPathname.startsWith("/blog/")
  );
}

function getTestReferenceForPath(pathname: string) {
  const match = normalizePathname(pathname).match(/^\/test\/([^/]+)/);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

type LoadedStateMode =
  "none" | "light" | "share" | "directory" | "credits" | "recordings" | "full" | `test:${string}`;

function getRequiredStateMode(pathname: string, currentUserId: string | null): LoadedStateMode {
  if (!shouldLoadFullStateForPath(pathname, currentUserId)) return "light";
  const route = normalizePathname(pathname);
  const testReference = getTestReferenceForPath(pathname);
  if (testReference) return `test:${testReference}`;
  if (route === "/share" || route === "/my-tests" || route === "/submit" || route === "/claim")
    return "share";
  if (route === "/credits") return "credits";
  if (route === "/messages" || route.startsWith("/messages/") || route === "/email-preview")
    return "directory";
  if (route === "/recordings") return "recordings";
  return "full";
}

function hasUsableSession(session: Session | null | undefined): session is Session {
  if (!session?.access_token || !session.user) {
    return false;
  }

  if (typeof session.expires_at !== "number") {
    return true;
  }

  return session.expires_at > Math.floor(Date.now() / 1000) + 30;
}

async function ensureAuthenticatedSession(fallbackMessage = "Please sign in again to continue.") {
  const supabase = requireSupabase();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (hasUsableSession(session)) {
    return { supabase, session };
  }

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();

  if (refreshError || !hasUsableSession(refreshed.session)) {
    throw new Error(fallbackMessage);
  }

  return {
    supabase,
    session: refreshed.session,
  };
}

async function signInWithTestAccountPasscode(email: string, passcode: string) {
  const supabase = requireSupabase();
  const fallbackMessage =
    "The test account could not be signed in. Check the passcode and try again.";
  const { data, error } = await supabase.functions.invoke<TestAccountLoginResponse>(
    "test-account-login",
    {
      body: {
        email,
        passcode: passcode.trim(),
      },
    },
  );

  if (error) {
    throw new Error(await getTestAccountLoginErrorMessage(error, fallbackMessage));
  }

  if (!data?.ok || !data.session?.access_token || !data.session.refresh_token) {
    throw new Error(
      getAuthErrorMessage({ message: data?.error ?? data?.message ?? fallbackMessage }),
    );
  }

  const { error: setSessionError } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });

  if (setSessionError) {
    throw new Error(
      "We verified the test account passcode, but could not finish signing you in. Please try again.",
    );
  }

  const { session } = await ensureAuthenticatedSession(
    "We verified the test account passcode, but could not finish signing you in. Please try again.",
  );

  return session;
}

const latestSubmissionSchemaMessage =
  "Your Supabase database is missing the latest submissions, questionnaires, recording, or versioning schema. Run the latest Supabase migrations before editing submissions, questions, recordings, or versions.";
const latestProfilePaymentSchemaMessage =
  "Your Supabase database is missing the latest payment methods schema. Run the 20260405 profile payment methods migration before saving payout details.";
const PAYMENT_METHOD_MAX_LENGTH = 120;
const profileBaseSelectClause =
  "id, email, display_name, account_type, ban_status, banned_at, created_at";
const profilePaymentSelectClause = `${profileBaseSelectClause}, paypal_handle, venmo_handle, cash_app_handle`;

function normalizeOptionalProfileText(value: string | null | undefined) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : null;
}

function normalizeVenmoHandle(value: string | null | undefined) {
  const trimmed = normalizeOptionalProfileText(value);

  if (!trimmed) {
    return null;
  }

  const normalized = trimmed
    .replace(/^https?:\/\/(www\.)?venmo\.com\//i, "")
    .replace(/\s+/g, "")
    .replace(/^@+/, "");

  return normalized ? `@${normalized}` : null;
}

function normalizeCashAppHandle(value: string | null | undefined) {
  const trimmed = normalizeOptionalProfileText(value);

  if (!trimmed) {
    return null;
  }

  const normalized = trimmed
    .replace(/^https?:\/\/(www\.)?cash\.app\/\$?/i, "")
    .replace(/\s+/g, "")
    .replace(/^\$+/, "");

  return normalized ? `$${normalized}` : null;
}

function normalizePaymentMethods(paymentMethods: PaymentMethods): Required<PaymentMethods> {
  return {
    paypalHandle: normalizeOptionalProfileText(paymentMethods.paypalHandle),
    venmoHandle: normalizeVenmoHandle(paymentMethods.venmoHandle),
    cashAppHandle: normalizeCashAppHandle(paymentMethods.cashAppHandle),
  };
}

function validatePaymentMethods(paymentMethods: Required<PaymentMethods>) {
  const labels: Record<keyof Required<PaymentMethods>, string> = {
    paypalHandle: "PayPal",
    venmoHandle: "Venmo",
    cashAppHandle: "Cash App",
  };

  for (const key of Object.keys(labels) as (keyof Required<PaymentMethods>)[]) {
    const value = paymentMethods[key];

    if (value && value.length > PAYMENT_METHOD_MAX_LENGTH) {
      return `${labels[key]} must be ${PAYMENT_METHOD_MAX_LENGTH} characters or fewer.`;
    }
  }

  return null;
}

function isMissingProfilePaymentSchemaError(message: string) {
  const normalized = message.toLowerCase();

  return (
    /column profiles\.(paypal_handle|venmo_handle|cash_app_handle) does not exist/.test(
      normalized,
    ) ||
    normalized.includes('column "paypal_handle" of relation "profiles" does not exist') ||
    normalized.includes('column "venmo_handle" of relation "profiles" does not exist') ||
    normalized.includes('column "cash_app_handle" of relation "profiles" does not exist')
  );
}

function isMissingSubmissionSchemaError(message: string) {
  const normalized = message.toLowerCase();

  return (
    normalized.includes('column "access_links" of relation "submissions" does not exist') ||
    normalized.includes('column "product_types" of relation "submissions" does not exist') ||
    normalized.includes('column "requires_recording" of relation "submissions" does not exist') ||
    normalized.includes('column "instruction_steps" of relation "submissions" does not exist') ||
    normalized.includes(
      'column "needs_google_play_closed_testers" of relation "submissions" does not exist',
    ) ||
    normalized.includes(
      'column "google_play_closed_test_instructions" of relation "submissions" does not exist',
    ) ||
    normalized.includes('column "public_share_slug" of relation "submissions" does not exist') ||
    normalized.includes('column "public_share_message" of relation "submissions" does not exist') ||
    normalized.includes(
      'column "submission_version_id" of relation "test_responses" does not exist',
    ) ||
    normalized.includes('column "public_tester_key" of relation "test_responses" does not exist') ||
    normalized.includes('column "recording_bucket" of relation "test_responses" does not exist') ||
    normalized.includes('column "recording_path" of relation "test_responses" does not exist') ||
    normalized.includes(
      'relation "public.google_play_closed_test_participations" does not exist',
    ) ||
    normalized.includes('relation "public.google_play_closed_test_check_ins" does not exist') ||
    normalized.includes('relation "public.submission_versions" does not exist') ||
    normalized.includes("submission_versions") ||
    normalized.includes("create_submission_with_questions") ||
    normalized.includes("create_recording_submission") ||
    normalized.includes("activate_earn_submission") ||
    normalized.includes("submit_test_response") ||
    normalized.includes("submit_public_test_response") ||
    normalized.includes("upsert_submission_share_link") ||
    normalized.includes("list_earn_submissions") ||
    normalized.includes("start_google_play_closed_test_participation") ||
    normalized.includes("record_google_play_closed_test_check_in") ||
    normalized.includes("p_product_types") ||
    normalized.includes("p_access_links") ||
    normalized.includes("p_requires_recording") ||
    normalized.includes("p_needs_google_play_closed_testers") ||
    normalized.includes("p_google_play_closed_test_instructions") ||
    normalized.includes("p_recording_bucket") ||
    normalized.includes("p_recording_path") ||
    normalized.includes("p_question_set_version_id")
  );
}

function isProfileAuthRace(error: { code?: string; message: string; details?: string | null }) {
  const details = error.details?.toLowerCase() ?? "";
  return (
    error.code === "23503" &&
    error.message.includes("profiles") &&
    details.includes('key is not present in table "users"')
  );
}

async function hydrateProfile(supabase: ReturnType<typeof requireSupabase>, row: ProfileRow) {
  if (row.account_type !== "tester") {
    return mapProfile(row);
  }

  const { data, error } = await supabase
    .from("tester_profiles")
    .select("*")
    .eq("id", row.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  const testerProfile = data ? mapTesterProfile(data as TesterProfileRow) : null;
  return mapProfile(row, testerProfile);
}

async function ensureProfile(authUser: SupabaseAuthUser) {
  const supabase = requireSupabase();
  const email = authUser.email ?? "";
  const displayName = resolveDisplayName(email, authUser);
  const retryDelays = [0, 150, 400];
  const profileUpsertPayload = {
    id: authUser.id,
    email,
    display_name: displayName,
  };
  // Navigation is a read. Retain the previous synchronization behavior when
  // authentication metadata changes, and the upsert/retries for new accounts.
  let existing = await supabase
    .from("profiles")
    .select(profilePaymentSelectClause)
    .eq("id", authUser.id)
    .maybeSingle();
  if (existing.error && isMissingProfilePaymentSchemaError(existing.error.message)) {
    existing = await supabase
      .from("profiles")
      .select(profileBaseSelectClause)
      .eq("id", authUser.id)
      .maybeSingle();
  }
  if (existing.error) throw new Error(existing.error.message);
  if (authUser.is_anonymous) {
    if (!existing.data) throw new Error("Your guest profile could not be loaded.");
    return { ...mapProfile(existing.data as ProfileRow), isGuest: true, email: "" };
  }
  if (
    existing.data &&
    existing.data.email === email &&
    existing.data.display_name === displayName
  ) {
    return hydrateProfile(supabase, existing.data as ProfileRow);
  }
  let lastError: Error | null = null;

  for (const delay of retryDelays) {
    if (delay > 0) {
      await wait(delay);
    }

    const { data, error } = await supabase
      .from("profiles")
      .upsert(profileUpsertPayload, { onConflict: "id" })
      .select(profilePaymentSelectClause)
      .single();

    if (!error) {
      return hydrateProfile(supabase, data as ProfileRow);
    }

    if (isMissingProfilePaymentSchemaError(error.message)) {
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("profiles")
        .upsert(profileUpsertPayload, { onConflict: "id" })
        .select(profileBaseSelectClause)
        .single();

      if (!fallbackError) {
        return hydrateProfile(supabase, fallbackData as ProfileRow);
      }

      if (isProfileAuthRace(fallbackError)) {
        lastError = new Error(
          "We verified your email, but your account is still finishing setup. Please wait a moment and try again.",
        );
        continue;
      }

      throw new Error(fallbackError.message);
    }

    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    if (isProfileAuthRace(error)) {
      lastError = new Error(
        "We verified your email, but your account is still finishing setup. Please wait a moment and try again.",
      );
      continue;
    }

    throw new Error(error.message);
  }

  throw lastError ?? new Error("We could not finish setting up your profile. Please try again.");
}
async function loadOwnedSubmissions(userId: string, signal: AbortSignal) {
  const { data, error } = await requireSupabase()
    .from("submissions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .abortSignal(signal);
  if (error) throw new Error(error.message);
  return ((data ?? []) as SubmissionRow[]).map(mapSubmission);
}

async function loadVisibleSubmissions(
  currentUserId: string | null,
  publicTestReference: string | null,
  signal: AbortSignal,
) {
  const supabase = requireSupabase();
  // A test session needs only the requested test. Keep RLS and the same live/owner
  // visibility rules, including shared slugs and an owner's closed tests.
  if (publicTestReference) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        publicTestReference,
      );
    const { data, error } = await supabase
      .from("submissions")
      .select("*")
      .eq(isUuid ? "id" : "public_share_slug", publicTestReference)
      .limit(1)
      .abortSignal(signal);
    if (error) throw new Error(error.message);
    return ((data ?? []) as SubmissionRow[])
      .filter((row) => row.status === "live" || (currentUserId && row.user_id === currentUserId))
      .map(mapSubmission);
  }
  // One RLS-protected query for the union. Page it so the API row limit
  // cannot hide older owned tests behind a busy public listing.
  const rows: SubmissionRow[] = [];
  const pageSize = 1000;
  for (;;) {
    const query = supabase.from("submissions").select("*");
    const visible = currentUserId
      ? query.or(`and(status.eq.live,is_open_for_more_tests.eq.true),user_id.eq.${currentUserId}`)
      : query.eq("status", "live").eq("is_open_for_more_tests", true);
    const { data, error } = await visible
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + pageSize - 1)
      .abortSignal(signal);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as SubmissionRow[]));
    if (!data || data.length < pageSize) break;
  }
  return mergeUniqueById(rows).map(mapSubmission);
}

async function loadVisibleSubmissionVersions(submissionIds: string[], signal: AbortSignal) {
  if (submissionIds.length === 0) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("submission_versions")
    .select("*")
    .in("submission_id", submissionIds)
    .order("version_number", { ascending: false })
    .abortSignal(signal);

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  return ((data ?? []) as SubmissionVersionRow[]).map(mapSubmissionVersion);
}

async function loadVisibleQuestionSets(submissionIds: string[], signal: AbortSignal) {
  if (submissionIds.length === 0) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("question_set_versions")
    .select("*")
    .in("submission_id", submissionIds)
    .order("version_number", { ascending: false })
    .abortSignal(signal);

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  return ((data ?? []) as QuestionSetVersionRow[]).map(mapQuestionSetVersion);
}

async function loadReceivedResponses(signal: AbortSignal) {
  const { data, error } = await requireSupabase().rpc("list_received_feedback").abortSignal(signal);
  if (error) throw new Error(error.message);
  return (data ?? []) as TestResponseRow[];
}

async function loadResponses(
  currentUserId: string | null,
  ownedSubmissionIds: string[],
  signal: AbortSignal,
) {
  if (!currentUserId) {
    return [];
  }

  const supabase = requireSupabase();
  const [{ data: authoredRows, error: authoredError }, ownedRows] = await Promise.all([
    supabase
      .from("test_responses")
      .select("*")
      .eq("tester_user_id", currentUserId)
      .order("submitted_at", { ascending: false })
      .abortSignal(signal),
    ownedSubmissionIds.length ? loadReceivedResponses(signal) : [],
  ]);

  if (authoredError) {
    throw new Error(authoredError.message);
  }

  return mergeUniqueById([...((authoredRows ?? []) as TestResponseRow[]), ...ownedRows])
    .map(mapTestResponse)
    .sort(
      (first, second) =>
        new Date(second.submittedAt).getTime() - new Date(first.submittedAt).getTime(),
    );
}

async function loadFeedbackRatings(currentUserId: string | null, signal: AbortSignal) {
  if (!currentUserId) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("feedback_ratings")
    .select("*")
    .eq("rated_by_user_id", currentUserId)
    .abortSignal(signal);

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as FeedbackRatingRow[]).map(mapFeedbackRating);
}

async function loadCreditTransactions(currentUserId: string | null, signal: AbortSignal) {
  if (!currentUserId) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("credit_transactions")
    .select("*")
    .eq("user_id", currentUserId)
    .order("created_at", { ascending: false })
    .abortSignal(signal);

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as CreditTransactionRow[]).map(mapCreditTransaction);
}

async function loadGooglePlayClosedTestParticipations(
  currentUserId: string | null,
  signal: AbortSignal,
) {
  if (!currentUserId) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("google_play_closed_test_participations")
    .select("*")
    .or(`tester_user_id.eq.${currentUserId},founder_user_id.eq.${currentUserId}`)
    .order("created_at", { ascending: false })
    .abortSignal(signal);

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      return [];
    }

    throw new Error(error.message);
  }

  return ((data ?? []) as GooglePlayClosedTestParticipationRow[]).map(
    mapGooglePlayClosedTestParticipation,
  );
}

async function loadGooglePlayClosedTestCheckIns(participationIds: string[], signal: AbortSignal) {
  if (participationIds.length === 0) {
    return [];
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("google_play_closed_test_check_ins")
    .select("*")
    .in("participation_id", participationIds)
    .order("check_in_date", { ascending: true })
    .abortSignal(signal);

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      return [];
    }

    throw new Error(error.message);
  }

  return ((data ?? []) as GooglePlayClosedTestCheckInRow[]).map(mapGooglePlayClosedTestCheckIn);
}

async function loadEarnSubmissionsForProductTypes(productTypes: Submission["productTypes"]) {
  const supabase = requireSupabase();
  const normalizedProductTypes = normalizeProductTypes(productTypes);

  if (normalizedProductTypes.length === 0) {
    return [];
  }

  const { data, error } = await supabase.rpc("list_earn_submissions", {
    p_product_types: normalizedProductTypes,
  });

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  return ((data ?? []) as SubmissionRow[]).map(mapSubmission);
}

async function persistLegacySubmission(draft: SubmissionDraft, questions: Question[]) {
  const { supabase } = await ensureAuthenticatedSession(
    "Please sign in again before publishing your app.",
  );
  const productTypes = normalizeProductTypes(draft.productTypes);
  const accessLinks = normalizeAccessLinks(
    productTypes.reduce<SubmissionDraft["accessLinks"]>((links, productType) => {
      const value = draft.accessLinks[productType];

      if (typeof value === "string") {
        links[productType] = value;
      }

      return links;
    }, {}),
  );
  const primaryAccessLink = getPrimaryAccessLink(accessLinks, productTypes);

  if (!primaryAccessLink) {
    throw new Error("Add at least one public link before creating the submission.");
  }

  const { data, error } = await supabase.rpc("create_submission_with_questions", {
    p_product_name: draft.productName,
    p_product_types: productTypes,
    p_description: draft.description,
    p_target_audience: draft.targetAudience,
    p_instructions: draft.instructions,
    p_access_links: accessLinks,
    p_requires_recording: true,
    p_needs_google_play_closed_testers: draft.needsGooglePlayClosedTesters,
    p_google_play_closed_test_instructions: draft.needsGooglePlayClosedTesters
      ? draft.googlePlayClosedTestInstructions
      : "",
    p_question_mode: draft.questionMode,
    p_questions: questions,
    p_estimated_minutes: estimateSubmissionMinutes(questions, draft.requiresRecording),
  });

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  if (typeof data !== "string") {
    throw new Error("The submission could not be created.");
  }

  return data;
}

async function persistRecordingSubmission(draft: SubmissionDraft) {
  const { supabase } = await ensureAuthenticatedSession(
    "Please sign in again before publishing your app.",
  );
  const instructionSteps = normalizeInstructionSteps(draft.instructionSteps, draft.instructions);
  const accessLinks = normalizeAccessLinks(draft.accessLinks);

  if (!accessLinks.website) {
    throw new Error("Add a public website link before creating the submission.");
  }

  const { data, error } = await supabase.rpc("create_recording_submission", {
    p_product_name: draft.productName,
    p_description: draft.description,
    p_instruction_steps: instructionSteps,
    p_access_links: accessLinks,
  });

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  if (typeof data !== "string") {
    throw new Error("The submission could not be created.");
  }

  return data;
}

async function persistEarnSubmissionActivation(submissionId: string) {
  const { supabase } = await ensureAuthenticatedSession(
    "Please sign in again before choosing an Earn test.",
  );
  const { data, error } = await supabase.rpc("activate_earn_submission", {
    p_submission_id: submissionId,
  });

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  if (typeof data !== "string") {
    throw new Error("The Earn test could not be changed.");
  }
}

async function persistSubmissionDetails(
  submissionId: string,
  draft: SubmissionDraft,
  estimatedMinutes: number,
  nextStatus?: Submission["status"],
) {
  const { supabase } = await ensureAuthenticatedSession(
    "Please sign in again before updating your app.",
  );
  const productTypes = normalizeProductTypes(draft.productTypes);

  if (productTypes.length === 0) {
    throw new Error("Select at least one app type before saving.");
  }

  const accessLinks = normalizeAccessLinks(draft.accessLinks);
  const primaryAccessLink = getPrimaryAccessLink(accessLinks, productTypes);

  if (!primaryAccessLink) {
    throw new Error("Add at least one public link before saving.");
  }

  const { error } = await supabase
    .from("submissions")
    .update({
      product_name: draft.productName.trim(),
      product_type: productTypes[0],
      product_types: productTypes,
      description: draft.description,
      target_audience: draft.targetAudience,
      instructions: serializeInstructionSteps(draft.instructionSteps),
      instruction_steps: normalizeInstructionSteps(draft.instructionSteps, draft.instructions),
      google_play_closed_test_instructions: draft.needsGooglePlayClosedTesters
        ? draft.googlePlayClosedTestInstructions
        : "",
      access_url: primaryAccessLink.url,
      access_links: accessLinks,
      requires_recording: true,
      needs_google_play_closed_testers: draft.needsGooglePlayClosedTesters,
      estimated_minutes: estimatedMinutes,
      ...(nextStatus ? { status: nextStatus } : {}),
    })
    .eq("id", submissionId)
    .select("id")
    .single();

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }
}

async function persistSubmissionShareLink(submissionId: string, customMessage: string) {
  const { supabase } = await ensureAuthenticatedSession(
    "Please sign in again before sharing your test.",
  );
  const { data, error } = await supabase.rpc("upsert_submission_share_link", {
    p_submission_id: submissionId,
    p_custom_message: customMessage,
  });

  if (error) {
    if (isMissingSubmissionSchemaError(error.message)) {
      throw new Error(latestSubmissionSchemaMessage);
    }

    throw new Error(error.message);
  }

  const result = (data ?? {}) as ShareLinkRpcResult;
  const slug = typeof result.slug === "string" ? result.slug.trim() : "";

  if (!slug) {
    throw new Error("The share link could not be created.");
  }

  return {
    slug,
    message: typeof result.message === "string" ? result.message : null,
  };
}
export function AppStateProvider({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const designSystemFixturesEnabled =
    import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1";
  const [state, setState] = useState<AppState>(() => ({
    ...emptyState,
    otpChallenge: getStoredOtpChallenge(),
  }));
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const publishingGuest = useRef(false);
  const loadIdRef = useRef(0);
  const loadedStateModeRef = useRef<LoadedStateMode>("none");
  // Only ordinary navigation can reuse a recently verified identity. Mutations,
  // account changes, retries and sensitive routes always go back to the server.
  const accountCache = useRef<{
    authUser: SupabaseAuthUser;
    profile: User;
    expiresAt: number;
  } | null>(null);
  const loadControllerRef = useRef<AbortController | null>(null);
  const fixtureSearch = designSystemFixturesEnabled ? search : "";
  const otpRequestInFlightRef = useRef<Map<string, Promise<OTPChallenge>>>(new Map());
  const recentOtpRequestsRef = useRef<Map<string, { challenge: OTPChallenge; sentAt: number }>>(
    new Map(),
  );

  const refreshState = useCallback(
    async (authUserOverride?: SupabaseAuthUser | null, navigation = false) => {
      const loadId = ++loadIdRef.current;
      loadControllerRef.current?.abort();
      const controller = new AbortController();
      loadControllerRef.current = controller;
      const signal = controller.signal;
      let currentProfile: User | null = null;
      let loadFailed = false;
      // Clear a previous failure only after this load succeeds. Redirects must
      // stay blocked while retrying authentication or route data.

      if (designSystemFixturesEnabled) {
        const { createDesignSystemFixtureState } = await import("../testing/designSystemFixtures");
        if (loadId !== loadIdRef.current) {
          return;
        }
        const fixture = createDesignSystemFixtureState(fixtureSearch);
        const saved = sessionStorage.getItem("ds-creator-workspace");
        setState(
          saved && !new URLSearchParams(fixtureSearch).has("ds-user") && !fixture.currentUserId
            ? JSON.parse(saved)
            : fixture,
        );
        loadedStateModeRef.current = "full";
        setLoadError(null);
        setIsLoading(false);
        return;
      }

      if (!hasSupabaseConfig) {
        setState({
          ...emptyState,
          otpChallenge: getStoredOtpChallenge(),
        });
        loadedStateModeRef.current = "light";
        setLoadError(null);
        setIsLoading(false);
        return;
      }

      try {
        const supabase = requireSupabase();
        let authUser = authUserOverride;
        const cached = accountCache.current;
        if (
          navigation &&
          cached &&
          cached.expiresAt > Date.now() &&
          !["/admin", "/profile", "/banned", "/verify", "/claim"].includes(
            normalizePathname(pathname),
          )
        ) {
          const { data, error } = await supabase.auth.getSession();
          signal.throwIfAborted();
          const local = data.session?.user;
          if (
            !error &&
            local?.id === cached.authUser.id &&
            local.updated_at === cached.authUser.updated_at
          ) {
            authUser = cached.authUser;
            currentProfile = cached.profile;
          }
        }
        if (!currentProfile) accountCache.current = null;
        if (authUser === undefined) {
          const { data, error } = await supabase.auth.getUser();
          // A missing/invalid session is signed out; a service or network error
          // is an unknown auth state and must not cause a sign-in redirect.
          if (
            error &&
            error.name !== "AuthSessionMissingError" &&
            error.status !== 401 &&
            error.status !== 403
          ) {
            throw error;
          }
          authUser = error ? null : data.user;
        }
        signal.throwIfAborted();
        const currentUserId = authUser?.id ?? null;
        syncAccountDraftOwner(currentUserId);
        if (authUser && !currentProfile) {
          currentProfile = await ensureProfile(authUser);
          signal.throwIfAborted();
          if (!authUser.is_anonymous && currentProfile.banStatus !== "banned") {
            accountCache.current = {
              authUser,
              profile: currentProfile,
              expiresAt: Date.now() + 30_000,
            };
          }
        }
        const shouldLoadFullState = shouldLoadFullStateForPath(pathname, currentUserId);
        const nextStateMode = getRequiredStateMode(pathname, currentUserId);
        const shouldShowLoading =
          loadedStateModeRef.current === "none" ||
          (nextStateMode !== "light" &&
            loadedStateModeRef.current !== "full" &&
            loadedStateModeRef.current !== nextStateMode);

        if (shouldShowLoading) {
          setIsLoading(true);
        }

        if (currentProfile) {
          trackAuthenticatedVisit(currentProfile.id);
        }

        if (currentProfile?.banStatus === "banned") {
          if (loadId !== loadIdRef.current) {
            return;
          }

          setState({
            currentUserId,
            users: [currentProfile],
            submissions: [],
            submissionVersions: [],
            questionSetVersions: [],
            responses: [],
            feedbackRatings: [],
            creditTransactions: [],
            googlePlayClosedTestParticipations: [],
            googlePlayClosedTestCheckIns: [],
            emailLogs: [],
            moderationActions: [],
            otpChallenge: getStoredOtpChallenge(),
          });
          loadedStateModeRef.current = "light";
          return;
        }

        if (!shouldLoadFullState) {
          if (loadId !== loadIdRef.current) {
            return;
          }

          setState({
            currentUserId,
            users: currentProfile ? [currentProfile] : [],
            submissions: [],
            submissionVersions: [],
            questionSetVersions: [],
            responses: [],
            feedbackRatings: [],
            creditTransactions: [],
            googlePlayClosedTestParticipations: [],
            googlePlayClosedTestCheckIns: [],
            emailLogs: [],
            moderationActions: [],
            otpChallenge: getStoredOtpChallenge(),
          });
          loadedStateModeRef.current = "light";
          return;
        }

        if (nextStateMode === "credits") {
          const creditTransactions = await loadCreditTransactions(currentUserId, signal);
          signal.throwIfAborted();
          setState({
            ...emptyState,
            currentUserId,
            users: currentProfile ? [currentProfile] : [],
            creditTransactions,
            otpChallenge: getStoredOtpChallenge(),
          });
          loadedStateModeRef.current = "credits";
          return;
        }

        // The owner RPC already redacts locked feedback. Opening a recording
        // atomically verifies access and returns the current balance.
        if (nextStateMode === "recordings") {
          const [submissions, received] = await Promise.all([
            loadOwnedSubmissions(currentUserId!, signal),
            loadReceivedResponses(signal),
          ]);
          signal.throwIfAborted();
          setState({
            ...emptyState,
            currentUserId,
            users: currentProfile ? [currentProfile] : [],
            submissions,
            responses: received.map(mapTestResponse),
            otpChallenge: getStoredOtpChallenge(),
          });
          loadedStateModeRef.current = nextStateMode;
          return;
        }
        const submissions =
          nextStateMode === "share"
            ? await loadOwnedSubmissions(currentUserId!, signal)
            : await loadVisibleSubmissions(
                currentUserId,
                getTestReferenceForPath(pathname),
                signal,
              );
        signal.throwIfAborted();
        if (nextStateMode === "share" || nextStateMode === "directory") {
          setState({
            ...emptyState,
            currentUserId,
            users: currentProfile ? [currentProfile] : [],
            submissions,
            otpChallenge: getStoredOtpChallenge(),
          });
          loadedStateModeRef.current = nextStateMode;
          return;
        }
        const submissionIds = submissions.map((submission) => submission.id);
        const ownedSubmissionIds = currentUserId
          ? submissions
              .filter((submission) => submission.userId === currentUserId)
              .map((submission) => submission.id)
          : [];
        const isTestSession = nextStateMode.startsWith("test:");
        const needsClosedTestProgress =
          !isTestSession ||
          submissions.some((submission) => submission.needsGooglePlayClosedTesters);
        const [
          submissionVersions,
          questionSetVersions,
          responses,
          feedbackRatings,
          creditTransactions,
          googlePlayClosedTestParticipations,
        ] = await Promise.all([
          loadVisibleSubmissionVersions(submissionIds, signal),
          loadVisibleQuestionSets(submissionIds, signal),
          loadResponses(currentUserId, isTestSession ? [] : ownedSubmissionIds, signal),
          isTestSession ? [] : loadFeedbackRatings(currentUserId, signal),
          isTestSession ? [] : loadCreditTransactions(currentUserId, signal),
          needsClosedTestProgress
            ? loadGooglePlayClosedTestParticipations(currentUserId, signal)
            : [],
        ]);
        const googlePlayClosedTestCheckIns = await loadGooglePlayClosedTestCheckIns(
          googlePlayClosedTestParticipations.map((participation) => participation.id),
          signal,
        );

        if (loadId !== loadIdRef.current) {
          return;
        }

        setState({
          currentUserId,
          users: currentProfile ? [currentProfile] : [],
          submissions,
          submissionVersions,
          questionSetVersions,
          responses,
          feedbackRatings,
          creditTransactions,
          googlePlayClosedTestParticipations,
          googlePlayClosedTestCheckIns,
          emailLogs: [],
          moderationActions: [],
          otpChallenge: getStoredOtpChallenge(),
        });
        loadedStateModeRef.current = nextStateMode;
      } catch (error) {
        if (signal.aborted) return;
        if (loadId !== loadIdRef.current) {
          return;
        }

        console.error(error);
        loadFailed = true;
        accountCache.current = null;
        setLoadError("We couldn't load this page. Please try again.");
        setState({
          ...emptyState,
          currentUserId: currentProfile?.id ?? null,
          users: currentProfile ? [currentProfile] : [],
          otpChallenge: getStoredOtpChallenge(),
        });
        // Failed data is never marked as loaded or mistaken for a signed-out user.
        loadedStateModeRef.current = "none";
        return;
      } finally {
        if (loadId === loadIdRef.current) {
          if (!signal.aborted && !loadFailed) setLoadError(null);
          setIsLoading(false);
        }
      }
    },
    [designSystemFixturesEnabled, pathname, fixtureSearch],
  );

  useEffect(() => {
    void refreshState(undefined, true);
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [refreshState]);

  useEffect(() => {
    if (
      designSystemFixturesEnabled &&
      state.currentUserId &&
      state.submissions.some(
        (item) => item.id.startsWith("submission-created-") && item.userId === state.currentUserId,
      )
    ) {
      sessionStorage.setItem("ds-creator-workspace", JSON.stringify(state));
    }
  }, [designSystemFixturesEnabled, state]);

  const handleAuthChange = useEffectEvent((event: string, session: Session | null) => {
    if (publishingGuest.current && session?.user.is_anonymous) return;
    const cached = accountCache.current;
    if (
      event === "SIGNED_IN" &&
      cached &&
      cached.expiresAt > Date.now() &&
      session?.user.id === cached.authUser.id &&
      session.user.updated_at === cached.authUser.updated_at
    )
      return;
    accountCache.current = null;
    // An email link opened in another tab may replace the shared Auth session.
    // Reload to discard chat, media caches, and all previous-account component state.
    if (state.currentUserId && session?.user.id && state.currentUserId !== session.user.id) {
      syncAccountDraftOwner(session.user.id);
      if (
        state.users.find((user) => user.id === state.currentUserId)?.isGuest &&
        pathname === "/claim"
      )
        window.location.replace("/earn");
      else window.location.reload();
      return;
    }
    void refreshState(session?.user ?? null);
  });

  useEffect(() => {
    if (!hasSupabaseConfig) {
      return undefined;
    }

    const supabase = requireSupabase();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // The explicit initial getUser() above remains the authoritative initial
      // check. INITIAL_SESSION must not start a second copy of every query.
      if (event !== "INITIAL_SESSION") handleAuthChange(event, session);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AppStateContextValue>(() => {
    const currentUser = getCurrentUser(state);
    const requiredStateMode = getRequiredStateMode(pathname, currentUser?.id ?? null);
    const effectiveIsLoading =
      isLoading ||
      (!loadError &&
        requiredStateMode !== "light" &&
        loadedStateModeRef.current !== "full" &&
        loadedStateModeRef.current !== requiredStateMode);

    return {
      state,
      currentUser,
      isLoading: effectiveIsLoading,
      loadError,
      async retryLoad() {
        setIsLoading(true);
        await refreshState();
      },
      isConfigured: designSystemFixturesEnabled ? false : hasSupabaseConfig,
      async requestOtp(email, options) {
        const { intent, submissionId } = options;
        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedEmail) {
          throw new Error("Add an email so we can send the one-time code.");
        }

        const requestKey = `${intent}::${normalizedEmail}::${submissionId ?? ""}`;
        const now = Date.now();

        for (const [key, entry] of recentOtpRequestsRef.current.entries()) {
          if (now - entry.sentAt >= OTP_REQUEST_DEDUPE_WINDOW_MS) {
            recentOtpRequestsRef.current.delete(key);
          }
        }

        const recentRequest = recentOtpRequestsRef.current.get(requestKey);

        if (recentRequest && now - recentRequest.sentAt < OTP_REQUEST_DEDUPE_WINDOW_MS) {
          storeOtpChallenge(recentRequest.challenge);
          setState((current) => ({
            ...current,
            otpChallenge: recentRequest.challenge,
          }));
          return recentRequest.challenge;
        }

        const inFlightRequest = otpRequestInFlightRef.current.get(requestKey);

        if (inFlightRequest) {
          return inFlightRequest;
        }

        const sendPromise = (async () => {
          if (!isTestAccountEmail(normalizedEmail)) {
            const supabase = requireSupabase();
            const { error } = await supabase.auth.signInWithOtp({
              email: normalizedEmail,
              options: {
                shouldCreateUser: intent !== "sign_in",
              },
            });

            if (error) {
              if (
                intent === "sign_in" &&
                error.code === "otp_disabled" &&
                /signups not allowed for otp/i.test(error.message)
              ) {
                throw new Error(
                  "Check your email address, or choose Sign up if you're new to Test4Test.",
                );
              }
              throw new Error(getAuthErrorMessage(error));
            }
          }

          const challenge = createOtpChallenge(normalizedEmail, intent, submissionId);
          recentOtpRequestsRef.current.set(requestKey, {
            challenge,
            sentAt: Date.now(),
          });
          storeOtpChallenge(challenge);
          setState((current) => ({
            ...current,
            otpChallenge: challenge,
          }));
          trackEvent("email_signup_requested");

          return challenge;
        })();

        otpRequestInFlightRef.current.set(requestKey, sendPromise);

        try {
          return await sendPromise;
        } finally {
          otpRequestInFlightRef.current.delete(requestKey);
        }
      },
      async verifyOtp(code) {
        const challenge = state.otpChallenge ?? getStoredOtpChallenge();

        if (!challenge) {
          return { ok: false, message: "Request a new code to continue." };
        }

        if (new Date(challenge.expiresAt).getTime() < Date.now()) {
          clearStoredOtpChallenge();
          setState((current) => ({
            ...current,
            otpChallenge: null,
          }));
          return { ok: false, message: "That code expired. Please request a new one." };
        }

        let authUser: SupabaseAuthUser;

        // Capture the source before SIGNED_IN callbacks can hydrate and render Earn.
        markEarnAuthentication(challenge.intent !== "sign_in");

        if (isTestAccountEmail(challenge.email)) {
          try {
            const session = await signInWithTestAccountPasscode(challenge.email, code);
            authUser = session.user;
          } catch (testAccountError) {
            return {
              ok: false,
              message:
                testAccountError instanceof Error
                  ? testAccountError.message
                  : "The test account could not be signed in. Check the passcode and try again.",
            };
          }
        } else {
          const supabase = requireSupabase();
          const { data, error } = await supabase.auth.verifyOtp({
            email: challenge.email,
            token: code.trim(),
            type: "email",
          });

          if (error) {
            if (isMissingSubmissionSchemaError(error.message)) {
              return { ok: false, message: latestSubmissionSchemaMessage };
            }

            return { ok: false, message: getAuthErrorMessage(error) };
          }

          if (data.session?.access_token && data.session.refresh_token) {
            const { error: setSessionError } = await supabase.auth.setSession({
              access_token: data.session.access_token,
              refresh_token: data.session.refresh_token,
            });

            if (setSessionError) {
              clearStoredOtpChallenge();
              setState((current) => ({
                ...current,
                otpChallenge: null,
              }));
              return {
                ok: false,
                message:
                  "We verified your email, but could not finish signing you in. Please request a new code and try again.",
              };
            }
          }

          try {
            const { session } = await ensureAuthenticatedSession(
              "We verified your email, but could not finish signing you in. Please request a new code and try again.",
            );
            authUser = session.user;
          } catch (sessionError) {
            clearStoredOtpChallenge();
            setState((current) => ({
              ...current,
              otpChallenge: null,
            }));
            return {
              ok: false,
              message:
                sessionError instanceof Error
                  ? sessionError.message
                  : "We verified your email, but could not finish signing you in. Please request a new code and try again.",
            };
          }
        }

        let verifiedProfile = await ensureProfile(authUser);
        if (challenge.intent === "founder_signup" && verifiedProfile.accountType === "pending") {
          const supabase = requireSupabase();
          const { error } = await supabase.rpc("complete_founder_signup");

          if (error) {
            return { ok: false, message: error.message };
          }

          verifiedProfile = await ensureProfile(authUser);
        }

        trackEvent("email_verified");
        trackAuthenticatedVisit(verifiedProfile.id);

        clearStoredOtpChallenge();
        setState((current) => ({
          ...current,
          otpChallenge: null,
        }));

        if (verifiedProfile.banStatus === "banned") {
          await refreshState(authUser);
          return {
            ok: true,
            message: "Email verified. You're ready to go.",
            accountType: verifiedProfile.accountType,
          };
        }

        let createdSubmissionId: string | null = null;

        if (challenge.submissionId) {
          clearSubmitFlowResume();
          const pendingSubmission = getPendingSubmission(challenge.submissionId);

          if (pendingSubmission) {
            createdSubmissionId =
              pendingSubmission.version === 2
                ? await persistRecordingSubmission(pendingSubmission.draft)
                : await persistLegacySubmission(
                    pendingSubmission.draft,
                    pendingSubmission.questions,
                  );
            clearPendingSubmission(challenge.submissionId);
          }
        }

        await refreshState();

        return {
          ok: true,
          message: "Email verified. You're ready to go.",
          accountType: verifiedProfile.accountType,
          submissionId: createdSubmissionId,
        };
      },
      async completeTesterSignup(draft) {
        if (
          !draft.technologyProficiency ||
          !draft.employmentStatus ||
          (draft.employmentStatus !== "student" &&
            draft.employmentStatus !== "retired" &&
            draft.employmentStatus !== "not_employed" &&
            !draft.workArea)
        ) {
          return { ok: false, message: "Complete each tester profile question before signing up." };
        }

        if (designSystemFixturesEnabled) {
          if (!currentUser) {
            return { ok: false, message: "Verify your email before completing tester signup." };
          }

          const now = new Date().toISOString();
          const testerProfile: TesterProfile = {
            ...draft,
            userId: currentUser.id,
            technologyProficiency: draft.technologyProficiency,
            employmentStatus: draft.employmentStatus,
            workArea: draft.workArea,
            createdAt: currentUser.testerProfile?.createdAt ?? now,
            updatedAt: now,
          };
          setState((current) => ({
            ...current,
            users: current.users.map((user) =>
              user.id === currentUser.id
                ? {
                    ...user,
                    displayName: draft.firstName.trim(),
                    accountType: "tester",
                    testerProfile,
                  }
                : user,
            ),
          }));
          return { ok: true, message: "Tester account created." };
        }

        const supabase = requireSupabase();
        const { error } = await supabase.rpc("complete_tester_signup", {
          p_first_name: draft.firstName,
          p_country_code: draft.countryCode,
          p_region: draft.region || null,
          p_technology_proficiency: draft.technologyProficiency,
          p_devices: draft.devices,
          p_employment_status: draft.employmentStatus,
          p_work_area: draft.workArea || null,
        });

        if (error) {
          return { ok: false, message: error.message };
        }

        await refreshState();
        return { ok: true, message: "Tester account created." };
      },
      async updateTesterProfile(draft) {
        if (
          !draft.technologyProficiency ||
          !draft.employmentStatus ||
          (draft.employmentStatus !== "student" &&
            draft.employmentStatus !== "retired" &&
            draft.employmentStatus !== "not_employed" &&
            !draft.workArea)
        ) {
          return { ok: false, message: "Complete each tester profile question before saving." };
        }

        if (designSystemFixturesEnabled) {
          if (!currentUser?.testerProfile) {
            return { ok: false, message: "A tester profile could not be loaded." };
          }

          const testerProfile: TesterProfile = {
            ...currentUser.testerProfile,
            ...draft,
            technologyProficiency: draft.technologyProficiency,
            employmentStatus: draft.employmentStatus,
            workArea: draft.workArea,
            updatedAt: new Date().toISOString(),
          };
          setState((current) => ({
            ...current,
            users: current.users.map((user) =>
              user.id === currentUser.id
                ? { ...user, displayName: draft.firstName.trim(), testerProfile }
                : user,
            ),
          }));
          return { ok: true, message: "Tester profile saved." };
        }

        const supabase = requireSupabase();
        const { error } = await supabase.rpc("update_tester_profile", {
          p_first_name: draft.firstName,
          p_country_code: draft.countryCode,
          p_region: draft.region || null,
          p_technology_proficiency: draft.technologyProficiency,
          p_devices: draft.devices,
          p_employment_status: draft.employmentStatus,
          p_work_area: draft.workArea || null,
          p_paid_test_email_enabled: draft.paidTestEmailEnabled,
        });

        if (error) {
          return { ok: false, message: error.message };
        }

        await refreshState();
        return { ok: true, message: "Tester profile saved." };
      },
      async getTesterEarnAccessSummary() {
        if (!currentUser || currentUser.accountType !== "tester") {
          return {
            completedCreditTests: 0,
            fiveStarRatings: 0,
            paidAccessUnlocked: false,
          };
        }

        if (designSystemFixturesEnabled) {
          return calculateTesterEarnAccess(currentUser.id, state.responses, state.feedbackRatings);
        }

        const supabase = requireSupabase();
        const { data, error } = await supabase.rpc("get_tester_earn_access_summary");

        if (error) throw new Error(error.message);

        const summary = (data ?? {}) as Partial<TesterEarnAccessSummary>;
        return {
          completedCreditTests: Math.max(Number(summary.completedCreditTests) || 0, 0),
          fiveStarRatings: Math.max(Number(summary.fiveStarRatings) || 0, 0),
          paidAccessUnlocked: summary.paidAccessUnlocked === true,
        };
      },
      async createSubmission(draft, requestId) {
        if (designSystemFixturesEnabled) {
          const owner: User = currentUser ?? {
            id: "guest-founder",
            displayName: "Guest",
            email: "",
            isGuest: true,
            accountType: "founder",
            banStatus: "clear",
            status: "active",
            createdAt: new Date().toISOString(),
          };
          if (owner.isGuest && state.submissions.some((item) => item.userId === owner.id))
            throw new Error("Claim your test before creating another.");
          if (owner.accountType !== "founder") {
            throw new Error("Only founder accounts can submit apps.");
          }

          const productTypes = normalizeProductTypes(draft.productTypes);
          const accessLinks = normalizeAccessLinks(draft.accessLinks);
          const instructionSteps = normalizeInstructionSteps(
            draft.instructionSteps,
            draft.instructions,
          );

          if (!draft.productName.trim()) {
            throw new Error("Add an app name before publishing.");
          }

          if (!getPrimaryAccessLink(accessLinks, productTypes)) {
            throw new Error("Add at least one public link before publishing.");
          }

          const createdAt = new Date().toISOString();
          const createdId = createId("submission-created");
          const submissionVersionId = createId("submission-version");
          const questionSetVersionId = createId("question-set-version");
          const submission: Submission = {
            id: createdId,
            userId: owner.id,
            productName: draft.productName.trim(),
            productTypes,
            description: draft.description,
            targetAudience: draft.targetAudience,
            instructions: serializeInstructionSteps(instructionSteps),
            instructionSteps,
            googlePlayClosedTestInstructions: draft.googlePlayClosedTestInstructions,
            accessLinks,
            requiresRecording: draft.requiresRecording,
            needsGooglePlayClosedTesters: draft.needsGooglePlayClosedTesters,
            publicShareSlug: slugifyShareName(draft.productName),
            publicShareMessage: null,
            status: "live",
            questionMode: draft.questionMode,
            isOpenForMoreTests: true,
            rewardType: "credit",
            promoted: false,
            createdAt,
            estimatedMinutes: estimateSubmissionMinutes([], draft.requiresRecording),
            responseCount: 0,
            lastResponseAt: null,
            tags: productTypesBadges(productTypes),
          };

          setState((current) => ({
            ...current,
            users: currentUser ? current.users : [owner, ...current.users],
            currentUserId: owner.id,
            submissions: [
              submission,
              ...current.submissions.map((item) =>
                item.userId === owner.id && item.status === "live"
                  ? { ...item, isOpenForMoreTests: false }
                  : item,
              ),
            ],
            submissionVersions: [
              {
                id: submissionVersionId,
                submissionId: createdId,
                versionNumber: 1,
                title: "Version 1",
                description: null,
                createdAt,
                isActive: true,
              },
              ...current.submissionVersions,
            ],
            questionSetVersions: [
              {
                id: questionSetVersionId,
                submissionId: createdId,
                versionNumber: 1,
                createdAt,
                isActive: true,
                mode: draft.questionMode,
                questions: [],
              },
              ...current.questionSetVersions,
            ],
          }));
          return { id: createdId, slug: submission.publicShareSlug! };
        }
        publishingGuest.current = !currentUser;
        try {
          const result = await publishTest(draft, requestId, currentUser?.id ?? null);
          clearSubmitFlowResume();
          await refreshState();
          return result;
        } finally {
          publishingGuest.current = false;
        }
      },
      async updateSubmissionDetails(submissionId, draft, currentStatus) {
        const submission = state.submissions.find((item) => item.id === submissionId);
        const activeQuestionSet = getActiveQuestionSet(state, submissionId);
        const estimatedMinutes = estimateSubmissionMinutes(
          activeQuestionSet?.questions ?? [],
          draft.requiresRecording,
        );
        const nextStatus =
          (submission?.status ?? currentStatus) === "paused" ? "pending_verification" : undefined;

        if (designSystemFixturesEnabled) {
          if (!submission) {
            throw new Error("That app could not be found.");
          }

          if (submission.userId !== currentUser?.id) {
            throw new Error("You can only edit your own apps.");
          }

          const productTypes = normalizeProductTypes(draft.productTypes);
          const accessLinks = normalizeAccessLinks(draft.accessLinks);

          if (productTypes.length === 0) {
            throw new Error("Select at least one app type before saving.");
          }

          if (!getPrimaryAccessLink(accessLinks, productTypes)) {
            throw new Error("Add at least one public link before saving.");
          }

          setState((current) => ({
            ...current,
            submissions: current.submissions.map((item) =>
              item.id === submissionId
                ? {
                    ...item,
                    productName: draft.productName.trim(),
                    productTypes,
                    description: draft.description,
                    targetAudience: draft.targetAudience,
                    instructions: serializeInstructionSteps(draft.instructionSteps),
                    instructionSteps: normalizeInstructionSteps(
                      draft.instructionSteps,
                      draft.instructions,
                    ),
                    googlePlayClosedTestInstructions: draft.needsGooglePlayClosedTesters
                      ? draft.googlePlayClosedTestInstructions
                      : "",
                    accessLinks,
                    requiresRecording: draft.requiresRecording,
                    needsGooglePlayClosedTesters: draft.needsGooglePlayClosedTesters,
                    estimatedMinutes,
                    status: nextStatus ?? item.status,
                  }
                : item,
            ),
          }));
          return;
        }

        await persistSubmissionDetails(submissionId, draft, estimatedMinutes, nextStatus);
        await refreshState();
      },
      async activateEarnSubmission(submissionId) {
        const submission = state.submissions.find((item) => item.id === submissionId);

        if (!submission) {
          throw new Error("That test could not be found.");
        }

        if (!currentUser || submission.userId !== currentUser.id) {
          throw new Error("You can only use one of your own tests on Earn.");
        }

        if (currentUser.accountType !== "founder") {
          throw new Error("Only founder accounts can choose an Earn test.");
        }

        if (submission.status !== "live") {
          throw new Error("That test is unavailable for Earn while it is paused or under review.");
        }

        if (designSystemFixturesEnabled) {
          setState((current) => ({
            ...current,
            submissions: current.submissions.map((item) =>
              item.userId === currentUser.id && item.status === "live"
                ? { ...item, isOpenForMoreTests: item.id === submissionId }
                : item,
            ),
          }));
          return;
        }

        await persistEarnSubmissionActivation(submissionId);
        await refreshState();
      },
      async upsertSubmissionShareLink(submissionId, customMessage) {
        if (designSystemFixturesEnabled) {
          const submission = state.submissions.find((item) => item.id === submissionId);

          if (!submission) {
            throw new Error("That test could not be found.");
          }

          if (submission.userId !== currentUser?.id) {
            throw new Error("You can only share your own tests.");
          }

          if (submission.status !== "live") {
            throw new Error("Only live tests can be shared.");
          }

          const slug =
            submission.publicShareSlug?.trim() || slugifyShareName(submission.productName);
          const message = customMessage.trim() || null;
          setState((current) => ({
            ...current,
            submissions: current.submissions.map((item) =>
              item.id === submissionId
                ? { ...item, publicShareSlug: slug, publicShareMessage: message }
                : item,
            ),
          }));
          return { slug, message };
        }

        const shareLink = await persistSubmissionShareLink(submissionId, customMessage);
        await refreshState();
        return shareLink;
      },
      async openFeedback(responseId, versionId) {
        const ownerId = currentUser?.id;
        const result = await openReceivedFeedback(responseId, versionId);
        if (ownerId)
          setState((current) => {
            if (current.currentUserId !== ownerId) return current;
            return {
              ...current,
              creditBalances:
                typeof result.balance === "number"
                  ? { ...current.creditBalances, [ownerId]: result.balance }
                  : current.creditBalances,
              responses:
                result.response && (result.status === "free" || result.status === "unlocked")
                  ? current.responses.map((response) =>
                      response.id === responseId
                        ? {
                            ...mapTestResponse(result.response as unknown as TestResponseRow),
                            feedbackAccess: result.status as "free" | "unlocked",
                          }
                        : response,
                    )
                  : current.responses,
            };
          });
        return result;
      },
      async completeTest(
        submissionId,
        answers,
        durationSeconds,
        recording,
        questionSetVersionId,
        submissionVersionId,
        feedbackSource = "shared_link",
      ) {
        if (!currentUser) {
          const supabase = requireSupabase();
          let { data, error } = await supabase.rpc("submit_public_test_response", {
            p_submission_id: submissionId,
            p_answers: answers,
            p_duration_seconds: durationSeconds,
            p_public_tester_key: getPublicTesterKey(),
            p_recording_bucket: recording?.bucket ?? null,
            p_recording_path: recording?.path ?? null,
            p_question_set_version_id: questionSetVersionId ?? null,
            p_submission_version_id: submissionVersionId ?? null,
          });

          if (
            error &&
            !recording &&
            (error.message.includes("p_recording_bucket") ||
              error.message.includes("p_recording_path") ||
              error.message.includes("Could not find the function"))
          ) {
            const retry = await supabase.rpc("submit_public_test_response", {
              p_submission_id: submissionId,
              p_answers: answers,
              p_duration_seconds: durationSeconds,
              p_public_tester_key: getPublicTesterKey(),
              p_question_set_version_id: questionSetVersionId ?? null,
              p_submission_version_id: submissionVersionId ?? null,
            });
            data = retry.data;
            error = retry.error;
          }

          if (error) {
            if (isMissingSubmissionSchemaError(error.message)) {
              return {
                ok: false,
                message: latestSubmissionSchemaMessage,
                creditAwarded: false,
              };
            }

            return { ok: false, message: error.message, creditAwarded: false };
          }

          const result = (data ?? {}) as SubmissionRpcResult;
          // The RPC has already committed. Page refreshes must not delay success.
          void refreshState(null);

          if (result.ok) {
            trackEvent("test_completed", { submissionId, public: true });
          }

          return {
            ok: Boolean(result.ok),
            message: result.message ?? "Feedback submitted. Thanks for sharing your thoughts.",
            creditAwarded: Boolean(result.creditAwarded),
          };
        }

        const hadCompletedTest = state.responses.some(
          (response) => response.testerUserId === currentUser.id && response.creditAwarded,
        );
        const supabase = requireSupabase();
        const visitId = await ensureEarnVisit(currentUser.id);
        const responseArgs = {
          p_submission_id: submissionId,
          p_answers: answers,
          p_duration_seconds: durationSeconds,
          p_recording_bucket: recording?.bucket ?? null,
          p_recording_path: recording?.path ?? null,
          p_question_set_version_id: questionSetVersionId ?? null,
          p_submission_version_id: submissionVersionId ?? null,
        };
        let { data, error } = await supabase.rpc("submit_test_response_from_source", {
          ...responseArgs,
          p_visit_id: visitId,
          p_feedback_source: feedbackSource,
        });
        // Older deployments can still accept feedback; the DB trigger counts it without attribution.
        if (feedbackSource === "shared_link" && error?.code === "PGRST202") {
          const retry = await supabase.rpc("submit_test_response", responseArgs);
          data = retry.data;
          error = retry.error;
        }

        if (
          error &&
          feedbackSource === "shared_link" &&
          (error.message.includes("p_question_set_version_id") ||
            error.message.includes("p_submission_version_id") ||
            error.message.includes("Could not find the function"))
        ) {
          const retry = await supabase.rpc("submit_test_response", {
            p_submission_id: submissionId,
            p_answers: answers,
            p_duration_seconds: durationSeconds,
            p_recording_bucket: recording?.bucket ?? null,
            p_recording_path: recording?.path ?? null,
          });
          data = retry.data;
          error = retry.error;
        }

        if (error) {
          if (isMissingSubmissionSchemaError(error.message)) {
            return {
              ok: false,
              message: latestSubmissionSchemaMessage,
              creditAwarded: false,
            };
          }

          return { ok: false, message: error.message, creditAwarded: false };
        }

        const result = (data ?? {}) as SubmissionRpcResult;
        void refreshState();

        if (result.responseId) {
          void notifySubmissionOwnerAboutNewResult(result.responseId);
        }

        if (result.ok) {
          trackEvent("test_completed", { submissionId });

          if (!hadCompletedTest) {
            trackEvent("first_test_completed", { submissionId });
          }
        }

        return {
          ok: Boolean(result.ok),
          message: result.message ?? "Test submitted.",
          creditAwarded: result.creditAwarded === true,
        };
      },
      async reviseTestResponse(responseId, recording, durationSeconds, expectedVersionNumber) {
        if (!currentUser) {
          return { ok: false, message: "Verify your email before revising feedback." };
        }

        const supabase = requireSupabase();
        const { data, error } = await supabase.rpc("revise_test_recording", {
          p_response_id: responseId,
          p_recording_bucket: recording.bucket,
          p_recording_path: recording.path,
          p_duration_seconds: durationSeconds,
          p_expected_version_number: expectedVersionNumber,
        });

        if (error) {
          if (isMissingSubmissionSchemaError(error.message)) {
            return { ok: false, message: latestSubmissionSchemaMessage };
          }

          return { ok: false, message: error.message };
        }

        const result = (data ?? {}) as SubmissionRpcResult;
        void refreshState();

        if (result.responseId) {
          void notifySubmissionOwnerAboutNewResult(result.responseId);
        }

        return {
          ok: Boolean(result.ok),
          message: result.message ?? "Feedback revised.",
        };
      },
      async addModerationAction() {
        return;
      },
      async resetDemo() {
        return;
      },
      async changeEmail(nextEmail: string) {
        if (!currentUser) {
          return { ok: false, message: "Sign in to change your email." };
        }

        const normalizedEmail = nextEmail.trim().toLowerCase();

        if (!normalizedEmail) {
          return { ok: false, message: "Enter the new email you want to use." };
        }

        if (normalizedEmail === currentUser.email.toLowerCase()) {
          return { ok: false, message: "That is already your current email." };
        }

        const supabase = requireSupabase();
        const redirectTo =
          typeof window !== "undefined" ? `${window.location.origin}/profile` : undefined;
        const { error } = await supabase.auth.updateUser(
          { email: normalizedEmail },
          { emailRedirectTo: redirectTo },
        );

        if (error) {
          if (isMissingSubmissionSchemaError(error.message)) {
            return { ok: false, message: latestSubmissionSchemaMessage };
          }

          return { ok: false, message: error.message };
        }

        return {
          ok: true,
          message:
            "Check your inboxes to confirm the new email address. Your sign-in email stays the same until you finish confirmation.",
        };
      },
      async updatePaymentMethods(paymentMethods: PaymentMethods) {
        if (!currentUser) {
          return { ok: false, message: "Sign in to save your payment methods." };
        }

        const normalizedPaymentMethods = normalizePaymentMethods(paymentMethods);
        const validationMessage = validatePaymentMethods(normalizedPaymentMethods);

        if (validationMessage) {
          return { ok: false, message: validationMessage };
        }

        let supabase: ReturnType<typeof requireSupabase>;

        try {
          ({ supabase } = await ensureAuthenticatedSession(
            "Please sign in again before saving your payment methods.",
          ));
        } catch (sessionError) {
          return {
            ok: false,
            message:
              sessionError instanceof Error
                ? sessionError.message
                : "Please sign in again before saving your payment methods.",
          };
        }

        const { error } = await supabase
          .from("profiles")
          .update({
            paypal_handle: normalizedPaymentMethods.paypalHandle,
            venmo_handle: normalizedPaymentMethods.venmoHandle,
            cash_app_handle: normalizedPaymentMethods.cashAppHandle,
          })
          .eq("id", currentUser.id)
          .select("id")
          .single();

        if (error) {
          if (isMissingProfilePaymentSchemaError(error.message)) {
            return { ok: false, message: latestProfilePaymentSchemaMessage };
          }

          return { ok: false, message: error.message };
        }

        accountCache.current = null;
        setState((currentState) => {
          const existingUser = currentState.users.find((user) => user.id === currentUser.id);
          const nextUser = {
            ...(existingUser ?? currentUser),
            paypalHandle: normalizedPaymentMethods.paypalHandle,
            venmoHandle: normalizedPaymentMethods.venmoHandle,
            cashAppHandle: normalizedPaymentMethods.cashAppHandle,
          };

          return {
            ...currentState,
            users: existingUser
              ? currentState.users.map((user) => (user.id === currentUser.id ? nextUser : user))
              : [...currentState.users, nextUser],
          };
        });

        const filledCount = Object.values(normalizedPaymentMethods).filter((value) =>
          Boolean(value),
        ).length;

        if (filledCount > 0) {
          void notifyTipPaymentMethodsAdded().catch((error) => {
            console.error("Failed to notify founders about new payment methods.", error);
          });
        }

        return {
          ok: true,
          message:
            filledCount > 0
              ? `Payment methods saved. ${filledCount} payout option${filledCount === 1 ? "" : "s"} ready on your profile.`
              : "Payment methods cleared from your profile.",
        };
      },
      async listEarnSubmissions(productTypes) {
        if (!currentUser) {
          return [];
        }

        return loadEarnSubmissionsForProductTypes(productTypes);
      },
      async startGooglePlayClosedTestParticipation(submissionId) {
        if (!currentUser) {
          return { ok: false, message: "Sign in to join this Google Play closed test." };
        }

        const supabase = requireSupabase();
        const { data, error } = await supabase.rpc("start_google_play_closed_test_participation", {
          p_submission_id: submissionId,
        });

        if (error) {
          return {
            ok: false,
            message: isMissingSubmissionSchemaError(error.message)
              ? latestSubmissionSchemaMessage
              : error.message,
          };
        }

        await refreshState();
        const result = (data ?? {}) as { message?: string };

        return {
          ok: true,
          message: result.message ?? "You joined this Google Play closed test.",
        };
      },
      async recordGooglePlayClosedTestCheckIn(submissionId) {
        if (!currentUser) {
          return { ok: false, message: "Sign in to check in for this Google Play closed test." };
        }

        const supabase = requireSupabase();
        const { data, error } = await supabase.rpc("record_google_play_closed_test_check_in", {
          p_submission_id: submissionId,
        });

        if (error) {
          return {
            ok: false,
            message: isMissingSubmissionSchemaError(error.message)
              ? latestSubmissionSchemaMessage
              : error.message,
          };
        }

        await refreshState();
        const result = (data ?? {}) as { message?: string };

        return {
          ok: true,
          message: result.message ?? "Checked in for today.",
        };
      },
      async deleteAccount() {
        if (!currentUser) {
          return { ok: false, message: "Sign in to delete your account." };
        }

        const supabase = requireSupabase();
        const invokeDeleteAccount = async (accessToken: string) => {
          return supabase.functions.invoke<{
            ok?: boolean;
            message?: string;
            error?: string;
          }>("delete-account", {
            body: {},
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          });
        };

        let accessToken: string;

        try {
          const { session } = await ensureAuthenticatedSession(
            "We couldn't verify your account deletion request. Refresh the page and try again.",
          );
          accessToken = session.access_token;
        } catch (sessionError) {
          return {
            ok: false,
            message:
              sessionError instanceof Error
                ? sessionError.message
                : "We couldn't verify your account deletion request. Refresh the page and try again.",
          };
        }

        let result = await invokeDeleteAccount(accessToken);

        if (result.error && /invalid jwt/i.test(result.error.message ?? "")) {
          try {
            const { session } = await ensureAuthenticatedSession(
              "We couldn't verify your account deletion request. Refresh the page and try again.",
            );
            result = await invokeDeleteAccount(session.access_token);
          } catch {
            return {
              ok: false,
              message:
                "We couldn't verify your account deletion request. Refresh the page and try again.",
            };
          }
        }

        const { data, error } = result;

        if (error) {
          let message = error.message?.trim() || "We could not delete your account right now.";
          const response =
            typeof error === "object" &&
            error &&
            "context" in error &&
            error.context instanceof Response
              ? error.context
              : null;

          if (response) {
            try {
              const payload = (await response.json()) as { error?: string; message?: string };
              message = payload.error ?? payload.message ?? message;
            } catch {
              // Keep the function error message when the response body is unavailable.
            }
          }

          if (/invalid jwt/i.test(message) || /unauthorized/i.test(message)) {
            message =
              "We couldn't verify your account deletion request. Refresh the page and try again.";
          }

          return {
            ok: false,
            message,
          };
        }

        clearStoredOtpChallenge();

        try {
          await supabase.auth.signOut();
        } catch {
          // Ignore local sign-out errors after the user has already been deleted server-side.
        }

        setState({
          ...emptyState,
          otpChallenge: null,
        });

        return {
          ok: true,
          message: data?.message ?? "Your account and associated data have been deleted.",
        };
      },
      async signOut() {
        if (!hasSupabaseConfig) {
          return;
        }

        clearStoredOtpChallenge();
        const supabase = requireSupabase();
        await supabase.auth.signOut();
        await refreshState(null);
      },
    };
  }, [designSystemFixturesEnabled, isLoading, loadError, pathname, refreshState, state]);

  // Dispatch through the latest committed state without changing action identity
  // when data, loading state, or the current route changes.
  const latestValue = useRef(value);
  useLayoutEffect(() => {
    latestValue.current = value;
  }, [value]);
  const [actions] = useState(
    () =>
      Object.fromEntries(
        Object.entries(value)
          .filter(([, entry]) => typeof entry === "function")
          .map(([key]) => [
            key,
            (...args: never[]) =>
              (latestValue.current[key as keyof AppActions] as (...args: never[]) => unknown)(
                ...args,
              ),
          ]),
      ) as AppActions,
  );
  const stableValue = useMemo(() => ({ ...value, ...actions }), [value, actions]);
  const accountValue = useMemo(
    () => ({
      currentUser: value.currentUser,
      isLoading: value.isLoading,
      isConfigured: value.isConfigured,
    }),
    [value.currentUser, value.isLoading, value.isConfigured],
  );

  return (
    <AppActionsContext.Provider value={actions}>
      <AccountStateContext.Provider value={accountValue}>
        <AppStateContext.Provider value={stableValue}>{children}</AppStateContext.Provider>
      </AccountStateContext.Provider>
    </AppActionsContext.Provider>
  );
}

export function useAppActions() {
  const actions = useContext(AppActionsContext);
  if (!actions) throw new Error("useAppActions must be used within AppStateProvider");
  return actions;
}

export function useAccountState() {
  const account = useContext(AccountStateContext);
  if (!account) throw new Error("useAccountState must be used within AppStateProvider");
  return account;
}

export function useAppState() {
  const context = useContext(AppStateContext);

  if (!context) {
    throw new Error("useAppState must be used within AppStateProvider");
  }

  return context;
}
