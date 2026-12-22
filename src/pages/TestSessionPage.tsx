import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createMicrophoneMeter } from "../lib/microphoneMeter";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flag,
  Trash2,
  Minus,
  MoveHorizontal,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  Dialog,
  IconButton,
  Link,
  Radio,
  RecordingStatus,
  Select,
  Stack,
  Surface,
  Textarea,
  TextField,
  tokens,
} from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { useAppState } from "../context/AppStateContext";
import { placeholderTestPath } from "../lib/routeTitle";
import { consumeEarnPlacementSnapshot } from "../lib/earnPlacementCelebration";
import { getOrderedAccessLinks } from "../lib/format";
import {
  buildRecordingDraftPath,
  clearRecordingTestSession,
  createGeneratedRecordingFileName,
  createRecordingSessionId,
  deleteRecordingDraft,
  downloadRecordingBackup,
  getPreferredMediaRecorderMimeType,
  loadRecordingTestSession,
  normalizeRecordingMimeType,
  RECORDING_ACCEPT_ATTRIBUTE,
  saveRecordingTestSession,
  type RecordingTestPhase,
  type RecordingUploadProgress,
  uploadGeneratedRecordingDraft,
  uploadRecordingDraft,
  validateRecordingFile,
} from "../lib/recordings";
import styles from "./TestSessionPage.module.css";
import { useRecordingOverlay } from "./useRecordingOverlay";
import recordingPipStyles from "./RecordingPip.module.css?inline";
import { getActiveQuestionSet, getActiveSubmissionVersion } from "../lib/selectors";
import { trackEventOncePerSession } from "../lib/analytics";
import { getPublicTesterKey } from "../lib/publicTesterKey";
import { testFeedbackSource } from "../lib/feedbackSource";
import { reportTest } from "../lib/testReports";
import { ProductType, ResponseRecording, TestReportReason } from "../types";

type NativeStopReason = "user-finished" | "share-ended" | "unmounted";
type DesignSystemRecordingUploadControl = {
  fail: () => void;
  setProgress: (percentage: number, state?: RecordingUploadProgress["state"]) => void;
  succeed: () => void;
};
type WindowWithDesignSystemRecordingUploadControl = Window & {
  __testRecordingUploadControl?: DesignSystemRecordingUploadControl;
};

const reportReasons: Array<{ value: TestReportReason; label: string }> = [
  { value: "app_unavailable", label: "App unavailable" },
  { value: "requires_payment", label: "Requires payment" },
  { value: "suspicious_malware", label: "Looks suspicious/malware" },
  { value: "other", label: "Other" },
];

const REPORT_MESSAGE_LIMIT = 1000;
const MICROPHONE_TEST_THRESHOLD = 0.5;

interface MicrophoneOption {
  deviceId: string;
  label: string;
}

interface PermissionsPolicyDocument extends Document {
  permissionsPolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
  featurePolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
}

interface DocumentPictureInPictureController {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

interface WindowWithDocumentPictureInPicture extends Window {
  documentPictureInPicture?: DocumentPictureInPictureController;
}

function formatElapsedDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

function formatUploadBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${bytes} B`;
}

function formatUploadProgress(progress: RecordingUploadProgress | null) {
  if (!progress) {
    return "Preparing upload...";
  }

  if (progress.state === "finalizing") {
    return "All recording data sent. Waiting for storage confirmation before you can submit.";
  }

  return `${Math.round(progress.percentage)}% (${formatUploadBytes(progress.bytesUploaded)} of ${formatUploadBytes(progress.bytesTotal)})`;
}

function getUploadStatus(progress: RecordingUploadProgress | null) {
  if (progress?.state === "retrying") return "Retrying upload";
  if (progress?.state === "finalizing") return "Confirming recording is saved";
  return "Uploading recording";
}

function getMediaPermissionMessage(error: unknown) {
  if (!(error instanceof DOMException)) {
    return "The browser could not start screen and voice recording. Check recording permissions and try again.";
  }

  if (error.name === "NotAllowedError") {
    return "Allow microphone and screen-sharing access to start the recording.";
  }

  if (error.name === "NotFoundError") {
    return "No microphone or shareable screen source was found for this browser session.";
  }

  if (error.name === "NotReadableError") {
    return "The screen share or microphone is unavailable right now. Close other recording tools and try again.";
  }

  if (error.name === "InvalidStateError") {
    return "Click Get started again from this page to reopen the floating recorder.";
  }

  return "The browser could not start screen and voice recording. Check recording permissions and try again.";
}

function getMicrophonePermissionMessage(error: unknown) {
  const policyDocument = document as PermissionsPolicyDocument;
  const microphoneBlockedByPolicy =
    policyDocument.permissionsPolicy?.allowsFeature?.("microphone") === false ||
    policyDocument.featurePolicy?.allowsFeature?.("microphone") === false;

  if (microphoneBlockedByPolicy) {
    return "Microphone access is blocked by this site's browser permissions policy. Refresh after the latest deploy and try again.";
  }

  if (!(error instanceof DOMException)) {
    return "Allow microphone access so you can choose a microphone before starting the test.";
  }

  if (error.name === "NotAllowedError") {
    return "Allow microphone access so you can choose a microphone before starting the test.";
  }

  if (error.name === "NotFoundError") {
    return "No microphone was found for this browser session.";
  }

  if (error.name === "NotReadableError") {
    return "The selected microphone is unavailable right now. Close other apps using it and try again.";
  }

  return "Allow microphone access so you can choose a microphone before starting the test.";
}

function MicrophoneBars({
  meter,
  active,
}: {
  meter: ReturnType<typeof createMicrophoneMeter>;
  active: boolean;
}) {
  const level = useSyncExternalStore(meter.subscribe, meter.getSnapshot, () => 0);
  const responsiveLevel = Math.pow(active ? Math.max(0, Math.min(1, level)) : 0, 0.58);
  const weights = [0.6, 0.82, 1, 0.82, 0.6];
  return [10, 14, 18, 14, 10].map((baseHeight, index) => {
    const height = Math.min(
      34,
      Math.max(6, Math.round(baseHeight * (0.55 + responsiveLevel * 1.45 * weights[index]))),
    );
    // ds-exception: runtime-measurements — measured waveform height.
    return <span key={index} style={{ height: `${height}px` }} />;
  });
}

export interface RecordingRevision {
  responseId: string;
  submissionId: string;
  expectedVersionNumber: number;
}

export function TestSessionPage({
  revision,
  revisionActions,
}: { revision?: RecordingRevision; revisionActions?: ReactNode } = {}) {
  const { submissionId: routeTestRef = "" } = useParams();
  const testRef = revision?.submissionId ?? routeTestRef;
  const sessionKey = revision
    ? `revision:${revision.responseId}:${revision.expectedVersionNumber}`
    : testRef;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const useControlledRecordingUploadFixture =
    import.meta.env.VITE_DS_FIXTURES === "1" &&
    searchParams.get("ds-recording-upload") === "controlled";
  const controlledRecordingUploadFixtureRef = useRef(useControlledRecordingUploadFixture);
  controlledRecordingUploadFixtureRef.current = useControlledRecordingUploadFixture;
  const {
    state,
    currentUser,
    completeTest,
    reviseTestResponse,
    startGooglePlayClosedTestParticipation,
    recordGooglePlayClosedTestCheckIn,
  } = useAppState();
  const isPublicTester = !currentUser;
  const submissionById = state.submissions.find((item) => item.id === testRef) ?? null;
  const submissionBySlug =
    state.submissions.find((item) => item.publicShareSlug === testRef) ?? null;
  const submission = submissionById ?? submissionBySlug;
  const resolvedSubmissionId = submission?.id ?? testRef;
  const isSlugSharedVisit = Boolean(submissionBySlug && !submissionById);
  const isSharedPublicVisit =
    isPublicTester && (isSlugSharedVisit || searchParams.get("shared") === "1");
  const recordingUploadPublicTesterKey = useMemo(
    () => (isSharedPublicVisit ? getPublicTesterKey() : ""),
    [isSharedPublicVisit],
  );
  const recordingUploadIdentity = currentUser?.id ?? recordingUploadPublicTesterKey;
  const recordingUploadIdentityOptions = recordingUploadPublicTesterKey
    ? { publicTesterKey: recordingUploadPublicTesterKey }
    : {};
  const sharedCustomMessage =
    submission?.publicShareMessage?.trim() || searchParams.get("message")?.trim() || "";
  const initialRecordingSessionRef = useRef(loadRecordingTestSession(sessionKey));
  const feedbackSource = testFeedbackSource(
    isSlugSharedVisit || searchParams.get("shared") === "1",
    searchParams,
    initialRecordingSessionRef.current?.feedbackSource,
  );
  const hasHandledRecordingRecoveryRef = useRef(false);
  const isUnmountingRef = useRef(false);
  const microphoneAudioContextRef = useRef<AudioContext | null>(null);
  const microphoneMeterFrameRef = useRef<number | null>(null);
  const microphoneAnalyserRef = useRef<AnalyserNode | null>(null);
  const microphoneLevelDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const combinedStreamRef = useRef<MediaStream | null>(null);
  const recordingPipWindowRef = useRef<Window | null>(null);
  const recordingOverlay = useRecordingOverlay();
  const recordingPipUploadRecoveryOpenRef = useRef(false);
  const recordingPipUploadCompactHeightRef = useRef<number | null>(null);
  const recordingPipFocusTargetRef = useRef<
    | "recording-pip-pause"
    | "recording-pip-resume"
    | "recording-pip-start-task"
    | "recording-pip-next"
    | "recording-pip-finish"
    | null
  >(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingPausedAtRef = useRef<number | null>(null);
  const nativeStopReasonRef = useRef<NativeStopReason>("user-finished");
  const questionSet = submission ? getActiveQuestionSet(state, submission.id) : null;
  const activeSubmissionVersion = submission
    ? getActiveSubmissionVersion(state, submission.id)
    : null;
  const accessLinks = useMemo(
    () =>
      submission ? getOrderedAccessLinks(submission.accessLinks, submission.productTypes) : [],
    [submission],
  );
  const isRecordingTest = true;
  const recordingSessionStorageIds = useMemo(
    () =>
      revision
        ? [sessionKey]
        : Array.from(new Set([resolvedSubmissionId, testRef].filter(Boolean))),
    [resolvedSubmissionId, testRef, revision, sessionKey],
  );
  const defaultProductType = accessLinks.length === 1 ? accessLinks[0].productType : null;
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingRecording, setIsUploadingRecording] = useState(false);
  const [isDeletingRecording, setIsDeletingRecording] = useState(false);
  const [recordingPhase, setRecordingPhase] = useState<RecordingTestPhase>(
    initialRecordingSessionRef.current?.phase ?? "preflight",
  );
  const [chosenProductType] = useState<ProductType | null>(
    initialRecordingSessionRef.current?.chosenProductType ?? defaultProductType,
  );
  const [confirmedRecording, setConfirmedRecording] = useState(
    initialRecordingSessionRef.current?.confirmedRecording ?? false,
  );
  const [isRecoveryUploadOpen, setIsRecoveryUploadOpen] = useState(false);
  const [uploadedRecording, setUploadedRecording] = useState<ResponseRecording | null>(
    initialRecordingSessionRef.current?.recording ?? null,
  );
  const [recordingSessionId] = useState(
    () => initialRecordingSessionRef.current?.sessionId ?? createRecordingSessionId(),
  );
  const [startedAt] = useState(() => Date.now());
  const [liveRecordingStartedAt, setLiveRecordingStartedAt] = useState<number | null>(null);
  const [liveElapsedSeconds, setLiveElapsedSeconds] = useState(0);
  const [nativeRecordingBlob, setNativeRecordingBlob] = useState<Blob | null>(null);
  const [nativeRecordingMimeType, setNativeRecordingMimeType] = useState(
    () => getPreferredMediaRecorderMimeType() || "video/webm",
  );
  const [recordingUploadProgress, setRecordingUploadProgress] =
    useState<RecordingUploadProgress | null>(null);
  const [pendingRecordingUploadPath, setPendingRecordingUploadPath] = useState("");
  const [nativeUploadError, setNativeUploadError] = useState("");
  const [nativeRecoveryUploadEnabled, setNativeRecoveryUploadEnabled] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [screenShareStatus, setScreenShareStatus] = useState<
    "idle" | "requesting" | "active" | "error" | "ended"
  >("idle");
  const [, setNativeCaptureConfirmed] = useState(false);
  const [isNativeRecordingReadyToStart, setIsNativeRecordingReadyToStart] = useState(false);
  const [isNativeTaskReadyToStart, setIsNativeTaskReadyToStart] = useState(false);
  const [isNativeRecordingPaused, setIsNativeRecordingPaused] = useState(false);
  const [currentTesterInstructionIndex, setCurrentTesterInstructionIndex] = useState(0);
  const [availableMicrophones, setAvailableMicrophones] = useState<MicrophoneOption[]>([]);
  const [selectedMicrophoneId, setSelectedMicrophoneId] = useState("");
  const [microphoneStatus, setMicrophoneStatus] = useState<
    "idle" | "requesting" | "ready" | "error"
  >("idle");
  const [microphoneError, setMicrophoneError] = useState("");
  const [microphoneMeter] = useState(createMicrophoneMeter);
  const setMicrophoneLevel = microphoneMeter.set;
  const [microphoneTestPassed, setMicrophoneTestPassed] = useState(false);
  const microphoneThresholdReached = useSyncExternalStore(
    microphoneMeter.subscribe,
    () => !microphoneTestPassed && microphoneMeter.getSnapshot() >= MICROPHONE_TEST_THRESHOLD,
    () => false,
  );
  const [recordingPipDeleteConfirm, setRecordingPipDeleteConfirm] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<TestReportReason>("app_unavailable");
  const [reportMessage, setReportMessage] = useState("");
  const [reportError, setReportError] = useState("");
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [hasSubmittedReport, setHasSubmittedReport] = useState(false);
  const [closedTestAction, setClosedTestAction] = useState<"joining" | "checking-in" | null>(null);
  const [closedTestNotice, setClosedTestNotice] = useState("");
  const effectiveProductType =
    chosenProductType ??
    accessLinks.find((link) => link.productType === "website")?.productType ??
    defaultProductType ??
    accessLinks[0]?.productType ??
    null;
  const selectedLink = useMemo(() => {
    if (!isRecordingTest) {
      return accessLinks[0] ?? null;
    }

    if (!effectiveProductType) {
      return null;
    }

    return accessLinks.find((link) => link.productType === effectiveProductType) ?? null;
  }, [accessLinks, effectiveProductType, isRecordingTest]);

  const selectedProductType = selectedLink?.productType ?? effectiveProductType ?? null;
  const testerInstructionSteps =
    submission && submission.instructionSteps.length > 0
      ? submission.instructionSteps
      : [
          "Explore the main flow, note anything confusing, and share specific feedback that would help improve the experience.",
        ];
  const activeTesterInstructionIndex = Math.min(
    currentTesterInstructionIndex,
    testerInstructionSteps.length - 1,
  );
  const activeTesterInstruction = testerInstructionSteps[activeTesterInstructionIndex];
  const testerTaskProgress = `Task ${activeTesterInstructionIndex + 1} of ${testerInstructionSteps.length}`;
  const hasNextTesterInstruction = activeTesterInstructionIndex < testerInstructionSteps.length - 1;
  const todayUtcDate = new Date().toISOString().slice(0, 10);
  const googlePlayClosedTestParticipation = useMemo(() => {
    if (!currentUser || !submission?.needsGooglePlayClosedTesters) {
      return null;
    }

    return (
      state.googlePlayClosedTestParticipations.find(
        (participation) =>
          participation.submissionId === submission.id &&
          participation.testerUserId === currentUser.id &&
          (participation.status === "active" || participation.status === "completed"),
      ) ??
      state.googlePlayClosedTestParticipations.find(
        (participation) =>
          participation.submissionId === submission.id &&
          participation.testerUserId === currentUser.id,
      ) ??
      null
    );
  }, [currentUser, state.googlePlayClosedTestParticipations, submission]);
  const googlePlayClosedTestCheckIns = useMemo(
    () =>
      googlePlayClosedTestParticipation
        ? state.googlePlayClosedTestCheckIns.filter(
            (checkIn) => checkIn.participationId === googlePlayClosedTestParticipation.id,
          )
        : [],
    [googlePlayClosedTestParticipation, state.googlePlayClosedTestCheckIns],
  );
  const googlePlayClosedTestCheckInCount = googlePlayClosedTestCheckIns.length;
  const hasGooglePlayClosedTestCheckInToday = googlePlayClosedTestCheckIns.some(
    (checkIn) => checkIn.checkInDate === todayUtcDate,
  );
  const googlePlayClosedTestStatus = googlePlayClosedTestParticipation?.status ?? "not_started";
  const googlePlayClosedTestActionLabel = !currentUser
    ? "Sign in to join"
    : googlePlayClosedTestStatus === "completed"
      ? "Completed"
      : googlePlayClosedTestStatus === "active"
        ? hasGooglePlayClosedTestCheckInToday
          ? "Checked in today"
          : "Check in today"
        : "Join closed test";
  const googlePlayClosedTestProgressLabel =
    googlePlayClosedTestStatus === "completed"
      ? "14 / 14 days complete"
      : `${Math.min(googlePlayClosedTestCheckInCount, 14)} / 14 days checked in`;
  const nativeBackupFileName = useMemo(
    () => createGeneratedRecordingFileName(recordingSessionId, nativeRecordingMimeType),
    [nativeRecordingMimeType, recordingSessionId],
  );
  useEffect(() => {
    if (!microphoneTestPassed && microphoneStatus === "ready" && microphoneThresholdReached) {
      setMicrophoneTestPassed(true);
    }
  }, [microphoneThresholdReached, microphoneStatus, microphoneTestPassed]);

  useEffect(() => {
    if (!submission) {
      return;
    }

    trackEventOncePerSession(
      "test_started",
      { submissionId: submission.id },
      `test_started:${submission.id}`,
    );
  }, [submission?.id]);

  const submitDisabled =
    isSubmitting ||
    isDeletingRecording ||
    isUploadingRecording ||
    (isRecordingTest && !uploadedRecording);

  const stopMicrophoneMeter = () => {
    if (microphoneMeterFrameRef.current !== null) {
      window.cancelAnimationFrame(microphoneMeterFrameRef.current);
      microphoneMeterFrameRef.current = null;
    }

    microphoneAnalyserRef.current = null;
    microphoneLevelDataRef.current = null;

    if (microphoneAudioContextRef.current) {
      void microphoneAudioContextRef.current.close().catch(() => undefined);
      microphoneAudioContextRef.current = null;
    }
  };

  const startMicrophoneMeter = (stream: MediaStream) => {
    stopMicrophoneMeter();

    if (typeof window === "undefined" || typeof window.AudioContext === "undefined") {
      setMicrophoneLevel(0);
      return;
    }

    const audioContext = new window.AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.68;

    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);

    const data = new Uint8Array(analyser.fftSize);
    microphoneAudioContextRef.current = audioContext;
    microphoneAnalyserRef.current = analyser;
    microphoneLevelDataRef.current = data;

    const updateMeter = () => {
      const nextAnalyser = microphoneAnalyserRef.current;
      const nextData = microphoneLevelDataRef.current;

      if (!nextAnalyser || !nextData) {
        return;
      }

      nextAnalyser.getByteTimeDomainData(nextData);

      let sumSquares = 0;

      for (let index = 0; index < nextData.length; index += 1) {
        const normalizedSample = (nextData[index] - 128) / 128;
        sumSquares += normalizedSample * normalizedSample;
      }

      const rms = Math.sqrt(sumSquares / nextData.length);
      const nextLevel = Math.min(1, Math.max(0, rms - 0.006) * 18);
      setMicrophoneLevel((currentLevel) => currentLevel * 0.5 + nextLevel * 0.5);
      microphoneMeterFrameRef.current = window.requestAnimationFrame(updateMeter);
    };

    microphoneMeterFrameRef.current = window.requestAnimationFrame(updateMeter);
  };

  const stopMicrophonePreviewStream = () => {
    stopMicrophoneMeter();
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    setMicrophoneLevel(0);
  };

  const stopDisplayPreviewStream = () => {
    displayStreamRef.current?.getVideoTracks().forEach((track) => {
      track.onended = null;
    });
    displayStreamRef.current?.getTracks().forEach((track) => track.stop());
    displayStreamRef.current = null;
  };

  const resetRecordingPipUploadRecovery = (restoreCompactHeight = false) => {
    const pipWindow = recordingPipWindowRef.current;
    const compactOuterHeight = recordingPipUploadCompactHeightRef.current;
    recordingPipUploadRecoveryOpenRef.current = false;
    recordingPipUploadCompactHeightRef.current = null;

    if (
      restoreCompactHeight &&
      compactOuterHeight !== null &&
      pipWindow &&
      !pipWindow.closed &&
      pipWindow !== recordingOverlay.frameRef.current?.contentWindow
    ) {
      pipWindow.resizeTo(pipWindow.outerWidth, compactOuterHeight);
    }
  };

  const closeRecordingPipWindow = () => {
    const pipWindow = recordingPipWindowRef.current;
    recordingPipWindowRef.current = null;
    resetRecordingPipUploadRecovery();
    recordingOverlay.close();

    if (
      !pipWindow ||
      pipWindow.closed ||
      pipWindow === recordingOverlay.frameRef.current?.contentWindow
    ) {
      return;
    }

    try {
      pipWindow.close();
    } catch {
      // The browser owns PiP window lifecycle; closing can fail during teardown.
    }
  };

  const resizeRecordingPipWindowToContent = () => {
    const pipWindow = recordingPipWindowRef.current;

    if (
      !pipWindow ||
      pipWindow.closed ||
      pipWindow === recordingOverlay.frameRef.current?.contentWindow
    ) {
      return;
    }

    pipWindow.requestAnimationFrame(() => {
      const contentHeight = Math.ceil(pipWindow.document.documentElement.scrollHeight);
      const browserFrameHeight = Math.max(0, pipWindow.outerHeight - pipWindow.innerHeight);
      const targetOuterHeight = contentHeight + browserFrameHeight;

      if (targetOuterHeight > pipWindow.outerHeight) {
        pipWindow.resizeTo(pipWindow.outerWidth, targetOuterHeight);
      }
    });
  };

  const focusTestSessionWindow = () => {
    try {
      window.focus();
    } catch {
      // Browser focus behavior is best-effort, especially across tabs.
    }
  };

  const returnToTestSessionWindow = () => {
    focusTestSessionWindow();
    window.setTimeout(focusTestSessionWindow, 100);
    window.setTimeout(focusTestSessionWindow, 350);
  };

  const renderRecordingPipWindow = (
    readyToStartOverride: boolean = isNativeRecordingReadyToStart,
  ) => {
    const pipWindow = recordingPipWindowRef.current;

    if (!pipWindow || pipWindow.closed) {
      recordingPipWindowRef.current = null;
      return;
    }

    const { document: pipDocument } = pipWindow;
    pipDocument.documentElement.lang = document.documentElement.lang || "en";
    pipDocument.documentElement.dataset.embedded = String(
      pipWindow === recordingOverlay.frameRef.current?.contentWindow,
    );
    const isDeleteConfirm = recordingPipDeleteConfirm && uploadedRecording !== null;
    const isUploaded = uploadedRecording !== null && recordingPhase === "return_and_submit";
    const isUploading =
      !isUploaded && (recordingPhase === "uploading_recording" || isUploadingRecording);
    const isPipTaskReady = !readyToStartOverride && isNativeTaskReadyToStart;
    const isPipRecordingPaused =
      !readyToStartOverride && recordingPhase === "recording_live" && isNativeRecordingPaused;
    const uploadProgressPercentage = Math.min(
      100,
      Math.max(0, recordingUploadProgress?.percentage ?? 0),
    );
    const uploadProgressLabel = formatUploadProgress(recordingUploadProgress);
    const uploadStatusLabel = getUploadStatus(recordingUploadProgress);
    const submitDisabledAttribute = submitDisabled ? " disabled" : "";
    const deleteDisabledAttribute = isDeletingRecording || isSubmitting ? " disabled" : "";
    const downloadDisabledAttribute = nativeRecordingBlob ? "" : " disabled";
    const submitLabel = isSubmitting
      ? "Submitting..."
      : revision
        ? "Submit revised recording"
        : "Submit test";
    const deleteLabel = isDeletingRecording ? "Deleting..." : "Delete and re-record";
    const trashIcon = `
      <svg class="recording-pip__button-icon" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 6h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        <path d="M8 6V4h8v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M19 6l-1 14H6L5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
    const chevronDownIcon = `
      <svg class="recording-pip__recovery-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6"/>
      </svg>
    `;
    pipDocument.title = isDeleteConfirm
      ? "Delete recording"
      : isUploaded
        ? "Recording uploaded"
        : isUploading
          ? "Uploading recording"
          : readyToStartOverride
            ? "Ready to record"
            : isPipTaskReady
              ? "Task ready"
              : isPipRecordingPaused
                ? "Recording paused"
                : "Recording live";

    if (!pipDocument.getElementById("recording-pip-styles")) {
      const style = pipDocument.createElement("style");
      style.id = "recording-pip-styles";
      // The picture-in-picture window has its own document and needs its own token scope.
      const pipTokens = Object.entries(tokens)
        .filter(([name]) => name.startsWith("semantic.") || name.startsWith("component."))
        .map(([name, token]) => `--ds-${name.split(".").join("-")}: ${token.value};`)
        .join("\n");
      style.textContent = `:root { ${pipTokens} }\n${recordingPipStyles}`;
      pipDocument.head.append(style);
      document.fonts.forEach((font) => pipDocument.fonts.add(font));
    }

    let root = pipDocument.getElementById("recording-pip-root");

    if (!root) {
      root = pipDocument.createElement("div");
      root.id = "recording-pip-root";
      pipDocument.body.replaceChildren(root);
    }

    if (isDeleteConfirm) {
      root.innerHTML = `
        <section class="recording-pip" aria-label="Delete recording confirmation">
          <div class="recording-pip__top">
            <div class="recording-pip__badge">
              <span>Delete recording?</span>
            </div>
          </div>
          <div class="recording-pip__main recording-pip__main--danger">
            <p class="recording-pip__text recording-pip__text--strong">Are you sure you want to delete and re-record?</p>
            <div class="recording-pip__status">
              <span class="recording-pip__pill">Your recording will be permanently deleted</span>
            </div>
          </div>
          <div class="recording-pip__actions">
            <button id="recording-pip-cancel-delete" class="recording-pip__button recording-pip__button--secondary" type="button">Go back</button>
            <button id="recording-pip-confirm-delete" class="recording-pip__button recording-pip__button--danger" type="button"${deleteDisabledAttribute}>
              ${trashIcon}
              ${deleteLabel}
            </button>
          </div>
        </section>
      `;

      pipDocument
        .getElementById("recording-pip-cancel-delete")
        ?.addEventListener("click", () => setRecordingPipDeleteConfirm(false), { once: true });
      pipDocument.getElementById("recording-pip-confirm-delete")?.addEventListener(
        "click",
        () => {
          void handleDeleteUploadedRecording({ returnToTestPage: true });
        },
        { once: true },
      );
      return;
    }

    if (isUploaded) {
      root.innerHTML = `
        <section class="recording-pip" aria-label="Recording uploaded">
          <div class="recording-pip__top">
            <div class="recording-pip__badge">
              <span>Recording uploaded</span>
            </div>
          </div>
          <div class="recording-pip__main">
            <p class="recording-pip__text">Your screen and voice recording is saved. Submit when you&apos;re ready.</p>
            <div class="recording-pip__progress" aria-label="Recording upload complete">
              <span class="recording-pip__progress-fill recording-pip__progress-fill--done"></span>
            </div>
            <div class="recording-pip__status">
              <span class="recording-pip__pill recording-pip__pill--success">
                Upload complete
                <svg class="recording-pip__pill-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </span>
            </div>
          </div>
          <div class="recording-pip__actions">
            <button id="recording-pip-delete" class="recording-pip__button recording-pip__button--danger" type="button"${deleteDisabledAttribute}>
              ${trashIcon}
              ${deleteLabel}
            </button>
            <button id="recording-pip-submit" class="recording-pip__button" type="button"${submitDisabledAttribute}>${submitLabel}</button>
          </div>
        </section>
      `;

      pipDocument
        .getElementById("recording-pip-delete")
        ?.addEventListener("click", () => setRecordingPipDeleteConfirm(true), { once: true });
      pipDocument.getElementById("recording-pip-submit")?.addEventListener(
        "click",
        () => {
          void submit();
        },
        { once: true },
      );
      return;
    }

    if (isUploading) {
      root.innerHTML = `
        <section class="recording-pip" aria-label="Uploading recording">
          <div class="recording-pip__top">
            <div class="recording-pip__badge">
              <span>Uploading recording</span>
            </div>
          </div>
          <div class="recording-pip__main">
            <p class="recording-pip__text">Keep this window open while Test4Test saves your recording.</p>
            <div class="recording-pip__progress" aria-label="Recording upload in progress">
              <!-- ds-exception: runtime-measurements — determinate upload percentage. -->
              <span id="recording-pip-upload-progress-fill" class="recording-pip__progress-fill" style="width: ${uploadProgressPercentage.toFixed(1)}%"></span>
            </div>
            <div class="recording-pip__status">
              <span id="recording-pip-upload-status" class="recording-pip__pill recording-pip__pill--ok">${uploadStatusLabel}</span>
              <span id="recording-pip-upload-progress" class="recording-pip__pill">${uploadProgressLabel}</span>
            </div>
          </div>
          <details id="recording-pip-upload-recovery" class="recording-pip__recovery"${recordingPipUploadRecoveryOpenRef.current ? " open" : ""}>
            <summary id="recording-pip-upload-recovery-summary" class="recording-pip__recovery-summary">
              <span>Experiencing an error?</span>
              ${chevronDownIcon}
            </summary>
            <div class="recording-pip__recovery-body">
              <p class="recording-pip__recovery-title">Download recording</p>
              <button id="recording-pip-download" class="recording-pip__button" type="button"${downloadDisabledAttribute}>Download</button>
              <p class="recording-pip__recovery-help">Go to the test's page and upload the recording for full credit.</p>
            </div>
          </details>
          <div class="recording-pip__actions">
            <button class="recording-pip__button recording-pip__button--danger" type="button" disabled>
              ${trashIcon}
              Delete and re-record
            </button>
            <button class="recording-pip__button" type="button" disabled>Submit test</button>
          </div>
        </section>
      `;

      const uploadRecovery = pipDocument.getElementById(
        "recording-pip-upload-recovery",
      ) as HTMLDetailsElement | null;
      uploadRecovery?.addEventListener("toggle", () => {
        recordingPipUploadRecoveryOpenRef.current = uploadRecovery.open;

        if (uploadRecovery.open) {
          recordingPipUploadCompactHeightRef.current ??= pipWindow.outerHeight;
          resizeRecordingPipWindowToContent();
          return;
        }

        const compactOuterHeight = recordingPipUploadCompactHeightRef.current;
        recordingPipUploadCompactHeightRef.current = null;
        if (
          compactOuterHeight !== null &&
          pipWindow !== recordingOverlay.frameRef.current?.contentWindow
        ) {
          pipWindow.resizeTo(pipWindow.outerWidth, compactOuterHeight);
        }
      });
      pipDocument.getElementById("recording-pip-download")?.addEventListener("click", () => {
        if (nativeRecordingBlob) {
          downloadRecordingBackup(nativeRecordingBlob, nativeBackupFileName);
        }
      });
      resizeRecordingPipWindowToContent();
      return;
    }

    root.innerHTML = `
      <section class="recording-pip" aria-label="Test4Test recording control">
        <div class="recording-pip__top">
          <div class="recording-pip__badge">
            ${readyToStartOverride || isPipTaskReady || isPipRecordingPaused ? "" : '<span class="recording-pip__dot" aria-hidden="true"></span>'}
            <span>${readyToStartOverride ? "Ready to record" : isPipTaskReady ? "Task ready" : isPipRecordingPaused ? "Paused" : "Recording live"}</span>
          </div>
          <div class="recording-pip__timer-controls">
            ${
              recordingPhase === "recording_live" && !isPipTaskReady && !isPipRecordingPaused
                ? `<button id="recording-pip-pause" class="recording-pip__pause-button" type="button" aria-label="Pause recording">
                    <svg class="recording-pip__pause-icon" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
                    </svg>
                  </button>`
                : ""
            }
            <strong class="recording-pip__timer">${readyToStartOverride || (isPipTaskReady && recordingPhase !== "recording_live") ? "00:00" : formatElapsedDuration(liveElapsedSeconds)}</strong>
          </div>
        </div>
        <div class="recording-pip__main${isPipRecordingPaused ? " recording-pip__main--paused" : readyToStartOverride ? "" : " recording-pip__main--instruction"}">
          ${
            readyToStartOverride
              ? '<p class="recording-pip__text">Please speak out loud and share your honest thoughts. This test should take 5-10 minutes to complete. Also, you can move this window if needed.</p>'
              : isPipRecordingPaused
                ? '<p class="recording-pip__text recording-pip__paused-title" role="status" aria-live="polite">Recording paused</p>'
                : `<span class="recording-pip__instruction-position">${testerTaskProgress}</span>
                   <p id="recording-pip-instruction" class="recording-pip__text" role="status" aria-live="polite"></p>`
          }
        </div>
        <button id="${readyToStartOverride ? "recording-pip-start" : isPipTaskReady ? "recording-pip-start-task" : isPipRecordingPaused ? "recording-pip-resume" : hasNextTesterInstruction ? "recording-pip-next" : "recording-pip-finish"}" class="recording-pip__button${!readyToStartOverride && !isPipTaskReady && !isPipRecordingPaused && hasNextTesterInstruction ? " recording-pip__button--task-finish" : ""}" type="button">${readyToStartOverride ? "Click here to start" : isPipTaskReady ? "Start task" : isPipRecordingPaused ? "Resume recording" : hasNextTesterInstruction ? "Complete task" : "Finish recording"}</button>
      </section>
    `;

    const pipInstruction = pipDocument.getElementById("recording-pip-instruction");
    if (pipInstruction) {
      pipInstruction.textContent = activeTesterInstruction;
    }

    if (readyToStartOverride) {
      pipDocument
        .getElementById("recording-pip-start")
        ?.addEventListener("click", () => handleNativeTaskPreview(), { once: true });
    } else if (isPipTaskReady) {
      pipDocument
        .getElementById("recording-pip-start-task")
        ?.addEventListener("click", () => handleNativeTaskStart({ focusPip: true }), {
          once: true,
        });
    } else if (isPipRecordingPaused) {
      pipDocument
        .getElementById("recording-pip-resume")
        ?.addEventListener("click", () => handleNativeRecordingResume({ focusPip: true }), {
          once: true,
        });
    } else {
      pipDocument
        .getElementById("recording-pip-pause")
        ?.addEventListener("click", () => handleNativeRecordingPause(), { once: true });
      if (hasNextTesterInstruction) {
        pipDocument
          .getElementById("recording-pip-next")
          ?.addEventListener("click", () => handleNextTesterTask({ focusPip: true }), {
            once: true,
          });
      } else {
        pipDocument
          .getElementById("recording-pip-finish")
          ?.addEventListener("click", () => stopNativeRecording(), { once: true });
      }
    }

    const focusTarget = recordingPipFocusTargetRef.current;
    if (focusTarget) {
      pipDocument.getElementById(focusTarget)?.focus();
      recordingPipFocusTargetRef.current = null;
    }

    resizeRecordingPipWindowToContent();
  };

  const openRecordingPipWindow = async (
    readyToStartOverride: boolean = isNativeRecordingReadyToStart,
  ) => {
    const documentPictureInPicture = (window as WindowWithDocumentPictureInPicture)
      .documentPictureInPicture;

    const openOverlay = () => {
      const frameWindow = recordingOverlay.frameRef.current?.contentWindow;
      if (!frameWindow) return false;
      const previousWindow = recordingPipWindowRef.current;
      if (previousWindow && previousWindow !== frameWindow && !previousWindow.closed)
        previousWindow.close();
      recordingPipWindowRef.current = frameWindow;
      recordingOverlay.open();
      renderRecordingPipWindow(readyToStartOverride);
      return true;
    };

    if (
      recordingOverlay.isNarrow ||
      typeof documentPictureInPicture?.requestWindow !== "function"
    ) {
      return openOverlay();
    }

    const existingWindow = recordingPipWindowRef.current;

    if (existingWindow && !existingWindow.closed) {
      renderRecordingPipWindow(readyToStartOverride);
      return true;
    }

    try {
      const pipWindow = await documentPictureInPicture.requestWindow({
        width: 383,
        height: 292,
      });
      recordingPipWindowRef.current = pipWindow;
      pipWindow.addEventListener("pagehide", () => {
        if (recordingPipWindowRef.current === pipWindow) {
          recordingPipWindowRef.current = null;
          resetRecordingPipUploadRecovery();
        }
      });
      renderRecordingPipWindow(readyToStartOverride);
      return true;
    } catch {
      return openOverlay();
    }
  };

  const cleanupActiveCaptureStreams = () => {
    stopMicrophoneMeter();
    const tracks = new Set<MediaStreamTrack>();

    displayStreamRef.current?.getVideoTracks().forEach((track) => {
      track.onended = null;
    });

    for (const stream of [
      displayStreamRef.current,
      microphoneStreamRef.current,
      combinedStreamRef.current,
    ]) {
      stream?.getTracks().forEach((track) => tracks.add(track));
    }

    tracks.forEach((track) => track.stop());
    displayStreamRef.current = null;
    microphoneStreamRef.current = null;
    combinedStreamRef.current = null;
    mediaRecorderRef.current = null;
    recordingPausedAtRef.current = null;
    recordingPipFocusTargetRef.current = null;
  };

  const prepareMicrophonePreview = async (deviceId?: string) => {
    setMicrophoneTestPassed(false);
    setMicrophoneStatus("requesting");
    setMicrophoneError("");
    setMessage("");

    if (mediaRecorderRef.current?.state !== "recording") {
      stopMicrophonePreviewStream();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        deviceId
          ? {
              audio: {
                deviceId: { exact: deviceId },
              },
            }
          : {
              audio: true,
            },
      );
      const devices = await navigator.mediaDevices.enumerateDevices();
      const microphoneDevices = devices
        .filter((device) => device.kind === "audioinput")
        .map((device, index) => ({
          deviceId: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }));
      const activeTrackDeviceId = stream.getAudioTracks()[0]?.getSettings().deviceId ?? "";
      const nextSelectedMicrophoneId =
        deviceId && microphoneDevices.some((device) => device.deviceId === deviceId)
          ? deviceId
          : activeTrackDeviceId &&
              microphoneDevices.some((device) => device.deviceId === activeTrackDeviceId)
            ? activeTrackDeviceId
            : (microphoneDevices[0]?.deviceId ?? "");

      microphoneStreamRef.current = stream;
      setAvailableMicrophones(microphoneDevices);
      setSelectedMicrophoneId(nextSelectedMicrophoneId);
      setMicrophoneStatus("ready");
      setMicrophoneError("");
      startMicrophoneMeter(stream);
      return true;
    } catch (error) {
      stopMicrophonePreviewStream();
      setMicrophoneStatus("error");
      setMicrophoneError(getMicrophonePermissionMessage(error));
      setMessage(getMicrophonePermissionMessage(error));
      return false;
    }
  };

  const prepareScreenSharePreview = async () => {
    if (
      typeof navigator.mediaDevices?.getDisplayMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setScreenShareStatus("error");
      setIsRecoveryUploadOpen(true);
      setMessage(
        "This browser does not support screen recording. Record your screen and microphone with a recording tool, then use Already recorded? to upload the video.",
      );
      return false;
    }
    if (!selectedLink) {
      setMessage("Choose the app link you're about to test before enabling screen sharing.");
      return false;
    }

    if (microphoneStatus !== "ready" || !microphoneStreamRef.current) {
      setMessage("Enable your microphone before you share your screen.");
      return false;
    }

    if (!microphoneTestPassed) {
      setMessage("Test your microphone by speaking out loud before you share your screen.");
      return false;
    }

    setScreenShareStatus("requesting");
    setNativeCaptureConfirmed(false);
    setPopupBlocked(false);
    setMessage("");

    stopDisplayPreviewStream();

    try {
      const displayCaptureOptions = {
        audio: false,
        video: {
          displaySurface: "monitor",
        },
        selfBrowserSurface: "exclude",
        preferCurrentTab: false,
        surfaceSwitching: "include",
        monitorTypeSurfaces: "include",
      } as unknown as DisplayMediaStreamOptions;
      const displayStream = await navigator.mediaDevices.getDisplayMedia(displayCaptureOptions);
      const activeVideoTrack = displayStream.getVideoTracks()[0] ?? null;

      if (!activeVideoTrack) {
        displayStream.getTracks().forEach((track) => track.stop());
        setScreenShareStatus("error");
        setMessage("The browser did not return a shareable screen. Try again.");
        return false;
      }

      activeVideoTrack.onended = () => {
        if (
          mediaRecorderRef.current?.state === "recording" ||
          mediaRecorderRef.current?.state === "paused"
        ) {
          nativeStopReasonRef.current = "share-ended";
          setScreenShareStatus("ended");
          setNativeCaptureConfirmed(false);
          setIsNativeRecordingPaused(false);
          setIsNativeTaskReadyToStart(false);
          recordingPausedAtRef.current = null;
          mediaRecorderRef.current.stop();
          return;
        }

        if (displayStreamRef.current === displayStream) {
          displayStreamRef.current = null;
        }

        setScreenShareStatus("ended");
        setNativeCaptureConfirmed(false);
        setIsNativeRecordingReadyToStart(false);
        setIsNativeTaskReadyToStart(false);
        setMessage("Screen sharing stopped. Enable it again before you start the test.");
      };

      displayStreamRef.current = displayStream;
      setScreenShareStatus("active");
      setMessage("");
      return true;
    } catch (error) {
      setScreenShareStatus("error");
      setNativeCaptureConfirmed(false);
      setMessage(getMediaPermissionMessage(error));
      return false;
    }
  };

  const focusOpenedWebsiteWindow = (openedWindow: Window | null) => {
    if (!openedWindow || openedWindow.closed) {
      return;
    }

    try {
      openedWindow.focus();
    } catch {
      // Browser focus behavior is intentionally user-agent controlled.
    }
  };

  const launchSelectedWebsite = () => {
    if (!selectedLink) {
      return { launched: false, openedWindow: null };
    }

    const openedWindow = window.open(selectedLink.normalizedUrl, "_blank");

    if (!openedWindow) {
      setPopupBlocked(true);
      return { launched: false, openedWindow: null };
    }

    focusOpenedWebsiteWindow(openedWindow);

    try {
      openedWindow.opener = null;
    } catch {
      // Some browsers lock down opener assignment.
    }

    try {
      window.setTimeout(() => {
        focusOpenedWebsiteWindow(openedWindow);
      }, 0);
      setPopupBlocked(false);
      return { launched: true, openedWindow };
    } catch {
      setPopupBlocked(true);
      return { launched: false, openedWindow: null };
    }
  };

  const runControlledRecordingUploadFixture = (file: File, path: string) =>
    new Promise<ResponseRecording>((resolve, reject) => {
      const fixtureWindow = window as WindowWithDesignSystemRecordingUploadControl;
      const setFixtureProgress = (
        percentage: number,
        state: RecordingUploadProgress["state"] = "uploading",
      ) => {
        const safePercentage = Math.min(100, Math.max(0, percentage));
        setRecordingUploadProgress({
          bytesUploaded: Math.round(file.size * (safePercentage / 100)),
          bytesTotal: file.size,
          percentage: safePercentage,
          state,
        });
      };
      const cleanupFixture = () => {
        if (fixtureWindow.__testRecordingUploadControl === control) {
          delete fixtureWindow.__testRecordingUploadControl;
        }
      };
      const control: DesignSystemRecordingUploadControl = {
        fail: () => {
          cleanupFixture();
          reject(new Error("The recording could not be uploaded automatically."));
        },
        setProgress: setFixtureProgress,
        succeed: () => {
          const uploadedAt = new Date().toISOString();
          setFixtureProgress(100);
          cleanupFixture();
          resolve({
            bucket: "response-recordings",
            path,
            fileName: file.name,
            mimeType: file.type,
            fileSizeBytes: file.size,
            uploadedAt,
            expiresAt: "2099-12-31T23:59:59.000Z",
            deletedAt: null,
          });
        },
      };

      fixtureWindow.__testRecordingUploadControl = control;
      setFixtureProgress(10);
    });

  const uploadManualRecordingFile = async (file: File, successMessage: string) => {
    if (!recordingUploadIdentity) {
      setMessage("Verify your email before uploading a recording.");
      return false;
    }

    const validation = validateRecordingFile(file);

    if (!validation.ok) {
      setNativeUploadError("");
      setMessage(validation.message);
      return false;
    }

    setIsUploadingRecording(true);
    setNativeUploadError("");
    setMessage("");
    setRecordingUploadProgress(null);
    setRecordingPipDeleteConfirm(false);

    try {
      const nextRecording = controlledRecordingUploadFixtureRef.current
        ? await runControlledRecordingUploadFixture(
            file,
            buildRecordingDraftPath(recordingUploadIdentity, recordingSessionId, file.name),
          )
        : await uploadRecordingDraft(
            recordingUploadIdentity,
            recordingSessionId,
            file,
            uploadedRecording,
            {
              ...recordingUploadIdentityOptions,
              onProgress: setRecordingUploadProgress,
            },
          );
      setUploadedRecording(nextRecording);
      setNativeRecordingBlob(null);
      setNativeRecoveryUploadEnabled(false);
      setPendingRecordingUploadPath("");
      setRecordingPhase("return_and_submit");
      setRecordingUploadProgress(null);
      setMessage(successMessage);
      return true;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "The recording could not be uploaded.";
      setNativeUploadError(errorMessage);
      setMessage(errorMessage);
      return false;
    } finally {
      setIsUploadingRecording(false);
    }
  };

  const finalizeNativeRecording = async (blob: Blob, mimeType: string) => {
    resetRecordingPipUploadRecovery(true);
    const resolvedMimeType =
      normalizeRecordingMimeType(
        "",
        mimeType || getPreferredMediaRecorderMimeType() || "video/webm",
      ) || "video/webm";
    const generatedFileName = createGeneratedRecordingFileName(
      recordingSessionId,
      resolvedMimeType,
    );
    const generatedFile = new File([blob], generatedFileName, {
      type: resolvedMimeType,
      lastModified: Date.now(),
    });
    const validation = validateRecordingFile(generatedFile);

    setNativeRecordingBlob(blob);
    setNativeRecordingMimeType(resolvedMimeType);

    if (!validation.ok) {
      setRecordingPhase("return_and_submit");
      setNativeUploadError(validation.message);
      setMessage(validation.message);
      return;
    }

    if (!recordingUploadIdentity) {
      setRecordingPhase("return_and_submit");
      setNativeUploadError("Verify your email before the browser recording can upload.");
      setMessage("Verify your email before the browser recording can upload.");
      return;
    }

    setRecordingPhase("uploading_recording");
    setIsUploadingRecording(true);
    setNativeUploadError("");
    setMessage("");
    setRecordingUploadProgress(null);
    setRecordingPipDeleteConfirm(false);

    try {
      const uploadPath =
        pendingRecordingUploadPath ||
        buildRecordingDraftPath(recordingUploadIdentity, recordingSessionId, generatedFile.name);
      setPendingRecordingUploadPath(uploadPath);

      const nextRecording = controlledRecordingUploadFixtureRef.current
        ? await runControlledRecordingUploadFixture(generatedFile, uploadPath)
        : await uploadGeneratedRecordingDraft(
            recordingUploadIdentity,
            recordingSessionId,
            blob,
            resolvedMimeType,
            uploadedRecording,
            {
              ...recordingUploadIdentityOptions,
              path: uploadPath,
              onProgress: setRecordingUploadProgress,
            },
          );
      setUploadedRecording(nextRecording);
      resetRecordingPipUploadRecovery(true);
      setNativeRecordingBlob(null);
      setNativeRecoveryUploadEnabled(false);
      setPendingRecordingUploadPath("");
      setRecordingUploadProgress(null);
      setRecordingPhase("return_and_submit");
      setScreenShareStatus("ended");
      setNativeCaptureConfirmed(false);
      setMessage("");
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "The recording could not be uploaded automatically.";
      setRecordingPhase("return_and_submit");
      resetRecordingPipUploadRecovery(true);
      setScreenShareStatus("ended");
      setNativeCaptureConfirmed(false);
      setNativeRecoveryUploadEnabled(true);
      setNativeUploadError(errorMessage);
      setMessage(errorMessage);
    } finally {
      setIsUploadingRecording(false);
    }
  };

  const resetBrowserRecordingFlow = () => {
    cleanupActiveCaptureStreams();
    resetRecordingPipUploadRecovery(true);
    setRecordingPhase("preflight");
    setIsNativeRecordingReadyToStart(false);
    setIsNativeTaskReadyToStart(false);
    setIsNativeRecordingPaused(false);
    setCurrentTesterInstructionIndex(0);
    recordingPausedAtRef.current = null;
    setLiveRecordingStartedAt(null);
    setLiveElapsedSeconds(0);
    setNativeRecordingBlob(null);
    setRecordingUploadProgress(null);
    setPendingRecordingUploadPath("");
    setNativeUploadError("");
    setNativeRecoveryUploadEnabled(false);
    setPopupBlocked(false);
    setScreenShareStatus("idle");
    setNativeCaptureConfirmed(false);
    setAvailableMicrophones([]);
    setSelectedMicrophoneId("");
    setMicrophoneStatus("idle");
    setMicrophoneError("");
    setMicrophoneTestPassed(false);
    setMessage("");
    setRecordingPipDeleteConfirm(false);
  };

  const handleNativeTaskPreview = () => {
    recordingPipFocusTargetRef.current = "recording-pip-start-task";
    setIsNativeRecordingReadyToStart(false);
    setIsNativeTaskReadyToStart(true);
    setCurrentTesterInstructionIndex(0);
    setLiveRecordingStartedAt(null);
    setLiveElapsedSeconds(0);
    setMessage("Task 1 is ready. Click Start task when you're ready to begin recording.");
  };

  const handleNextTesterTask = (options?: { focusPip?: boolean }) => {
    if (
      recordingPhase !== "recording_live" ||
      isNativeRecordingPaused ||
      isNativeTaskReadyToStart ||
      !hasNextTesterInstruction
    ) {
      return;
    }

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== "recording") {
      setMessage("The next task could not be prepared. Return to the test page and try again.");
      return;
    }

    const nextInstructionIndex = activeTesterInstructionIndex + 1;
    const pausedAt = Date.now();

    try {
      recorder.pause();
      recordingPausedAtRef.current = pausedAt;
      recordingPipFocusTargetRef.current = options?.focusPip ? "recording-pip-start-task" : null;
      if (liveRecordingStartedAt !== null) {
        setLiveElapsedSeconds(Math.max(0, Math.round((pausedAt - liveRecordingStartedAt) / 1000)));
      }
      setCurrentTesterInstructionIndex(nextInstructionIndex);
      setIsNativeTaskReadyToStart(true);
      setMessage(
        `Task ${nextInstructionIndex + 1} is ready. Click Start task when you're ready to continue recording.`,
      );
    } catch {
      setMessage("The next task could not be prepared. Return to the test page and try again.");
    }
  };

  const handleNativeRecordingPause = () => {
    const recorder = mediaRecorderRef.current;

    if (!recorder || recorder.state !== "recording") {
      setMessage("The recording could not be paused. Try again from the floating recorder.");
      return;
    }

    const pausedAt = Date.now();

    try {
      recorder.pause();
      recordingPausedAtRef.current = pausedAt;
      recordingPipFocusTargetRef.current = "recording-pip-resume";
      if (liveRecordingStartedAt !== null) {
        setLiveElapsedSeconds(Math.max(0, Math.round((pausedAt - liveRecordingStartedAt) / 1000)));
      }
      setIsNativeRecordingPaused(true);
      setMessage("Recording paused. Resume recording when you are ready.");
    } catch {
      setMessage("The recording could not be paused. Try again from the floating recorder.");
    }
  };

  const handleNativeRecordingResume = (options?: {
    focusPip?: boolean;
    fromTaskReady?: boolean;
  }) => {
    const recorder = mediaRecorderRef.current;

    if (!recorder || recorder.state !== "paused") {
      setMessage("The recording could not resume. Return to the test page and try again.");
      return;
    }

    const resumedAt = Date.now();
    const pausedAt = recordingPausedAtRef.current;

    try {
      recorder.resume();
      if (pausedAt !== null) {
        setLiveRecordingStartedAt((startedAt) =>
          startedAt === null ? resumedAt : startedAt + Math.max(0, resumedAt - pausedAt),
        );
      }
      recordingPausedAtRef.current = null;
      recordingPipFocusTargetRef.current = options?.focusPip
        ? options.fromTaskReady
          ? hasNextTesterInstruction
            ? "recording-pip-next"
            : "recording-pip-finish"
          : "recording-pip-pause"
        : null;
      if (options?.fromTaskReady) {
        setIsNativeTaskReadyToStart(false);
      }
      setIsNativeRecordingPaused(false);
      setMessage("Recording live. Use the floating recorder to finish when you are done.");
    } catch {
      setMessage("The recording could not resume. Return to the test page and try again.");
    }
  };

  const handleNativeTaskStart = (options?: { focusPip?: boolean }) => {
    if (recordingPhase === "recording_live" && isNativeTaskReadyToStart) {
      handleNativeRecordingResume({
        focusPip: options?.focusPip,
        fromTaskReady: true,
      });
      return;
    }

    void handleNativeRecordingStart(options);
  };

  const stopNativeRecording = (options?: { focusTestPage?: boolean }) => {
    if (options?.focusTestPage) {
      returnToTestSessionWindow();
    }

    const recorder = mediaRecorderRef.current;
    setRecordingPipDeleteConfirm(false);
    setIsNativeRecordingPaused(false);
    setIsNativeTaskReadyToStart(false);
    setCurrentTesterInstructionIndex(0);
    recordingPausedAtRef.current = null;

    if (!recorder || recorder.state === "inactive") {
      setRecordingPhase("return_and_submit");
      setNativeRecoveryUploadEnabled(true);
      setScreenShareStatus("ended");
      setNativeCaptureConfirmed(false);
      setMessage(
        "The browser recording is no longer active. Upload a saved backup if you have one, or start again.",
      );
      return;
    }

    nativeStopReasonRef.current = "user-finished";
    setRecordingPhase("uploading_recording");
    recorder.stop();
  };

  const handleBackToEarn = () => {
    navigate(revision ? "/submissions" : "/earn");
  };

  const navigateAfterSuccessfulSubmit = (creditAwarded: boolean) => {
    if (revision) {
      returnToTestSessionWindow();
      closeRecordingPipWindow();
      navigate("/submissions", { replace: true });
      return;
    }
    if (!currentUser) {
      navigate(`/test/${submission?.id ?? resolvedSubmissionId}/success?shared=1`);
      return;
    }

    returnToTestSessionWindow();
    closeRecordingPipWindow();
    navigate("/earn", {
      replace: true,
      state: creditAwarded
        ? {
            kind: "earned-credit",
            placementSnapshot: consumeEarnPlacementSnapshot(),
          }
        : undefined,
    });
  };

  useEffect(() => {
    if (!isRecordingTest) {
      recordingSessionStorageIds.forEach(clearRecordingTestSession);
      return;
    }

    const validChosenProductType = selectedProductType
      ? accessLinks.some((link) => link.productType === selectedProductType)
        ? selectedProductType
        : null
      : null;

    recordingSessionStorageIds.forEach((storageSubmissionId) => {
      saveRecordingTestSession({
        submissionId: storageSubmissionId,
        sessionId: recordingSessionId,
        phase: recordingPhase,
        chosenProductType: validChosenProductType,
        confirmedRecording,
        recording: uploadedRecording,
        feedbackSource,
      });
    });
  }, [
    accessLinks,
    confirmedRecording,
    isRecordingTest,
    recordingPhase,
    recordingSessionId,
    recordingSessionStorageIds,
    selectedProductType,
    uploadedRecording,
    feedbackSource,
  ]);

  useEffect(() => {
    if (!liveRecordingStartedAt) {
      setLiveElapsedSeconds(0);
      return;
    }

    if (isNativeRecordingPaused || isNativeTaskReadyToStart) {
      return;
    }

    setLiveElapsedSeconds(Math.max(0, Math.round((Date.now() - liveRecordingStartedAt) / 1000)));
    const intervalId = window.setInterval(() => {
      setLiveElapsedSeconds(Math.max(0, Math.round((Date.now() - liveRecordingStartedAt) / 1000)));
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isNativeRecordingPaused, isNativeTaskReadyToStart, liveRecordingStartedAt]);

  useEffect(() => {
    const shouldKeepRecordingPipOpen =
      isNativeRecordingReadyToStart ||
      isNativeTaskReadyToStart ||
      recordingPhase === "recording_live" ||
      recordingPhase === "uploading_recording" ||
      (recordingPhase === "return_and_submit" && uploadedRecording !== null);

    if (!shouldKeepRecordingPipOpen) {
      closeRecordingPipWindow();
      return;
    }

    // Upload completion and recovery are available on the page; uncover those actions.
    if (
      recordingPhase === "return_and_submit" &&
      recordingPipWindowRef.current === recordingOverlay.frameRef.current?.contentWindow
    ) {
      closeRecordingPipWindow();
      return;
    }

    if (
      recordingOverlay.isNarrow &&
      recordingPipWindowRef.current &&
      recordingPipWindowRef.current !== recordingOverlay.frameRef.current?.contentWindow
    ) {
      void openRecordingPipWindow();
    } else {
      renderRecordingPipWindow();
    }
  }, [
    isDeletingRecording,
    isNativeRecordingPaused,
    isNativeRecordingReadyToStart,
    isNativeTaskReadyToStart,
    isSubmitting,
    isUploadingRecording,
    microphoneStatus,
    recordingPipDeleteConfirm,
    recordingPhase,
    screenShareStatus,
    submitDisabled,
    uploadedRecording,
    currentTesterInstructionIndex,
    recordingOverlay.isNarrow,
  ]);

  useEffect(() => {
    if (
      recordingOverlay.minimized &&
      (recordingPhase !== "recording_live" || isNativeRecordingPaused || isNativeTaskReadyToStart)
    ) {
      recordingOverlay.open();
    }
  }, [
    recordingPhase,
    isNativeRecordingPaused,
    isNativeTaskReadyToStart,
    recordingOverlay.minimized,
  ]);

  useEffect(() => {
    if (recordingPhase !== "uploading_recording" && !isUploadingRecording) {
      return;
    }

    const pipWindow = recordingPipWindowRef.current;
    if (!pipWindow || pipWindow.closed) {
      return;
    }

    const progressPercentage = Math.min(100, Math.max(0, recordingUploadProgress?.percentage ?? 0));
    const progressFill = pipWindow.document.getElementById("recording-pip-upload-progress-fill");
    const status = pipWindow.document.getElementById("recording-pip-upload-status");
    const progress = pipWindow.document.getElementById("recording-pip-upload-progress");

    if (progressFill) {
      progressFill.style.width = `${progressPercentage.toFixed(1)}%`;
    }
    if (status) {
      status.textContent = getUploadStatus(recordingUploadProgress);
    }
    if (progress) {
      progress.textContent = formatUploadProgress(recordingUploadProgress);
    }
    // Confirmation copy can wrap onto more lines than the byte counter.
    resizeRecordingPipWindowToContent();
  }, [isUploadingRecording, recordingPhase, recordingUploadProgress]);

  useEffect(() => {
    const pipWindow = recordingPipWindowRef.current;
    if (!pipWindow || pipWindow.closed) {
      return;
    }

    const timer = pipWindow.document.querySelector(".recording-pip__timer");
    if (timer) {
      timer.textContent =
        isNativeRecordingReadyToStart ||
        (isNativeTaskReadyToStart && recordingPhase !== "recording_live")
          ? "00:00"
          : formatElapsedDuration(liveElapsedSeconds);
    }
  }, [isNativeRecordingReadyToStart, isNativeTaskReadyToStart, liveElapsedSeconds, recordingPhase]);

  useEffect(() => {
    if (
      !isRecordingTest ||
      hasHandledRecordingRecoveryRef.current ||
      !initialRecordingSessionRef.current
    ) {
      return;
    }

    const initialPhase = initialRecordingSessionRef.current.phase;

    if (
      (initialPhase === "recording_live" || initialPhase === "uploading_recording") &&
      !initialRecordingSessionRef.current.recording
    ) {
      hasHandledRecordingRecoveryRef.current = true;
      setRecordingPhase("preflight");
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      setIsNativeRecordingPaused(false);
      setCurrentTesterInstructionIndex(0);
      recordingPausedAtRef.current = null;
      setNativeRecoveryUploadEnabled(false);
      setScreenShareStatus("idle");
      setNativeCaptureConfirmed(false);
      setNativeRecordingBlob(null);
      stopDisplayPreviewStream();
      setMessage(
        "The previous browser recording was interrupted when this page reloaded. Enable screen sharing again, then start a new test recording.",
      );
    }
  }, [isRecordingTest]);

  useEffect(() => {
    isUnmountingRef.current = false;

    return () => {
      isUnmountingRef.current = true;
      nativeStopReasonRef.current = "unmounted";

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore teardown races while navigating away.
        }
      }

      closeRecordingPipWindow();
      cleanupActiveCaptureStreams();
    };
  }, []);

  if (!submission || !questionSet || !activeSubmissionVersion) {
    return (
      <AppShell title="Test session" description="The test you're looking for could not be loaded.">
        <Surface>
          {!revision && `/test/${routeTestRef}` === placeholderTestPath ? (
            <p>
              This link may be out of date. Ask the sender for a new link or{" "}
              <Link to="/earn">browse available tests</Link>.
            </p>
          ) : (
            <p>Try returning to the Earn page and choosing another live submission.</p>
          )}
        </Surface>
      </AppShell>
    );
  }

  const handleGooglePlayClosedTestAction = async () => {
    if (!submission.needsGooglePlayClosedTesters) {
      return;
    }

    if (!currentUser) {
      navigate(
        `/sign-in?returnTo=${encodeURIComponent(`/test/${testRef}${searchParams.size ? `?${searchParams}` : ""}`)}`,
      );
      return;
    }

    if (
      googlePlayClosedTestParticipation?.status === "completed" ||
      (googlePlayClosedTestParticipation?.status === "active" &&
        hasGooglePlayClosedTestCheckInToday)
    ) {
      return;
    }

    const isActiveAttempt = googlePlayClosedTestParticipation?.status === "active";
    setClosedTestAction(isActiveAttempt ? "checking-in" : "joining");
    setClosedTestNotice("");

    try {
      const result = isActiveAttempt
        ? await recordGooglePlayClosedTestCheckIn(submission.id)
        : await startGooglePlayClosedTestParticipation(submission.id);

      setClosedTestNotice(result.message);
    } catch (error) {
      setClosedTestNotice(
        error instanceof Error
          ? error.message
          : "We could not update this Google Play closed test right now.",
      );
    } finally {
      setClosedTestAction(null);
    }
  };

  const submit = async () => {
    if (isSubmitting || isUploadingRecording || isDeletingRecording) return;
    if (isRecordingTest && !uploadedRecording) {
      setMessage("Upload your screen recording before submitting this test.");
      return;
    }

    setIsSubmitting(true);
    setMessage("");

    try {
      const result =
        revision && uploadedRecording
          ? await reviseTestResponse(
              revision.responseId,
              uploadedRecording,
              Math.round((Date.now() - startedAt) / 1000),
              revision.expectedVersionNumber,
            )
          : await completeTest(
              submission.id,
              [],
              Math.round((Date.now() - startedAt) / 1000),
              uploadedRecording,
              questionSet.id,
              activeSubmissionVersion.id,
              feedbackSource,
            );
      setMessage(result.message);
      if (result.ok) {
        if (isRecordingTest) {
          recordingSessionStorageIds.forEach(clearRecordingTestSession);
        }
        navigateAfterSuccessfulSubmit("creditAwarded" in result && result.creditAwarded === true);
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your recording could not be submitted. Try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeReportModal = () => {
    if (isSubmittingReport) {
      return;
    }

    setIsReportModalOpen(false);
    setReportError("");
  };

  const submitReport = async () => {
    if (!currentUser) {
      setReportError("Sign in to report this test.");
      return;
    }

    const trimmedMessage = reportMessage.trim();

    if (reportReason === "other" && !trimmedMessage) {
      setReportError("Tell us what happened before submitting an Other report.");
      return;
    }

    setIsSubmittingReport(true);
    setReportError("");

    try {
      await reportTest(submission.id, reportReason, trimmedMessage);
      setHasSubmittedReport(true);
    } catch (error) {
      setReportError(
        error instanceof Error ? error.message : "We could not submit this report right now.",
      );
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleNativeRecordingPreparation = () => {
    if (!selectedLink) {
      setMessage("Choose the app link you're about to test before continuing.");
      return;
    }

    if (!recordingUploadIdentity) {
      setMessage("Verify your email before starting a recording test.");
      return;
    }

    if (microphoneStatus !== "ready" || !microphoneStreamRef.current) {
      setMessage("Enable your microphone before starting the test.");
      return;
    }

    if (!microphoneTestPassed) {
      setMessage("Test your microphone by speaking out loud before starting the test.");
      return;
    }

    if (screenShareStatus !== "active" || !displayStreamRef.current) {
      setMessage("Enable screen sharing before starting the test.");
      return;
    }

    const activeVideoTrack = displayStreamRef.current.getVideoTracks()[0] ?? null;

    if (!activeVideoTrack || activeVideoTrack.readyState !== "live") {
      setScreenShareStatus("ended");
      setMessage("Screen sharing is no longer active. Enable it again before starting the test.");
      return;
    }

    setPopupBlocked(false);
    setNativeRecoveryUploadEnabled(false);
    setNativeUploadError("");
    setNativeRecordingBlob(null);
    setNativeCaptureConfirmed(false);
    setIsNativeRecordingReadyToStart(true);
    setIsNativeTaskReadyToStart(false);
    setIsNativeRecordingPaused(false);
    setCurrentTesterInstructionIndex(0);
    recordingPausedAtRef.current = null;
    setMessage("");

    const pipWindowPromise = openRecordingPipWindow(true);
    const { launched, openedWindow } = launchSelectedWebsite();

    if (launched) {
      window.setTimeout(() => focusOpenedWebsiteWindow(openedWindow), 150);
      window.setTimeout(() => focusOpenedWebsiteWindow(openedWindow), 500);
      setMessage(
        'Ready to begin. Select "Click here to start" in the floating recorder to view the first task.',
      );
    } else {
      setMessage(
        'Ready to begin. Select "Click here to start" in the floating recorder to view the first task. The website did not open automatically; use the app link above to open it.',
      );
    }

    void pipWindowPromise.then((opened) => {
      if (launched) {
        window.setTimeout(() => focusOpenedWebsiteWindow(openedWindow), 0);
        window.setTimeout(() => focusOpenedWebsiteWindow(openedWindow), 300);
      }

      if (!opened) {
        setIsNativeRecordingReadyToStart(false);
        returnToTestSessionWindow();
        setMessage(
          "The floating recorder did not open. Return to this tab and click Get started again.",
        );
      }
    });
  };

  const handleNativeRecordingStart = async (options?: { focusPip?: boolean }) => {
    if (!selectedLink) {
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage("Choose the app link you're about to test before continuing.");
      return;
    }

    if (!recordingUploadIdentity) {
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage("Verify your email before starting a recording test.");
      return;
    }

    if (microphoneStatus !== "ready" || !microphoneStreamRef.current) {
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage("Enable your microphone before starting the test.");
      return;
    }

    if (!microphoneTestPassed) {
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage("Test your microphone by speaking out loud before starting the test.");
      return;
    }

    if (screenShareStatus !== "active" || !displayStreamRef.current) {
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage("Enable screen sharing before starting the test.");
      return;
    }

    setPopupBlocked(false);
    setNativeRecoveryUploadEnabled(false);
    setNativeUploadError("");
    setNativeRecordingBlob(null);
    setNativeCaptureConfirmed(false);
    setIsNativeRecordingPaused(false);
    setCurrentTesterInstructionIndex(0);
    recordingPausedAtRef.current = null;
    setMessage("");

    try {
      const displayStream = displayStreamRef.current;
      const previewMicrophoneStream = microphoneStreamRef.current;
      const activeVideoTrack = displayStream.getVideoTracks()[0] ?? null;

      if (!activeVideoTrack || activeVideoTrack.readyState !== "live") {
        setScreenShareStatus("ended");
        setIsNativeRecordingReadyToStart(false);
        setIsNativeTaskReadyToStart(false);
        closeRecordingPipWindow();
        returnToTestSessionWindow();
        setMessage("Screen sharing is no longer active. Enable it again before starting the test.");
        return;
      }

      stopMicrophoneMeter();
      const combinedStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...previewMicrophoneStream.getAudioTracks(),
      ]);
      const preferredMimeType = getPreferredMediaRecorderMimeType();
      const recorder = preferredMimeType
        ? new MediaRecorder(combinedStream, { mimeType: preferredMimeType })
        : new MediaRecorder(combinedStream);

      combinedStreamRef.current = combinedStream;
      mediaRecorderRef.current = recorder;
      recordingChunksRef.current = [];
      nativeStopReasonRef.current = "user-finished";
      setLiveRecordingStartedAt(Date.now());
      setNativeRecordingMimeType(recorder.mimeType || preferredMimeType || "video/webm");

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        recordingPausedAtRef.current = null;
        if (isUnmountingRef.current || nativeStopReasonRef.current === "unmounted") {
          recordingChunksRef.current = [];
          setLiveRecordingStartedAt(null);
          cleanupActiveCaptureStreams();
          return;
        }

        setIsNativeRecordingPaused(false);
        setIsNativeTaskReadyToStart(false);
        setCurrentTesterInstructionIndex(0);
        const chunkMimeType = recorder.mimeType || preferredMimeType || "video/webm";
        const finalBlob = new Blob(recordingChunksRef.current, { type: chunkMimeType });
        recordingChunksRef.current = [];
        setLiveRecordingStartedAt(null);
        cleanupActiveCaptureStreams();

        if (finalBlob.size === 0) {
          setRecordingPhase("return_and_submit");
          setNativeRecoveryUploadEnabled(true);
          setScreenShareStatus("ended");
          setNativeCaptureConfirmed(false);
          setNativeUploadError(
            "The browser did not capture a recording. Start again or upload a saved backup file.",
          );
          setMessage(
            "The browser did not capture a recording. Start again or upload a saved backup file.",
          );
          return;
        }

        void finalizeNativeRecording(finalBlob, chunkMimeType);
      };

      activeVideoTrack.onended = () => {
        if (
          mediaRecorderRef.current?.state === "recording" ||
          mediaRecorderRef.current?.state === "paused"
        ) {
          nativeStopReasonRef.current = "share-ended";
          setScreenShareStatus("ended");
          setNativeCaptureConfirmed(false);
          setIsNativeRecordingPaused(false);
          setIsNativeTaskReadyToStart(false);
          setCurrentTesterInstructionIndex(0);
          recordingPausedAtRef.current = null;
          mediaRecorderRef.current.stop();
          return;
        }

        if (displayStreamRef.current === displayStream) {
          displayStreamRef.current = null;
        }

        setScreenShareStatus("ended");
        setNativeCaptureConfirmed(false);
      };

      recorder.start(1000);
      recordingPipFocusTargetRef.current = options?.focusPip
        ? testerInstructionSteps.length > 1
          ? "recording-pip-next"
          : "recording-pip-finish"
        : null;
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      setIsNativeRecordingPaused(false);
      setCurrentTesterInstructionIndex(0);
      recordingPausedAtRef.current = null;
      setRecordingPhase("recording_live");
      setScreenShareStatus("active");
      setNativeCaptureConfirmed(true);
      setMessage("Recording live. Use the floating recorder to finish when you are done.");
    } catch (error) {
      if (mediaRecorderRef.current?.state !== "recording") {
        const previewStream = microphoneStreamRef.current;

        if (previewStream) {
          startMicrophoneMeter(previewStream);
          setMicrophoneStatus("ready");
        } else {
          setMicrophoneStatus("idle");
          setMicrophoneTestPassed(false);
        }
      }

      setScreenShareStatus(displayStreamRef.current ? "active" : "error");
      setNativeCaptureConfirmed(false);
      setIsNativeRecordingReadyToStart(false);
      setIsNativeTaskReadyToStart(false);
      setIsNativeRecordingPaused(false);
      setCurrentTesterInstructionIndex(0);
      recordingPausedAtRef.current = null;
      combinedStreamRef.current = null;
      mediaRecorderRef.current = null;
      setLiveRecordingStartedAt(null);
      setRecordingPhase("preflight");
      closeRecordingPipWindow();
      returnToTestSessionWindow();
      setMessage(getMediaPermissionMessage(error));
    }
  };

  const handleRecordingUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    await uploadManualRecordingFile(file, "");
  };

  const handleDeleteUploadedRecording = async (options?: { returnToTestPage?: boolean }) => {
    if (!uploadedRecording) {
      return;
    }

    if (!recordingUploadIdentity) {
      setMessage("Verify your email before deleting a recording.");
      if (options?.returnToTestPage) {
        returnToTestSessionWindow();
      }
      return;
    }

    if (options?.returnToTestPage) {
      returnToTestSessionWindow();
    }

    setIsDeletingRecording(true);
    setNativeUploadError("");
    setMessage("");
    setRecordingPipDeleteConfirm(false);

    try {
      await deleteRecordingDraft(uploadedRecording, recordingUploadIdentityOptions);
      cleanupActiveCaptureStreams();
      setUploadedRecording(null);
      setNativeRecordingBlob(null);
      setRecordingUploadProgress(null);
      setPendingRecordingUploadPath("");
      setNativeUploadError("");
      setNativeRecoveryUploadEnabled(false);
      setConfirmedRecording(false);
      setRecordingPhase("preflight");
      setLiveRecordingStartedAt(null);
      setLiveElapsedSeconds(0);
      setPopupBlocked(false);
      setScreenShareStatus("idle");
      setNativeCaptureConfirmed(false);
      setAvailableMicrophones([]);
      setSelectedMicrophoneId("");
      setMicrophoneStatus("idle");
      setMicrophoneError("");
      setMicrophoneTestPassed(false);
      setMessage("Recording deleted. Start a new recording when you're ready.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The recording could not be deleted.");
    } finally {
      setIsDeletingRecording(false);
    }
  };

  const showReturnAndSubmit = !isRecordingTest || recordingPhase === "return_and_submit";
  const shouldShowManualRecoveryUpload = nativeRecoveryUploadEnabled && !uploadedRecording;
  const testSessionHeaderCopy =
    !isSharedPublicVisit && !isRecordingTest && isPublicTester
      ? "No sign up required. Open the app, record your feedback, and it will go straight to the app owner."
      : "";
  const testSessionTitle = revision
    ? `Revise feedback for ${submission.productName}`
    : isSharedPublicVisit
      ? sharedCustomMessage || `Congrats! You've been invited to try ${submission.productName}`
      : "";
  const savedRecordingUpload = (
    <details
      className={styles.recoveryUpload}
      open={isRecoveryUploadOpen}
      onToggle={(event) => setIsRecoveryUploadOpen(event.currentTarget.open)}
    >
      <summary className={styles.recoverySummary}>
        <span>Already recorded?</span>
        {isRecoveryUploadOpen ? (
          <ChevronUp size={16} aria-hidden="true" />
        ) : (
          <ChevronDown size={16} aria-hidden="true" />
        )}
      </summary>
      <div className={styles.recoveryBody}>
        <div className="recording-recovery-upload__copy">
          <strong>Already have a saved recording?</strong>
          <small className="helper-text">
            If you downloaded a backup after a failed upload, attach it here and submit without
            recording again.
          </small>
        </div>
        <TextField
          className="recording-recovery-upload__field"
          type="file"
          label="Upload saved recording"
          helpText="Accepted: MP4, MOV, or WEBM up to 1 GB."
          accept={RECORDING_ACCEPT_ATTRIBUTE}
          onChange={handleRecordingUpload}
          disabled={isUploadingRecording}
        />
      </div>
    </details>
  );
  const backToTestsLabel = currentUser ? "Go back" : "Browse tests";
  const shouldShowBackToTests = !isSharedPublicVisit;

  return (
    <AppShell eyebrowLabel={null} hideSiteHeader={isSharedPublicVisit}>
      <div className={`${styles.page} test-layout test-layout--single`}>
        {testSessionTitle || testSessionHeaderCopy ? (
          <div className={`${isSharedPublicVisit ? styles.sharedHeader : ""} test-session__header`}>
            <h1 className={testSessionTitle ? undefined : "ds-sr-only"}>
              {testSessionTitle || "Test session"}
            </h1>
            {testSessionHeaderCopy ? <p>{testSessionHeaderCopy}</p> : null}
            {revision ? (
              <p>Record new feedback. Your previous recordings remain in the history.</p>
            ) : null}
            {revisionActions}
          </div>
        ) : (
          <h1 className="ds-sr-only">Test session</h1>
        )}

        <Surface className={`${styles.sessionSurface} test-questions test-questions--full`}>
          <Card className={styles.introCard}>
            <div className="test-session__intro-card-header">
              <div className="test-session__resource">
                <span className="test-session__label">
                  {accessLinks.length > 1 ? "App links" : "App link"}
                </span>
                {accessLinks.length > 0 ? (
                  <div className="test-session__link-list">
                    {accessLinks.map((link) => (
                      <Link
                        key={link.kind}
                        to={link.normalizedUrl}
                        external
                        target="_blank"
                        rel="noreferrer"
                        className="test-session__link"
                      >
                        <span>{link.displayUrl}</span>
                        <ExternalLink size={16} aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p>No public app links were provided for this test.</p>
                )}
              </div>
              {currentUser ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  className={styles.reportButton}
                  aria-label={hasSubmittedReport ? "Report submitted" : "Report"}
                  onClick={() => {
                    setReportError("");
                    setIsReportModalOpen(true);
                  }}
                  disabled={hasSubmittedReport}
                >
                  <Flag size={16} aria-hidden="true" />
                  <span>{hasSubmittedReport ? "Report submitted" : "Report"}</span>
                </Button>
              ) : null}
            </div>
            <div className={`${styles.testerInstructions} test-session__resource`}>
              <span className="test-session__label">Tester instructions</span>
              <ol className="test-session__instruction-list">
                {testerInstructionSteps.map((instruction, index) => (
                  <li key={`${index}-${instruction}`}>{instruction}</li>
                ))}
              </ol>
            </div>
            {submission.needsGooglePlayClosedTesters ? (
              <div className="google-play-session-panel">
                <div className="google-play-session-panel__copy">
                  <span className="test-session__label">Google Play closed test</span>
                  <strong>Use this Android app for 14 consecutive days.</strong>
                  <p>
                    Join the Google Play closed test, install the app, and check in here once per
                    day.
                  </p>
                  {submission.googlePlayClosedTestInstructions.trim() ? (
                    <p>{submission.googlePlayClosedTestInstructions.trim()}</p>
                  ) : null}
                  {currentUser ? <small>{googlePlayClosedTestProgressLabel}</small> : null}
                </div>
                <div className="google-play-session-panel__actions">
                  <Button
                    type="button"
                    onClick={() => void handleGooglePlayClosedTestAction()}
                    loading={closedTestAction !== null}
                    loadingLabel="Saving..."
                    disabled={
                      googlePlayClosedTestParticipation?.status === "completed" ||
                      (googlePlayClosedTestParticipation?.status === "active" &&
                        hasGooglePlayClosedTestCheckInToday)
                    }
                  >
                    {googlePlayClosedTestActionLabel}
                  </Button>
                  {closedTestNotice ? (
                    <small className="google-play-session-panel__notice">{closedTestNotice}</small>
                  ) : null}
                </div>
              </div>
            ) : null}
          </Card>

          {isRecordingTest ? (
            <>
              {recordingPhase === "preflight" && !isNativeTaskReadyToStart ? (
                <div className="recording-phase-stack">
                  {
                    <Card as="section" className={styles.setupCard}>
                      <ol className={styles.setupSteps} aria-label="Recording setup">
                        <li className={styles.setupStep}>
                          <div className={styles.setupStepBody}>
                            <div className={styles.microphoneSetup}>
                              {availableMicrophones.length > 0 || microphoneStatus === "ready" ? (
                                <div className="recording-microphone-input-row">
                                  {availableMicrophones.length > 0 ? (
                                    <Select
                                      id="recording-microphone-device"
                                      label="Microphone device"
                                      value={selectedMicrophoneId}
                                      aria-describedby="recording-microphone-test-instructions"
                                      onChange={(event) => {
                                        const nextMicrophoneId = event.target.value;
                                        setSelectedMicrophoneId(nextMicrophoneId);
                                        void prepareMicrophonePreview(nextMicrophoneId);
                                      }}
                                      disabled={microphoneStatus === "requesting"}
                                    >
                                      {availableMicrophones.map((microphone) => (
                                        <option
                                          key={microphone.deviceId}
                                          value={microphone.deviceId}
                                        >
                                          {microphone.label}
                                        </option>
                                      ))}
                                    </Select>
                                  ) : null}
                                  {microphoneStatus === "ready" ? (
                                    <div
                                      className={`recording-mic-indicator recording-mic-indicator--active${
                                        microphoneTestPassed
                                          ? " recording-mic-indicator--verified"
                                          : ""
                                      }`}
                                      role="img"
                                      aria-label={
                                        microphoneTestPassed
                                          ? "Microphone test passed"
                                          : "Voice activity level for the selected microphone"
                                      }
                                    >
                                      {!microphoneTestPassed ? (
                                        <MicrophoneBars
                                          meter={microphoneMeter}
                                          active={microphoneStatus === "ready"}
                                        />
                                      ) : null}
                                      {microphoneTestPassed ? (
                                        <CheckCircle2
                                          className="recording-mic-indicator__check"
                                          size={24}
                                          aria-hidden="true"
                                        />
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                              {availableMicrophones.length > 0 || microphoneStatus === "ready" ? (
                                <small
                                  id="recording-microphone-test-instructions"
                                  className="helper-text"
                                >
                                  Test your microphone, say something like "Test... 1 2 3..."
                                </small>
                              ) : null}
                              <span className="ds-sr-only" role="status">
                                {microphoneTestPassed
                                  ? "Microphone test passed. Step 2 is now available."
                                  : ""}
                              </span>
                              {microphoneStatus !== "ready" || microphoneError ? (
                                <div className="recording-microphone-actions">
                                  {microphoneStatus !== "ready" ? (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="compact"
                                      loading={microphoneStatus === "requesting"}
                                      loadingLabel="Checking microphone..."
                                      onClick={() => {
                                        void prepareMicrophonePreview(
                                          selectedMicrophoneId || undefined,
                                        );
                                      }}
                                    >
                                      Enable microphone
                                    </Button>
                                  ) : null}
                                  {microphoneStatus !== "ready" ? (
                                    <div
                                      className="recording-mic-indicator recording-mic-indicator--inactive"
                                      role="img"
                                      aria-label="Microphone activity is inactive until microphone access is enabled"
                                    >
                                      <MicrophoneBars meter={microphoneMeter} active={false} />
                                    </div>
                                  ) : null}
                                  {microphoneError ? (
                                    <Alert tone="danger">{microphoneError}</Alert>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </li>
                        <li
                          className={`${styles.setupStep} ${
                            !microphoneTestPassed ? styles.setupStepPending : ""
                          }`}
                        >
                          <div className={styles.setupStepBody}>
                            <div className="inline-actions">
                              <Button
                                type="button"
                                variant="secondary"
                                size="compact"
                                loading={screenShareStatus === "requesting"}
                                loadingLabel="Waiting for screen share..."
                                onClick={() => {
                                  void prepareScreenSharePreview();
                                }}
                                disabled={!microphoneTestPassed}
                              >
                                Share screen
                              </Button>
                              {screenShareStatus === "active" ? (
                                <div
                                  className="recording-mic-indicator recording-mic-indicator--active recording-mic-indicator--verified"
                                  role="img"
                                  aria-label="Screen sharing active"
                                >
                                  <CheckCircle2
                                    className="recording-mic-indicator__check"
                                    size={24}
                                    aria-hidden="true"
                                  />
                                </div>
                              ) : null}
                            </div>
                            {screenShareStatus === "active" ? null : screenShareStatus ===
                                "error" || screenShareStatus === "ended" ? (
                              <Alert tone="danger">
                                {screenShareStatus === "ended"
                                  ? "Screen sharing stopped. Enable it again before starting."
                                  : "Screen sharing did not start. Try again."}
                              </Alert>
                            ) : (
                              <small className="helper-text">
                                Select "Entire screen" and then click "Share"
                              </small>
                            )}
                          </div>
                        </li>
                        <li
                          className={`${styles.setupStep} ${
                            screenShareStatus !== "active" ? styles.setupStepPending : ""
                          }`}
                        >
                          <div className={styles.setupStepBody}>
                            <strong>Prepare to think out loud</strong>
                            <small className="helper-text">
                              Find a quiet place. Close out any unwanted tabs. And share your honest
                              thoughts. There are no right or wrong answers.
                            </small>
                          </div>
                        </li>
                      </ol>
                    </Card>
                  }

                  <div
                    className={
                      isSharedPublicVisit ? styles.sharedSetupActions : styles.setupActions
                    }
                  >
                    {savedRecordingUpload}

                    <div className="wizard-actions">
                      {shouldShowBackToTests ? (
                        <Button type="button" variant="secondary" onClick={handleBackToEarn}>
                          {backToTestsLabel}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        onClick={handleNativeRecordingPreparation}
                        disabled={!microphoneTestPassed || screenShareStatus !== "active"}
                      >
                        Get started
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {recordingPhase === "recording_live" || isNativeTaskReadyToStart ? (
                <div className="recording-phase-card">
                  <div className="recording-phase-card__copy">
                    <span className="test-session__label">
                      {isNativeTaskReadyToStart
                        ? "Task ready"
                        : isNativeRecordingPaused
                          ? "Recording paused"
                          : "Recording live"}
                    </span>
                    <div
                      className="recording-phase-card__instruction"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      <h2>{isNativeRecordingPaused ? "Recording paused" : testerTaskProgress}</h2>
                      <p>
                        {isNativeRecordingPaused
                          ? "Your recording is paused. Resume when you are ready to continue testing."
                          : activeTesterInstruction}
                      </p>
                    </div>
                    {
                      <div className="recording-phase-card__timer">
                        <strong>
                          {isNativeTaskReadyToStart && recordingPhase !== "recording_live"
                            ? "00:00"
                            : formatElapsedDuration(liveElapsedSeconds)}
                        </strong>
                        <span>elapsed</span>
                      </div>
                    }
                  </div>
                  <div className="recording-phase-card__actions inline-actions">
                    {selectedLink ? (
                      <Link
                        to={selectedLink.normalizedUrl}
                        external
                        target="_blank"
                        rel="noreferrer"
                        className={styles.actionLink}
                      >
                        {selectedProductType === "website"
                          ? "Open website again"
                          : "Open app again"}
                        <ExternalLink size={16} />
                      </Link>
                    ) : null}
                    {
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          void openRecordingPipWindow().then((opened) => {
                            if (!opened) {
                              setMessage(
                                "Your browser did not allow the movable recording control. Keep this Test4Test tab open to control the recording.",
                              );
                            }
                          });
                        }}
                      >
                        Show floating recorder
                      </Button>
                    }
                    <Button
                      type="button"
                      variant={
                        !isNativeTaskReadyToStart &&
                        !isNativeRecordingPaused &&
                        hasNextTesterInstruction
                          ? "secondary"
                          : "primary"
                      }
                      className={
                        !isNativeTaskReadyToStart &&
                        !isNativeRecordingPaused &&
                        hasNextTesterInstruction
                          ? styles.taskFinishButton
                          : undefined
                      }
                      onClick={() => {
                        if (isNativeTaskReadyToStart) {
                          handleNativeTaskStart();
                        } else if (isNativeRecordingPaused) {
                          handleNativeRecordingResume();
                        } else if (hasNextTesterInstruction) {
                          handleNextTesterTask();
                        } else {
                          stopNativeRecording();
                        }
                      }}
                    >
                      {isNativeTaskReadyToStart
                        ? "Start task"
                        : isNativeRecordingPaused
                          ? "Resume recording"
                          : hasNextTesterInstruction
                            ? "Complete task"
                            : "Finish recording"}
                    </Button>
                  </div>
                  {popupBlocked ? (
                    <Alert tone="warning">
                      <span>
                        The website did not open automatically. Use the button above to open it in a
                        new tab.
                      </span>
                    </Alert>
                  ) : null}
                </div>
              ) : null}

              {recordingPhase === "uploading_recording" ? (
                <div className="recording-upload-card">
                  <div className="recording-upload-card__copy">
                    <span className="test-session__label">Uploading recording</span>
                    <h2>Uploading your browser recording</h2>
                    <p>
                      Stay on this page while Test4Test saves the screen recording automatically.
                    </p>
                  </div>
                  <RecordingStatus
                    status={getUploadStatus(recordingUploadProgress)}
                    description={formatUploadProgress(recordingUploadProgress)}
                    progress={Math.min(100, Math.max(0, recordingUploadProgress?.percentage ?? 0))}
                    tone={recordingUploadProgress?.state === "retrying" ? "warning" : "info"}
                  />
                  {savedRecordingUpload}
                  {nativeRecordingBlob ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        downloadRecordingBackup(nativeRecordingBlob, nativeBackupFileName)
                      }
                    >
                      Download backup
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {recordingPhase === "return_and_submit" ? (
                <div className="recording-upload-card">
                  {uploadedRecording ? (
                    <div className="recording-upload-card__uploaded">
                      <h2>RECORDING UPLOADED</h2>
                      <Button
                        type="button"
                        variant="danger"
                        size="compact"
                        loading={isDeletingRecording}
                        loadingLabel="Deleting..."
                        onClick={() => {
                          void handleDeleteUploadedRecording();
                        }}
                        disabled={isDeletingRecording || isUploadingRecording || isSubmitting}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                        Delete and re-record
                      </Button>
                    </div>
                  ) : (
                    <div className="recording-upload-card__copy">
                      <span className="test-session__label">Return and submit</span>
                      <h2>{"Review the recording and submit"}</h2>
                      <p>
                        {
                          "Once the recording is uploaded, final submit unlocks here. If the automatic upload fails, retry it or download a backup copy."
                        }
                      </p>
                    </div>
                  )}

                  {null}

                  {isUploadingRecording && recordingUploadProgress ? (
                    <RecordingStatus
                      status={getUploadStatus(recordingUploadProgress)}
                      description={formatUploadProgress(recordingUploadProgress)}
                      progress={Math.min(100, Math.max(0, recordingUploadProgress.percentage))}
                      tone={recordingUploadProgress.state === "retrying" ? "warning" : "info"}
                    />
                  ) : null}

                  {!uploadedRecording && nativeRecordingBlob ? (
                    <div className="recording-upload-card__actions inline-actions">
                      <Button
                        type="button"
                        loading={isUploadingRecording}
                        loadingLabel="Retrying upload..."
                        onClick={() => {
                          void finalizeNativeRecording(
                            nativeRecordingBlob,
                            nativeRecordingMimeType,
                          );
                        }}
                      >
                        Retry upload
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                          downloadRecordingBackup(nativeRecordingBlob, nativeBackupFileName)
                        }
                      >
                        Download backup
                      </Button>
                      <Button type="button" variant="quiet" onClick={resetBrowserRecordingFlow}>
                        Start a new recording
                      </Button>
                    </div>
                  ) : null}

                  {shouldShowManualRecoveryUpload ? (
                    <>
                      <TextField
                        className="recording-upload-card__field"
                        type="file"
                        label="Upload a saved backup file"
                        helpText="Use this only if you already saved a local backup recording."
                        accept={RECORDING_ACCEPT_ATTRIBUTE}
                        onChange={handleRecordingUpload}
                        disabled={isUploadingRecording}
                      />
                      {!nativeRecordingBlob ? (
                        <div className="recording-upload-card__actions inline-actions">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={resetBrowserRecordingFlow}
                          >
                            Start a new recording
                          </Button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {showReturnAndSubmit ? (
            <>
              {message ? (
                <Alert tone={nativeUploadError ? "danger" : "info"}>{message}</Alert>
              ) : null}

              <div className="wizard-actions wizard-actions--sticky test-session__footer">
                {shouldShowBackToTests ? (
                  <Button type="button" variant="secondary" onClick={handleBackToEarn}>
                    {backToTestsLabel}
                  </Button>
                ) : null}
                <div className="inline-actions">
                  <Button
                    type="button"
                    loading={isSubmitting}
                    loadingLabel="Submitting test..."
                    onClick={() => void submit()}
                    disabled={submitDisabled}
                  >
                    {revision ? "Submit revised recording" : "Submit test"}
                  </Button>
                </div>
              </div>
            </>
          ) : message ? (
            <Alert tone="warning">{message}</Alert>
          ) : null}
        </Surface>
      </div>

      <aside
        className={`${styles.recorderOverlay} ${recordingOverlay.dockLeft ? styles.recorderDockLeft : ""}`}
        hidden={!recordingOverlay.isOpen || recordingOverlay.minimized}
        aria-label="Floating recorder"
      >
        {recordingOverlay.isNarrow ? (
          <div className={styles.recorderToolbar}>
            <IconButton
              label={
                recordingOverlay.dockLeft
                  ? "Move recorder to right edge"
                  : "Move recorder to left edge"
              }
              onClick={recordingOverlay.dock}
            >
              <MoveHorizontal aria-hidden="true" />
            </IconButton>
            {recordingPhase === "recording_live" &&
            !isNativeRecordingPaused &&
            !isNativeTaskReadyToStart ? (
              <span ref={recordingOverlay.minimizeRef}>
                <IconButton label="Minimize recording controls" onClick={recordingOverlay.minimize}>
                  <Minus aria-hidden="true" />
                </IconButton>
              </span>
            ) : null}
          </div>
        ) : null}
        <iframe
          ref={recordingOverlay.frameRef}
          title="Floating recording controls"
          className={styles.recorderFrame}
        />
      </aside>
      {recordingOverlay.isOpen && recordingOverlay.minimized && recordingOverlay.isNarrow ? (
        <>
          <span ref={recordingOverlay.dotRef}>
            <IconButton
              className={`${styles.recorderDot} ${recordingOverlay.dockLeft ? styles.recorderDockLeft : ""}`}
              // ds-exception: responsive-recording-overlay — pointer coordinates clamped to the viewport.
              style={
                recordingOverlay.position
                  ? {
                      left: recordingOverlay.position.x,
                      top: recordingOverlay.position.y,
                      right: "auto",
                      bottom: "auto",
                    }
                  : undefined
              }
              label="Recording in progress. Open recording controls"
              aria-describedby="recording-dot-help"
              onClick={recordingOverlay.restore}
              {...recordingOverlay.pointerHandlers}
            >
              <span className={styles.recorderDotIndicator} aria-hidden="true" />
            </IconButton>
          </span>
          <span id="recording-dot-help" className="ds-sr-only">
            Drag or use arrow keys to move the recording dot. Tap or press Enter to open recording
            controls.
          </span>
          <span className="ds-sr-only" role="status">
            Recording continues with controls minimized.
          </span>
        </>
      ) : null}
      <Dialog
        className={styles.reportDialog}
        open={isReportModalOpen}
        onOpenChange={(open) => {
          if (!open) closeReportModal();
        }}
        title={hasSubmittedReport ? "Report submitted" : <>Report {submission.productName}</>}
        description={
          hasSubmittedReport
            ? "Thanks for submitting a report. We will investigate the issue and you'll receive a free credit for flagging this down.."
            : "Tell us what went wrong. We will review the app before asking you to test it."
        }
        footer={
          hasSubmittedReport ? (
            <div className="inline-actions inline-actions--compact">
              <Button type="button" variant="secondary" onClick={closeReportModal}>
                Close
              </Button>
              <Button type="button" onClick={() => navigate("/earn")}>
                Back to Earn
              </Button>
            </div>
          ) : (
            <div className="inline-actions inline-actions--compact">
              <Button
                type="button"
                variant="secondary"
                onClick={closeReportModal}
                disabled={isSubmittingReport}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void submitReport()}
                loading={isSubmittingReport}
                loadingLabel="Sending report..."
              >
                Submit report
              </Button>
            </div>
          )
        }
      >
        {hasSubmittedReport ? (
          <Alert tone="success" title="Your report is with the review team" />
        ) : (
          <Stack gap="md">
            <fieldset className={styles.choiceFieldset} role="radiogroup">
              <legend className={styles.questionLegend}>Report reason</legend>
              <div className="test-report-modal__reasons">
                {reportReasons.map((reason) => (
                  <Radio
                    key={reason.value}
                    className={styles.choiceOption}
                    name="test-report-reason"
                    checked={reportReason === reason.value}
                    onChange={() => {
                      setReportReason(reason.value);
                      setReportError("");
                    }}
                    label={reason.label}
                  />
                ))}
              </div>
            </fieldset>

            {reportReason === "other" ? (
              <Textarea
                label="What happened?"
                rows={4}
                maxLength={REPORT_MESSAGE_LIMIT}
                value={reportMessage}
                onChange={(event) => {
                  setReportMessage(event.target.value);
                  setReportError("");
                }}
                placeholder="Share the issue so support knows what to review."
                helpText={reportMessage.length + " / " + REPORT_MESSAGE_LIMIT + " characters"}
                autoFocus
              />
            ) : null}

            {reportError ? <Alert tone="danger">{reportError}</Alert> : null}
          </Stack>
        )}
      </Dialog>
    </AppShell>
  );
}
