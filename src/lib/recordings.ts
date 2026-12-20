import { ProductType, ResponseRecording } from "../types";
import { requireSupabase, supabasePublishableKey, supabaseUrl } from "./supabase";
import { mapConcurrent } from "./concurrent";
import { accountDraftKey } from "./accountDrafts";
import { wait } from "./timing";
import type { NewFeedbackSource } from "./feedbackSource";

export const RECORDING_BUCKET_ID = "test-response-recordings";
export const R2_RECORDING_BUCKET_ID = `r2:${RECORDING_BUCKET_ID}`;
export const RECORDING_MAX_FILE_SIZE_BYTES = 1024 * 1024 * 1024;
export const RECORDING_MULTIPART_UPLOAD_THRESHOLD_BYTES = 100 * 1024 * 1024;
const RECORDING_MULTIPART_DEFAULT_PART_SIZE_BYTES = 10 * 1024 * 1024;
const RECORDING_UPLOAD_RETRY_DELAYS_MS = [750, 1500, 3000];
export const RECORDING_CONFIRMATION_TIMEOUT_MS = 30_000;
export const RECORDING_ACCEPTED_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;
export const RECORDING_ACCEPTED_EXTENSIONS = [".mp4", ".mov", ".webm"] as const;
export const RECORDING_ACCEPT_ATTRIBUTE = ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm";

export type RecordingTestPhase =
  "preflight" | "recording_live" | "uploading_recording" | "return_and_submit";

export interface RecordingTestSessionState {
  feedbackSource?: NewFeedbackSource;
  submissionId: string;
  sessionId: string;
  phase: RecordingTestPhase;
  chosenProductType: ProductType | null;
  confirmedRecording: boolean;
  recording: ResponseRecording | null;
}

interface RecordingAccessResponse {
  ok?: boolean;
  url?: string;
  fileName?: string;
  expiresInSeconds?: number;
  error?: string;
  message?: string;
}

export interface RecordingUploadProgress {
  bytesUploaded: number;
  bytesTotal: number;
  percentage: number;
  state: "uploading" | "retrying" | "finalizing";
}

export interface RecordingUploadOptions {
  path?: string;
  publicTesterKey?: string;
  onProgress?: (progress: RecordingUploadProgress) => void;
}

type RecordingUploadIdentityOptions = Pick<RecordingUploadOptions, "publicTesterKey">;

interface RecordingUploadR2Response {
  ok?: boolean;
  bucket?: string;
  path?: string;
  uploadUrl?: string;
  uploadId?: string;
  partSizeBytes?: number;
  supportsBatchSigning?: boolean;
  signedParts?: Array<{ partNumber: number; uploadUrl: string }>;
  expiresInSeconds?: number;
  error?: string;
  message?: string;
}

interface MultipartUploadCacheEntry {
  uploadId: string;
  supportsBatchSigning?: boolean;
  partSizeBytes: number;
  completedParts: Array<{ partNumber: number; etag: string }>;
}

interface SignedUploadResponse {
  headers: {
    get: (name: string) => string | null;
  };
}

const multipartUploadCache = new Map<string, MultipartUploadCacheEntry>();
// Keep successful PUTs available for confirmation retries without sending the
// video again. Entries are removed as soon as confirmation succeeds.
const pendingSingleConfirmations = new Set<string>();
const recordingAccessCache = new Map<
  string,
  { url: string; fileName: string; expiresInSeconds: number; expiresAt: number }
>();

export function invalidateResponseRecordingUrl(responseId: string) {
  for (const key of recordingAccessCache.keys()) {
    if (key.startsWith(`${responseId}:`)) recordingAccessCache.delete(key);
  }
}

function buildRecordingSessionStorageKey(submissionId: string) {
  return accountDraftKey(`test4test:recording-session:${submissionId}`);
}

export function createRecordingSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `recording-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadRecordingTestSession(submissionId: string) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const stored = window.sessionStorage.getItem(buildRecordingSessionStorageKey(submissionId));

    if (!stored) {
      return null;
    }

    const parsed = JSON.parse(stored) as Partial<RecordingTestSessionState>;

    if (
      typeof parsed.submissionId !== "string" ||
      typeof parsed.sessionId !== "string" ||
      (parsed.phase !== "preflight" &&
        parsed.phase !== "recording_live" &&
        parsed.phase !== "uploading_recording" &&
        parsed.phase !== "return_and_submit")
    ) {
      return null;
    }

    return {
      submissionId: parsed.submissionId,
      sessionId: parsed.sessionId,
      phase: parsed.phase,
      chosenProductType:
        parsed.chosenProductType === "website" ||
        parsed.chosenProductType === "ios" ||
        parsed.chosenProductType === "android"
          ? parsed.chosenProductType
          : null,
      confirmedRecording: parsed.confirmedRecording === true,
      recording: parsed.recording ?? null,
      feedbackSource:
        parsed.feedbackSource === "earn" || parsed.feedbackSource === "shared_link"
          ? parsed.feedbackSource
          : undefined,
    } satisfies RecordingTestSessionState;
  } catch {
    return null;
  }
}

export function saveRecordingTestSession(state: RecordingTestSessionState) {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.setItem(
    buildRecordingSessionStorageKey(state.submissionId),
    JSON.stringify(state),
  );
}

export function clearRecordingTestSession(submissionId: string) {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.removeItem(buildRecordingSessionStorageKey(submissionId));
}

function fileHasAcceptedExtension(fileName: string) {
  const normalized = fileName.trim().toLowerCase();
  return RECORDING_ACCEPTED_EXTENSIONS.some((extension) => normalized.endsWith(extension));
}

export function normalizeRecordingMimeType(fileName: string, mimeType: string | null | undefined) {
  const baseMimeType = (mimeType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const normalizedFileName = fileName.trim().toLowerCase();

  if (
    RECORDING_ACCEPTED_MIME_TYPES.includes(
      baseMimeType as (typeof RECORDING_ACCEPTED_MIME_TYPES)[number],
    )
  ) {
    return baseMimeType;
  }

  if (normalizedFileName.endsWith(".webm")) {
    return "video/webm";
  }

  if (normalizedFileName.endsWith(".mov")) {
    return "video/quicktime";
  }

  if (normalizedFileName.endsWith(".mp4")) {
    return "video/mp4";
  }

  return baseMimeType;
}

export function validateRecordingFile(file: File) {
  const normalizedMimeType = normalizeRecordingMimeType(file.name, file.type);
  const hasAcceptedMimeType = RECORDING_ACCEPTED_MIME_TYPES.includes(
    normalizedMimeType as (typeof RECORDING_ACCEPTED_MIME_TYPES)[number],
  );

  if (!hasAcceptedMimeType && !fileHasAcceptedExtension(file.name)) {
    return {
      ok: false,
      message: "Upload an MP4, MOV, or WEBM recording.",
    };
  }

  if (file.size > RECORDING_MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      message: "Recording must be 1 GB or smaller.",
    };
  }

  return { ok: true, message: "Recording looks ready to upload." };
}

function sanitizeFileName(fileName: string) {
  const normalized = fileName.trim().replace(/[^a-zA-Z0-9._-]+/g, "-");
  return normalized || "screen-recording.mp4";
}

export function buildRecordingDraftPath(userId: string, sessionId: string, fileName: string) {
  return `draft/${userId}/${sessionId}/${Date.now()}-${sanitizeFileName(fileName)}`;
}

function buildUploadProgress(
  bytesUploaded: number,
  bytesTotal: number,
  state: RecordingUploadProgress["state"],
) {
  return {
    bytesUploaded,
    bytesTotal,
    percentage: bytesTotal > 0 ? Math.min(100, Math.max(0, (bytesUploaded / bytesTotal) * 100)) : 0,
    state,
  } satisfies RecordingUploadProgress;
}

async function getCurrentAccessToken() {
  const supabase = requireSupabase();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Sign in again before uploading this recording.");
  }

  return session.access_token;
}

async function callRecordingUploadR2(
  payload: Record<string, unknown>,
  options: RecordingUploadIdentityOptions = {},
) {
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("Recording uploads are not available in the current environment.");
  }

  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      const error = new Error(
        "Saving the recording took too long. Retry the upload or download a backup before leaving this page.",
      );
      controller.abort(error);
      reject(error);
    }, RECORDING_CONFIRMATION_TIMEOUT_MS);
  });
  const request = async () => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      apikey: supabasePublishableKey,
    };
    const publicTesterKey = options.publicTesterKey?.trim();
    const body = publicTesterKey ? { ...payload, publicTesterKey } : payload;

    if (!publicTesterKey) {
      const accessToken = await getCurrentAccessToken();
      headers.Authorization = `Bearer ${accessToken}`;
    }
    controller.signal.throwIfAborted();

    const response = await fetch(`${supabaseUrl}/functions/v1/recording-upload-r2`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const result = (await response.json().catch(() => null)) as RecordingUploadR2Response | null;

    if (!response.ok || !result?.ok) {
      throw new Error(result?.error ?? result?.message ?? "The recording could not be uploaded.");
    }

    return result;
  };
  try {
    return await Promise.race([request(), deadline]);
  } finally {
    clearTimeout(timeout!);
  }
}

function sendFileToSignedUrl(
  uploadUrl: string,
  body: Blob,
  options: {
    contentType?: string;
    retryLabel?: string;
    onUploadProgress?: (bytesUploaded: number) => void;
  } = {},
) {
  return new Promise<SignedUploadResponse>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let confirmationTimeout: ReturnType<typeof setTimeout> | undefined;

    request.open("PUT", uploadUrl);

    if (options.contentType) {
      request.setRequestHeader("Content-Type", options.contentType);
    }

    request.upload.onprogress = (event) => {
      options.onUploadProgress?.(Math.min(body.size, Math.max(0, event.loaded)));
      if (event.loaded >= body.size && confirmationTimeout === undefined) {
        // 100% means the browser sent the bytes, not that R2 acknowledged them.
        confirmationTimeout = setTimeout(() => {
          const error = new Error(
            "The recording was sent, but storage did not confirm it. Retry or download a backup before leaving this page.",
          );
          error.name = "TimeoutError";
          reject(error);
          request.abort();
        }, RECORDING_CONFIRMATION_TIMEOUT_MS);
      }
    };

    request.onload = () => {
      clearTimeout(confirmationTimeout);
      if (request.status >= 200 && request.status < 300) {
        options.onUploadProgress?.(body.size);
        resolve({
          headers: {
            get: (name: string) => request.getResponseHeader(name),
          },
        });
        return;
      }

      reject(
        new Error(
          request.responseText ||
            `${options.retryLabel ?? "Recording upload"} failed (${request.status}).`,
        ),
      );
    };

    request.onerror = () => {
      clearTimeout(confirmationTimeout);
      reject(
        new Error(
          `${options.retryLabel ?? "Recording upload"} failed. Check your connection and try again.`,
        ),
      );
    };

    request.onabort = () => {
      clearTimeout(confirmationTimeout);
      reject(new Error(`${options.retryLabel ?? "Recording upload"} was cancelled.`));
    };

    request.send(body);
  });
}

async function uploadFileToSignedUrl(
  uploadUrl: string,
  body: Blob,
  options: {
    contentType?: string;
    retryLabel?: string;
    onUploadProgress?: (bytesUploaded: number) => void;
  } = {},
) {
  let lastError: Error | null = null;
  let maxReportedBytes = 0;

  for (let attempt = 0; attempt <= RECORDING_UPLOAD_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await sendFileToSignedUrl(uploadUrl, body, {
        contentType: options.contentType,
        retryLabel: options.retryLabel,
        onUploadProgress: (bytesUploaded) => {
          maxReportedBytes = Math.max(maxReportedBytes, Math.min(body.size, bytesUploaded));
          options.onUploadProgress?.(maxReportedBytes);
        },
      });
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("The recording upload failed.");

      if (lastError.name === "TimeoutError" || attempt >= RECORDING_UPLOAD_RETRY_DELAYS_MS.length) {
        break;
      }

      await new Promise((resolve) =>
        window.setTimeout(resolve, RECORDING_UPLOAD_RETRY_DELAYS_MS[attempt]),
      );
    }
  }

  throw lastError ?? new Error("The recording upload failed.");
}

async function uploadRecordingObjectSingle(
  path: string,
  file: File,
  contentType: string,
  onProgress?: RecordingUploadOptions["onProgress"],
  options: RecordingUploadIdentityOptions = {},
) {
  const confirmationKey = getMultipartCacheKey(path, file, contentType);
  onProgress?.(buildUploadProgress(0, file.size, "uploading"));
  if (!pendingSingleConfirmations.has(confirmationKey)) {
    const createResult = await callRecordingUploadR2(
      {
        action: "create_single",
        path,
        fileName: file.name,
        mimeType: contentType,
        fileSizeBytes: file.size,
      },
      options,
    );

    if (!createResult.uploadUrl) {
      throw new Error("The recording upload URL could not be created.");
    }

    let maxBytesUploaded = 0;

    await uploadFileToSignedUrl(createResult.uploadUrl, file, {
      contentType,
      retryLabel: "Recording upload",
      onUploadProgress: (bytesUploaded) => {
        maxBytesUploaded = Math.max(maxBytesUploaded, Math.min(file.size, bytesUploaded));
        onProgress?.(
          buildUploadProgress(
            maxBytesUploaded,
            file.size,
            maxBytesUploaded === file.size ? "finalizing" : "uploading",
          ),
        );
      },
    });
    pendingSingleConfirmations.add(confirmationKey);
  }
  onProgress?.(buildUploadProgress(file.size, file.size, "finalizing"));

  await callRecordingUploadR2(
    {
      action: "complete_single",
      path,
      fileName: file.name,
      mimeType: contentType,
      fileSizeBytes: file.size,
    },
    options,
  );
  pendingSingleConfirmations.delete(confirmationKey);
}

function getMultipartCacheKey(path: string, file: File, contentType: string) {
  return `${path}:${file.size}:${contentType}`;
}

async function uploadRecordingObjectMultipart(
  path: string,
  file: File,
  contentType: string,
  onProgress?: RecordingUploadOptions["onProgress"],
  options: RecordingUploadIdentityOptions = {},
) {
  const cacheKey = getMultipartCacheKey(path, file, contentType);
  let cacheEntry = multipartUploadCache.get(cacheKey);

  if (!cacheEntry) {
    const initiateResult = await callRecordingUploadR2(
      {
        action: "initiate_multipart",
        path,
        fileName: file.name,
        mimeType: contentType,
        fileSizeBytes: file.size,
      },
      options,
    );

    if (!initiateResult.uploadId) {
      throw new Error("The multipart recording upload could not start.");
    }

    cacheEntry = {
      uploadId: initiateResult.uploadId,
      supportsBatchSigning: initiateResult.supportsBatchSigning,
      partSizeBytes: initiateResult.partSizeBytes ?? RECORDING_MULTIPART_DEFAULT_PART_SIZE_BYTES,
      completedParts: [],
    };
    multipartUploadCache.set(cacheKey, cacheEntry);
  }

  const completedPartNumbers = new Set(cacheEntry.completedParts.map((part) => part.partNumber));
  const totalParts = Math.ceil(file.size / cacheEntry.partSizeBytes);
  let uploadedBytes = cacheEntry.completedParts.reduce((total, part) => {
    const partStart = (part.partNumber - 1) * cacheEntry!.partSizeBytes;
    const partEnd = Math.min(file.size, partStart + cacheEntry!.partSizeBytes);
    return total + Math.max(0, partEnd - partStart);
  }, 0);

  onProgress?.(
    buildUploadProgress(uploadedBytes, file.size, uploadedBytes > 0 ? "retrying" : "uploading"),
  );

  const pendingParts = Array.from({ length: totalParts }, (_, index) => index + 1).filter(
    (partNumber) => !completedPartNumbers.has(partNumber),
  );
  const partProgress = new Map<number, number>();
  const signingBatches = new Map<number, Promise<RecordingUploadR2Response>>();
  const reportProgress = (state: RecordingUploadProgress["state"]) => {
    const bytes = uploadedBytes + [...partProgress.values()].reduce((sum, value) => sum + value, 0);
    onProgress?.(
      buildUploadProgress(
        bytes,
        file.size,
        state === "uploading" && bytes >= file.size ? "finalizing" : state,
      ),
    );
  };
  await mapConcurrent(pendingParts, 3, async (partNumber, index) => {
    const partStart = (partNumber - 1) * cacheEntry.partSizeBytes;
    const partEnd = Math.min(file.size, partStart + cacheEntry.partSizeBytes);
    const partBlob = file.slice(partStart, partEnd);
    let partResponse: SignedUploadResponse | null = null;
    let maxPartBytesUploaded = 0;

    for (let attempt = 0; attempt <= RECORDING_UPLOAD_RETRY_DELAYS_MS.length; attempt += 1) {
      const signingRequest = {
        path,
        fileName: file.name,
        mimeType: contentType,
        fileSizeBytes: file.size,
        uploadId: cacheEntry.uploadId,
        partNumber,
      };
      let uploadUrl: string | undefined;
      if (attempt === 0 && cacheEntry.supportsBatchSigning) {
        const batch = Math.floor(index / 3);
        let request = signingBatches.get(batch);
        if (!request) {
          request = callRecordingUploadR2(
            {
              ...signingRequest,
              action: "sign_parts",
              partNumbers: pendingParts.slice(batch * 3, batch * 3 + 3),
            },
            options,
          );
          signingBatches.set(batch, request);
        }
        uploadUrl = (await request).signedParts?.find(
          (part) => part.partNumber === partNumber,
        )?.uploadUrl;
      } else {
        uploadUrl = (
          await callRecordingUploadR2({ ...signingRequest, action: "sign_part" }, options)
        ).uploadUrl;
      }

      if (!uploadUrl) {
        throw new Error("The recording upload part URL could not be created.");
      }

      try {
        if (attempt > 0) {
          reportProgress("retrying");
        }

        partResponse = await uploadFileToSignedUrl(uploadUrl, partBlob, {
          retryLabel: `Recording upload part ${partNumber}`,
          onUploadProgress: (partBytesUploaded) => {
            maxPartBytesUploaded = Math.max(
              maxPartBytesUploaded,
              Math.min(partBlob.size, partBytesUploaded),
            );
            partProgress.set(partNumber, maxPartBytesUploaded);
            reportProgress("uploading");
          },
        });
        break;
      } catch (error) {
        if (
          (error instanceof Error && error.name === "TimeoutError") ||
          attempt >= RECORDING_UPLOAD_RETRY_DELAYS_MS.length
        ) {
          throw error;
        }
      }
    }

    const etag = partResponse?.headers.get("etag")?.trim();

    if (!etag) {
      throw new Error(
        "Cloudflare R2 did not return a part ETag. Check the R2 bucket CORS exposed headers.",
      );
    }

    cacheEntry!.completedParts = [...cacheEntry!.completedParts, { partNumber, etag }];
    completedPartNumbers.add(partNumber);
    uploadedBytes += partBlob.size;
    partProgress.delete(partNumber);
    reportProgress("uploading");
  });

  onProgress?.(buildUploadProgress(file.size, file.size, "finalizing"));
  await callRecordingUploadR2(
    {
      action: "complete_multipart",
      path,
      fileName: file.name,
      mimeType: contentType,
      fileSizeBytes: file.size,
      uploadId: cacheEntry.uploadId,
      parts: [...cacheEntry.completedParts].sort(
        (first, second) => first.partNumber - second.partNumber,
      ),
    },
    options,
  );
  multipartUploadCache.delete(cacheKey);
  onProgress?.(buildUploadProgress(file.size, file.size, "finalizing"));
}

async function uploadRecordingObject(
  userId: string,
  sessionId: string,
  file: File,
  previousRecording?: ResponseRecording | null,
  options: RecordingUploadOptions = {},
) {
  const path = options.path ?? buildRecordingDraftPath(userId, sessionId, file.name);
  const contentType = normalizeRecordingMimeType(file.name, file.type) || "video/mp4";
  const shouldUseMultipartUpload = file.size > RECORDING_MULTIPART_UPLOAD_THRESHOLD_BYTES;

  if (shouldUseMultipartUpload) {
    await uploadRecordingObjectMultipart(path, file, contentType, options.onProgress, options);
  } else {
    await uploadRecordingObjectSingle(path, file, contentType, options.onProgress, options);
  }

  if (previousRecording?.path) {
    await deleteRecordingDraft(previousRecording, options).catch(() => undefined);
  }

  const uploadedAt = new Date().toISOString();

  return {
    bucket: R2_RECORDING_BUCKET_ID,
    path,
    fileName: file.name,
    mimeType: contentType,
    fileSizeBytes: file.size,
    uploadedAt,
    expiresAt: null,
    deletedAt: null,
  } satisfies ResponseRecording;
}

export async function uploadRecordingDraft(
  userId: string,
  sessionId: string,
  file: File,
  previousRecording?: ResponseRecording | null,
  options?: RecordingUploadOptions,
) {
  return uploadRecordingObject(userId, sessionId, file, previousRecording, options);
}

export function getPreferredMediaRecorderMimeType() {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }

  const preferredTypes = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

  return preferredTypes.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) ?? "";
}

export function createGeneratedRecordingFileName(sessionId: string, mimeType: string) {
  const extension = normalizeRecordingMimeType("", mimeType).includes("webm") ? "webm" : "mp4";
  return `screen-recording-${sessionId}.${extension}`;
}

export async function uploadGeneratedRecordingDraft(
  userId: string,
  sessionId: string,
  blob: Blob,
  mimeType: string,
  previousRecording?: ResponseRecording | null,
  options?: RecordingUploadOptions,
) {
  const normalizedMimeType =
    normalizeRecordingMimeType("", mimeType || "video/webm") || "video/webm";
  const fileName = createGeneratedRecordingFileName(sessionId, normalizedMimeType);
  const recordingFile = new File([blob], fileName, {
    type: normalizedMimeType,
    lastModified: Date.now(),
  });

  return uploadRecordingObject(userId, sessionId, recordingFile, previousRecording, options);
}

export async function deleteRecordingDraft(
  recording?: ResponseRecording | null,
  options: RecordingUploadIdentityOptions = {},
) {
  if (!recording?.path) {
    return;
  }

  if (recording.bucket === R2_RECORDING_BUCKET_ID) {
    await callRecordingUploadR2(
      {
        action: "delete",
        path: recording.path,
        fileName: recording.fileName,
        mimeType: recording.mimeType,
        fileSizeBytes: recording.fileSizeBytes,
      },
      options,
    );
    return;
  }

  if (recording.bucket !== RECORDING_BUCKET_ID) {
    return;
  }

  const supabase = requireSupabase();
  const { error } = await supabase.storage.from(RECORDING_BUCKET_ID).remove([recording.path]);
  if (error) {
    throw new Error(error.message);
  }
}

export function downloadRecordingBackup(blob: Blob, fileName: string) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = sanitizeFileName(fileName);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
}

export async function requestResponseRecordingUrl(
  responseId: string,
  download = false,
  versionId?: string,
  signal?: AbortSignal,
) {
  if (import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1") {
    const fixtureValue = {
      url: "/videos/home-share-test.mp4",
      fileName: "fixture-recording.mp4",
      expiresInSeconds: 300,
      expiresAt: Date.now() + 300_000,
    };
    return fixtureValue;
  }

  if (!responseId || !supabaseUrl || !supabasePublishableKey) {
    throw new Error("Recording playback is not available in the current environment.");
  }

  const supabase = requireSupabase();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Sign in again to view this recording.");
  }
  const cacheKey = `${responseId}:${session.user?.id ?? ""}:${versionId ?? "latest"}:${download ? "download" : "play"}`;
  // Never reuse a private URL across accounts. Current-version requests always revalidate.
  const cached = versionId && !download ? recordingAccessCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now() + 30 * 1000) return cached;

  const sign = () =>
    fetch(`${supabaseUrl}/functions/v1/get-response-recording-access`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        apikey: supabasePublishableKey,
      },
      body: JSON.stringify({
        responseId,
        versionId,
        download,
      }),
    });
  // Retry only this read-only signing operation. Never replay the credit transaction.
  const first = await sign().catch((error) => {
    if (download || signal?.aborted || !(error instanceof TypeError)) throw error;
    return null;
  });
  let response = first;
  if (!first || (!download && [502, 504].includes(first.status))) {
    await wait(600);
    signal?.throwIfAborted();
    response = await sign();
  }
  if (!response) throw new Error("Recording access could not be verified.");
  const payload = (await response.json().catch(() => null)) as RecordingAccessResponse | null;

  if (!response.ok || !payload?.url) {
    throw new Error(payload?.error ?? payload?.message ?? "Recording is not available right now.");
  }

  const expiresInSeconds = payload.expiresInSeconds ?? 300;
  const value = {
    url: payload.url,
    fileName: payload.fileName ?? "screen-recording.mp4",
    expiresInSeconds,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  };
  if (versionId && !download && !signal?.aborted) recordingAccessCache.set(cacheKey, value);
  return value;
}

/** Let the browser stream the signed attachment to disk without buffering a second copy. */
export async function downloadResponseRecording(
  responseId: string,
  versionId: string | undefined,
  signal: AbortSignal,
) {
  const { url, fileName } = await requestResponseRecordingUrl(responseId, true, versionId, signal);
  signal.throwIfAborted();
  const target = new URL(url, window.location.href);
  if (target.protocol !== "https:" && target.origin !== window.location.origin) {
    throw new Error("The recording download link is invalid.");
  }
  const link = document.createElement("a");
  link.href = target.href;
  link.download = sanitizeFileName(fileName);
  link.rel = "noopener noreferrer";
  link.referrerPolicy = "no-referrer";
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
}

/** Requests only the server-trimmed preview; never caches it as full recording access. */
export async function requestResponseRecordingPreview(
  responseId: string,
  versionId?: string,
  signal?: AbortSignal,
) {
  const {
    data: { session },
    error,
  } = await requireSupabase().auth.getSession();
  if (error || !session?.access_token) throw new Error("Sign in again to view this recording.");
  const response = await fetch(`${supabaseUrl}/functions/v1/get-response-recording-access`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabasePublishableKey,
    },
    body: JSON.stringify({ responseId, versionId, preview: true }),
  });
  const payload = await response.json().catch(() => null);
  if (
    !response.ok ||
    !payload?.ok ||
    !["pending", "ready"].includes(payload.status) ||
    (payload.status === "ready" &&
      (!payload.url || !(payload.previewSeconds > 0 && payload.previewSeconds <= 15)))
  ) {
    throw new Error(payload?.error ?? "Recording preview could not be loaded. Try again.");
  }
  return payload as { status: "pending" | "ready"; url?: string; previewSeconds: number };
}
