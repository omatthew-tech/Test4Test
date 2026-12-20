import { OtpIntent, Question, SubmissionDraft } from "../types";
import { normalizeInstructionSteps, serializeInstructionSteps } from "./instructions";
import { accountDraftKey } from "./accountDrafts";

const PENDING_SUBMISSION_PREFIX = "test4test-pending-submission:";
const OTP_CHALLENGE_KEY = "test4test-otp-challenge";
const SUBMIT_FLOW_RESUME_KEY = "test4test-submit-flow-resume:v1";
const PENDING_SUBMISSION_RETENTION_MS = 1000 * 60 * 60 * 24 * 7;
const SUBMIT_FLOW_RESUME_RETENTION_MS = 1000 * 60 * 60 * 24 * 7;

export type SubmitFlowResumePhase = "wizard" | "email" | "verify-code";
type StoredAiQuestionStatus = "idle" | "ready" | "error";

export interface PendingSubmissionPayload {
  version?: 1 | 2;
  id: string;
  draft: SubmissionDraft;
  questions: Question[];
  createdAt: string;
}

export interface StoredOtpChallenge {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  resendCount: number;
  submissionId?: string;
  intent?: OtpIntent;
}

export interface SubmitFlowResumePayload {
  version?: 1 | 2 | 3;
  requestId?: string;
  analyzedUrl?: string;
  hasGeneratedSteps?: boolean;
  ownerId?: string | null;
  phase: SubmitFlowResumePhase;
  currentStep: number;
  draft: SubmissionDraft;
  generalQuestions: Question[];
  customQuestions: Question[];
  aiQuestions: Question[];
  hasGeneratedGeneralQuestions: boolean;
  aiQuestionStatus: StoredAiQuestionStatus;
  aiQuestionError: string;
  aiQuestionNotice: string;
  aiQuestionSourceKey: string | null;
  submissionId: string | null;
  email: string;
  updatedAt: string;
}

interface VersionedSubmitFlowResumePayload extends SubmitFlowResumePayload {
  version: 1 | 2 | 3;
}

function isBrowser() {
  return typeof window !== "undefined";
}

function readStoredValue(key: string) {
  key = accountDraftKey(key);
  if (!isBrowser()) {
    return null;
  }

  try {
    const sessionValue = window.sessionStorage.getItem(key);

    if (sessionValue) {
      return sessionValue;
    }
  } catch {
    // Ignore storage read failures and fall back to the next storage.
  }

  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredValue(key: string, value: string) {
  key = accountDraftKey(key);
  if (!isBrowser()) {
    return;
  }

  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage write failures so the flow still works in-memory.
  }

  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage write failures so the flow still works in-memory.
  }
}

function removeStoredValue(key: string) {
  key = accountDraftKey(key);
  if (!isBrowser()) {
    return;
  }

  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage removal failures.
  }

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal failures.
  }
}

function hasExpired(timestamp: string, retentionMs: number) {
  const time = Date.parse(timestamp);

  if (Number.isNaN(time)) {
    return true;
  }

  return Date.now() - time > retentionMs;
}

function normalizeSubmissionDraft(draft: SubmissionDraft): SubmissionDraft {
  const instructionSteps = normalizeInstructionSteps(draft.instructionSteps, draft.instructions);

  return {
    ...draft,
    instructions: serializeInstructionSteps(instructionSteps),
    instructionSteps,
    googlePlayClosedTestInstructions:
      typeof draft.googlePlayClosedTestInstructions === "string"
        ? draft.googlePlayClosedTestInstructions
        : "",
    needsGooglePlayClosedTesters: draft.needsGooglePlayClosedTesters === true,
  };
}

export function createPendingSubmissionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pending-${crypto.randomUUID()}`;
  }

  return `pending-${Math.random().toString(36).slice(2, 10)}`;
}

export function savePendingSubmission(payload: PendingSubmissionPayload) {
  if (!isBrowser()) {
    return;
  }

  writeStoredValue(`${PENDING_SUBMISSION_PREFIX}${payload.id}`, JSON.stringify(payload));
}

export function getPendingSubmission(id: string) {
  const storageKey = `${PENDING_SUBMISSION_PREFIX}${id}`;
  const stored = readStoredValue(storageKey);

  if (!stored) {
    return null;
  }

  try {
    const payload = JSON.parse(stored) as PendingSubmissionPayload;

    if (hasExpired(payload.createdAt, PENDING_SUBMISSION_RETENTION_MS)) {
      removeStoredValue(storageKey);
      return null;
    }

    return {
      ...payload,
      draft: normalizeSubmissionDraft(payload.draft),
    };
  } catch {
    removeStoredValue(storageKey);
    return null;
  }
}

export function clearPendingSubmission(id: string) {
  removeStoredValue(`${PENDING_SUBMISSION_PREFIX}${id}`);
}

export function storeOtpChallenge(challenge: StoredOtpChallenge) {
  writeStoredValue(OTP_CHALLENGE_KEY, JSON.stringify(challenge));
}

export function getStoredOtpChallenge() {
  const stored = readStoredValue(OTP_CHALLENGE_KEY);

  if (!stored) {
    return null;
  }

  try {
    const challenge = JSON.parse(stored) as StoredOtpChallenge;
    const expiresAt = Date.parse(challenge.expiresAt);

    if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
      removeStoredValue(OTP_CHALLENGE_KEY);
      return null;
    }

    return {
      ...challenge,
      intent: challenge.intent ?? (challenge.submissionId ? "founder_signup" : "sign_in"),
    };
  } catch {
    removeStoredValue(OTP_CHALLENGE_KEY);
    return null;
  }
}

export function clearStoredOtpChallenge() {
  removeStoredValue(OTP_CHALLENGE_KEY);
}

export function saveSubmitFlowResume(payload: SubmitFlowResumePayload) {
  writeStoredValue(
    SUBMIT_FLOW_RESUME_KEY,
    JSON.stringify({
      ...payload,
      version: payload.requestId ? 3 : 2,
    } satisfies VersionedSubmitFlowResumePayload),
  );
}

export function getSubmitFlowResume() {
  const stored = readStoredValue(SUBMIT_FLOW_RESUME_KEY);

  if (!stored) {
    return null;
  }

  try {
    const payload = JSON.parse(stored) as VersionedSubmitFlowResumePayload;

    if (
      ![1, 2, 3].includes(payload.version) ||
      (payload.version === 3 &&
        (![0, 1, 2].includes(payload.currentStep) ||
          typeof payload.requestId !== "string" ||
          typeof payload.draft?.productName !== "string" ||
          typeof payload.draft.description !== "string" ||
          typeof payload.draft.accessLinks?.website !== "string" ||
          !Array.isArray(payload.draft.instructionSteps) ||
          payload.draft.instructionSteps.length < 1 ||
          payload.draft.instructionSteps.length > 5 ||
          payload.draft.instructionSteps.some((step) => typeof step !== "string"))) ||
      hasExpired(payload.updatedAt, SUBMIT_FLOW_RESUME_RETENTION_MS)
    ) {
      removeStoredValue(SUBMIT_FLOW_RESUME_KEY);
      return null;
    }

    return {
      ...payload,
      draft: payload.version === 3 ? payload.draft : normalizeSubmissionDraft(payload.draft),
    };
  } catch {
    removeStoredValue(SUBMIT_FLOW_RESUME_KEY);
    return null;
  }
}

export function clearSubmitFlowResume() {
  removeStoredValue(SUBMIT_FLOW_RESUME_KEY);
}
