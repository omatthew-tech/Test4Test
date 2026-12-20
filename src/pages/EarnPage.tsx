import { canReviseFeedback } from "../lib/starRatings";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { earnTestHref } from "../lib/feedbackSource";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Globe2,
  Info,
  PencilLine,
  Share2,
  X,
} from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Dialog,
  EarnTestCard,
  type EarnTestCardBadge,
  IconButton,
  LoadingIndicator,
  Progress,
  Surface,
  Toast,
  Tooltip,
} from "@test4test/design-system";
import { EditSubmissionModal } from "../components/EditSubmissionModal";
import { FounderWelcomeTour } from "./FounderWelcomeTour";
import {
  saveFounderWelcome,
  saveTestAccountWelcomeReplay,
  type FounderWelcomeOutcome,
  type FounderWelcomeStatus,
  type TestAccountWelcomeReplay,
} from "../lib/founderWelcome";
import {
  readFounderWelcomeFixture,
  saveFounderWelcomeFixture,
} from "../testing/founderWelcomeFixture";
import { AppShell } from "../components/Layout";
import { useAppState } from "../context/AppStateContext";
import { isDesktopEarnDevice } from "../lib/earnDevice";
import { recordEarnExposure } from "../lib/earnExperiment";
import {
  EARN_CREDIT_CELEBRATION_COPY,
  EarnPlacementSnapshot,
  parseEarnCreditCelebrationState,
  saveEarnPlacementSnapshot,
} from "../lib/earnPlacementCelebration";
import { loadEarnSubmissionReputations } from "../lib/earnReputation";
import {
  loadEarnPlatformPreferences,
  saveEarnPlatformPreferences,
} from "../lib/earnPlatformPreferences";
import { loadEarnVisibilitySubmission, loadEarnVisibilitySummary } from "../lib/earnVisibility";
import { normalizeProductTypes, PRODUCT_TYPE_ORDER, productTypesBadges } from "../lib/format";
import { getAvailableSubmissions } from "../lib/selectors";
import { loadSubmittedFeedbackCards } from "../lib/submittedFeedback";
import { loadMySubmissionReportStatuses } from "../lib/testReports";
import { loadTestResponseDraftProgress } from "../lib/testResponseDrafts";
import { devicesToProductTypes, productTypesToDevices } from "../lib/testerSignup";
import {
  EarnSubmissionCard,
  EarnSubmissionReputation,
  EarnVisibilitySummary,
  ProductType,
  Submission,
  SubmissionDraft,
  SubmittedFeedbackCard,
  TesterEarnAccessSummary,
} from "../types";
import styles from "./EarnPage.module.css";

const EARN_PLATFORM_FILTER_STORAGE_PREFIX = "test4test:earn-platform-filter:";
const EARN_PLATFORM_CONFIRMATION_STORAGE_PREFIX = "test4test:earn-platform-filter-confirmed:";
const productTypeSet = new Set<ProductType>(PRODUCT_TYPE_ORDER);

function compareEarnSubmissionsByMode(first: Submission, second: Submission, sortMode: string) {
  if (sortMode === "newest") {
    return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
  }

  if (sortMode === "shortest") {
    if (first.estimatedMinutes !== second.estimatedMinutes) {
      return first.estimatedMinutes - second.estimatedMinutes;
    }

    return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
  }

  if (first.responseCount !== second.responseCount) {
    return first.responseCount - second.responseCount;
  }

  return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
}

function userIsInGooglePlayClosedTestPool(submissions: Submission[], userId: string | null) {
  if (!userId) {
    return false;
  }

  return submissions.some(
    (submission) =>
      submission.userId === userId &&
      submission.status === "live" &&
      submission.isOpenForMoreTests &&
      submission.needsGooglePlayClosedTesters,
  );
}

function getGooglePlayClosedTestPoolUserIds(submissions: Submission[]) {
  return new Set(
    submissions
      .filter(
        (submission) =>
          submission.status === "live" &&
          submission.isOpenForMoreTests &&
          submission.needsGooglePlayClosedTesters,
      )
      .map((submission) => submission.userId)
      .filter((userId): userId is string => Boolean(userId)),
  );
}

function compareEarnSubmissions(
  first: Submission,
  second: Submission,
  sortMode: string,
  firstReputation: EarnSubmissionReputation | null | undefined,
  secondReputation: EarnSubmissionReputation | null | undefined,
) {
  if (first.promoted !== second.promoted) {
    return first.promoted ? -1 : 1;
  }

  if (sortMode !== "recommended") {
    return compareEarnSubmissionsByMode(first, second, sortMode);
  }

  const firstCreditBalance = firstReputation?.ownerCreditBalance ?? 0;
  const secondCreditBalance = secondReputation?.ownerCreditBalance ?? 0;

  if (firstCreditBalance !== secondCreditBalance) {
    return secondCreditBalance - firstCreditBalance;
  }

  const firstTestBackRate =
    firstReputation?.ownerHasCompletedTest === false
      ? 0
      : (firstReputation?.ownerTestBackRatePercent ?? 0);
  const secondTestBackRate =
    secondReputation?.ownerHasCompletedTest === false
      ? 0
      : (secondReputation?.ownerTestBackRatePercent ?? 0);

  if (firstTestBackRate !== secondTestBackRate) {
    return secondTestBackRate - firstTestBackRate;
  }

  const firstSatisfactionRate =
    firstReputation?.ownerHasCompletedTest === false
      ? 0
      : (firstReputation?.ownerSatisfactionRatePercent ?? 0);
  const secondSatisfactionRate =
    secondReputation?.ownerHasCompletedTest === false
      ? 0
      : (secondReputation?.ownerSatisfactionRatePercent ?? 0);

  if (firstSatisfactionRate !== secondSatisfactionRate) {
    return secondSatisfactionRate - firstSatisfactionRate;
  }

  return compareEarnSubmissionsByMode(first, second, sortMode);
}

function earnPlatformLabel(productType: ProductType) {
  switch (productType) {
    case "ios":
      return "iOS";
    case "android":
      return "Android";
    default:
      return "Websites";
  }
}

function getEarnPlatformFilterStorageKey(userId: string) {
  return `${EARN_PLATFORM_FILTER_STORAGE_PREFIX}${userId}`;
}

function getEarnPlatformConfirmationStorageKey(userId: string) {
  return `${EARN_PLATFORM_CONFIRMATION_STORAGE_PREFIX}${userId}`;
}

function parseStoredProductTypes(value: string | null) {
  if (value === null) {
    return null;
  }

  try {
    const parsed = JSON.parse(value) as unknown;

    if (
      !Array.isArray(parsed) ||
      parsed.some((item) => typeof item !== "string" || !productTypeSet.has(item as ProductType))
    ) {
      return null;
    }

    return normalizeProductTypes(parsed as ProductType[]);
  } catch {
    return null;
  }
}

function readStoredProductTypes(userId: string) {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return parseStoredProductTypes(
      window.localStorage.getItem(getEarnPlatformFilterStorageKey(userId)),
    );
  } catch {
    return null;
  }
}

function saveStoredProductTypes(userId: string, productTypes: ProductType[]) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      getEarnPlatformFilterStorageKey(userId),
      JSON.stringify(normalizeProductTypes(productTypes)),
    );
  } catch {
    // Ignore storage failures so filtering still works in-memory.
  }
}

function readStoredPlatformConfirmation(userId: string) {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(getEarnPlatformConfirmationStorageKey(userId)) === "true";
  } catch {
    return false;
  }
}

function saveStoredPlatformConfirmation(userId: string) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(getEarnPlatformConfirmationStorageKey(userId), "true");
  } catch {
    // Ignore storage failures so the modal can still close for this session.
  }
}

function getDefaultSelectedProductTypes(submissions: Submission[], userId: string | null) {
  if (!userId) {
    return [...PRODUCT_TYPE_ORDER];
  }

  const ownedSubmittedProductTypes = normalizeProductTypes(
    submissions.flatMap((submission) =>
      submission.userId === userId ? submission.productTypes : [],
    ),
  );

  return ownedSubmittedProductTypes.length > 0
    ? normalizeProductTypes(["website", ...ownedSubmittedProductTypes])
    : [...PRODUCT_TYPE_ORDER];
}

function userPrefersReducedMotion() {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function canReviseSubmittedFeedback(card: SubmittedFeedbackCard) {
  return canReviseFeedback(card);
}

export function EarnPage() {
  const { currentUser } = useAppState();

  // A different account starts a new visit before any requests use its filters.
  return <EarnPageContent key={currentUser?.id ?? "guest"} />;
}

function EarnPageContent() {
  const {
    state,
    currentUser,
    isConfigured,
    listEarnSubmissions,
    activateEarnSubmission,
    updateSubmissionDetails,
    updateTesterProfile,
    getTesterEarnAccessSummary,
  } = useAppState();
  const isTester = currentUser?.accountType === "tester";
  const designSystemFixturesEnabled =
    import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1";
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const welcomeFixtureMode = designSystemFixturesEnabled
    ? searchParams.get("ds-earn-welcome")
    : null;
  const tourFixtureMode = designSystemFixturesEnabled
    ? searchParams.get("ds-founder-welcome")
    : null;
  const experimentFixtureVariant =
    designSystemFixturesEnabled && searchParams.get("ds-earn-variant") === "B" ? "B" : "A";
  const searchParamsKey = searchParams.toString();
  const editSubmissionId = searchParams.get("edit")?.trim() ?? "";
  const reciprocalRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const privatePlacementRowRef = useRef<HTMLDivElement | null>(null);
  const earnPageRef = useRef<HTMLDivElement | null>(null);
  const [defaultToWebsites] = useState(() => isDesktopEarnDevice());
  const [selectedProductTypes, setSelectedProductTypes] = useState<ProductType[]>(() => {
    if (defaultToWebsites) return ["website"];

    if (!currentUser) {
      return getDefaultSelectedProductTypes(state.submissions, null);
    }
    if (currentUser.accountType === "tester" && currentUser.testerProfile) {
      return devicesToProductTypes(currentUser.testerProfile.devices);
    }

    const storedProductTypes = readStoredProductTypes(currentUser.id);

    return storedProductTypes ?? getDefaultSelectedProductTypes(state.submissions, currentUser.id);
  });
  const [pendingProductTypes, setPendingProductTypes] =
    useState<ProductType[]>(selectedProductTypes);
  const [isPlatformModalOpen, setIsPlatformModalOpen] = useState(false);
  const [welcomeTourStatus, setWelcomeTourStatus] = useState<FounderWelcomeStatus | null>(null);
  const [accountPreferencesReady, setAccountPreferencesReady] = useState(!isConfigured);
  const [accountPreferencesError, setAccountPreferencesError] = useState("");
  const [preferencesRetry, setPreferencesRetry] = useState(0);
  const welcomeFinished = useRef(false);
  const welcomeReplay = useRef<TestAccountWelcomeReplay | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A direct Edit action takes priority. Resume Earn setup when the editor closes.
  const showEarnSetup = !editSubmissionId && accountPreferencesReady;
  const isWelcomeTourOpen =
    currentUser?.accountType === "founder" && welcomeTourStatus === "pending";
  const onboardingObscuresPage =
    isWelcomeTourOpen ||
    isPlatformModalOpen ||
    (currentUser?.accountType === "founder" && !accountPreferencesReady);
  const [isSavingPlatformPreferences, setIsSavingPlatformPreferences] = useState(false);
  const [platformSaveError, setPlatformSaveError] = useState("");
  const platformSelectionVersion = useRef(0);
  const platformSaveInFlight = useRef(false);
  const [areFiltersOpen, setAreFiltersOpen] = useState(false);
  const [suppressedPlatformHoverType, setSuppressedPlatformHoverType] =
    useState<ProductType | null>(null);
  const [reputationBySubmissionId, setReputationBySubmissionId] = useState<
    Record<string, EarnSubmissionReputation>
  >({});
  const [serverEarnSubmissions, setServerEarnSubmissions] = useState<Submission[] | null>(null);
  const [isLoadingServerEarnSubmissions, setIsLoadingServerEarnSubmissions] = useState(false);
  const [serverEarnError, setServerEarnError] = useState("");
  const [testerAccessSummary, setTesterAccessSummary] = useState<TesterEarnAccessSummary | null>(
    null,
  );
  const [isLoadingTesterAccess, setIsLoadingTesterAccess] = useState(false);
  const [testerAccessError, setTesterAccessError] = useState("");
  const [draftProgressBySubmissionId, setDraftProgressBySubmissionId] = useState<
    Record<string, boolean>
  >({});
  const [hiddenReportedSubmissionIds, setHiddenReportedSubmissionIds] = useState<string[]>([]);
  const [visibilitySummary, setVisibilitySummary] = useState<EarnVisibilitySummary | null>(null);
  const [visibilitySubmission, setVisibilitySubmission] = useState<Submission | null>(null);
  const [visibilityError, setVisibilityError] = useState("");
  const [welcomeDismissedForUserId, setWelcomeDismissedForUserId] = useState<string | null>(null);
  const [revisionTargetResponseId, setRevisionTargetResponseId] = useState<string | null>(null);
  const [revisionTargetError, setRevisionTargetError] = useState("");
  const [isLoadingRevisionTarget, setIsLoadingRevisionTarget] = useState(false);
  const [editingVisibilitySubmissionId, setEditingVisibilitySubmissionId] = useState<string | null>(
    null,
  );
  const [deepLinkSubmission, setDeepLinkSubmission] = useState<Submission | null>(null);
  const [editLinkError, setEditLinkError] = useState("");
  const [creditCelebration, setCreditCelebration] = useState(() =>
    parseEarnCreditCelebrationState(location.state),
  );
  const completedRankAnimationRef = useRef<typeof creditCelebration>(null);
  const [showCreditToast, setShowCreditToast] = useState(Boolean(creditCelebration));
  const [earnTestToastMessage, setEarnTestToastMessage] = useState("");
  const available = useMemo(() => getAvailableSubmissions(state), [state]);

  const defaultSelectedProductTypes = useMemo(
    () => getDefaultSelectedProductTypes(state.submissions, currentUser?.id ?? null),
    [currentUser?.id, state.submissions],
  );
  const defaultSelectedProductTypesKey = defaultSelectedProductTypes.join("|");
  const selectedProductTypesKey = selectedProductTypes.join("|");
  const isGooglePlayClosedTestPool = useMemo(
    () => userIsInGooglePlayClosedTestPool(state.submissions, currentUser?.id ?? null),
    [currentUser?.id, state.submissions],
  );
  const googlePlayClosedTestPoolUserIds = useMemo(
    () => getGooglePlayClosedTestPoolUserIds(state.submissions),
    [state.submissions],
  );
  const ownedSubmissions = useMemo(() => {
    if (!currentUser) return [];

    return state.submissions
      .filter((submission) => submission.userId === currentUser.id)
      .sort((first, second) => {
        if (first.isOpenForMoreTests !== second.isOpenForMoreTests) {
          return first.isOpenForMoreTests ? -1 : 1;
        }

        return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
      });
  }, [currentUser, state.submissions]);
  const activeEarnSubmissionId =
    visibilitySummary?.submissionId ??
    ownedSubmissions.find(
      (submission) => submission.status === "live" && submission.isOpenForMoreTests,
    )?.id ??
    null;
  const editingVisibilitySubmission = useMemo(
    () =>
      editingVisibilitySubmissionId
        ? (state.submissions.find(
            (submission) => submission.id === editingVisibilitySubmissionId,
          ) ??
          (visibilitySubmission?.id === editingVisibilitySubmissionId
            ? visibilitySubmission
            : deepLinkSubmission?.id === editingVisibilitySubmissionId
              ? deepLinkSubmission
              : null))
        : null,
    [deepLinkSubmission, editingVisibilitySubmissionId, state.submissions, visibilitySubmission],
  );
  const stateVisibilitySubmission = useMemo(
    () =>
      visibilitySummary?.submissionId
        ? (state.submissions.find(
            (submission) => submission.id === visibilitySummary.submissionId,
          ) ?? null)
        : null,
    [state.submissions, visibilitySummary?.submissionId],
  );
  useEffect(() => {
    let cancelled = false;

    if (!isTester) {
      setTesterAccessSummary(null);
      setTesterAccessError("");
      setIsLoadingTesterAccess(false);
      return undefined;
    }

    setIsLoadingTesterAccess(true);
    void getTesterEarnAccessSummary()
      .then((summary) => {
        if (cancelled) return;
        setTesterAccessSummary(summary);
        setTesterAccessError("");
      })
      .catch((error) => {
        if (cancelled) return;
        setTesterAccessError(
          error instanceof Error
            ? error.message
            : "We could not load your paid-test progress right now.",
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTesterAccess(false);
      });

    return () => {
      cancelled = true;
    };
  }, [getTesterEarnAccessSummary, isTester]);

  useEffect(() => {
    if (!editSubmissionId) {
      return undefined;
    }

    if (!currentUser) {
      const returnTo = `/earn${searchParamsKey ? `?${searchParamsKey}` : ""}`;
      navigate(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`, { replace: true });
      return undefined;
    }

    let cancelled = false;
    const clearInvalidEditLink = () => {
      if (cancelled) return;

      setEditLinkError("That app could not be found or you no longer have access to edit it.");
      setEditingVisibilitySubmissionId(null);
      setDeepLinkSubmission(null);
      const nextSearchParams = new URLSearchParams(searchParamsKey);
      nextSearchParams.delete("edit");
      setSearchParams(nextSearchParams, { replace: true });
    };
    const openOwnedSubmission = (submission: Submission | null) => {
      if (!submission || submission.userId !== currentUser.id) {
        clearInvalidEditLink();
        return;
      }

      if (cancelled) return;
      setEditLinkError("");
      setDeepLinkSubmission(submission);
      setEditingVisibilitySubmissionId(submission.id);
    };
    const loadedSubmission = state.submissions.find(
      (submission) => submission.id === editSubmissionId,
    );

    if (loadedSubmission) {
      openOwnedSubmission(loadedSubmission);
      return () => {
        cancelled = true;
      };
    }

    if (!isConfigured) {
      clearInvalidEditLink();
      return () => {
        cancelled = true;
      };
    }

    void loadEarnVisibilitySubmission(editSubmissionId)
      .then(openOwnedSubmission)
      .catch(clearInvalidEditLink);

    return () => {
      cancelled = true;
    };
  }, [
    currentUser,
    editSubmissionId,
    isConfigured,
    navigate,
    searchParamsKey,
    setSearchParams,
    state.submissions,
  ]);
  useEffect(() => {
    const nextCelebration = parseEarnCreditCelebrationState(location.state);

    if (nextCelebration) {
      setCreditCelebration(nextCelebration);
    }
  }, [location.key, location.state]);

  useEffect(() => {
    if (!creditCelebration) {
      return undefined;
    }

    setShowCreditToast(true);

    const toastTimer = window.setTimeout(() => {
      setShowCreditToast(false);
      setCreditCelebration(null);
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }, 5200);

    return () => {
      window.clearTimeout(toastTimer);
    };
  }, [creditCelebration, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!earnTestToastMessage) return undefined;

    const toastTimer = window.setTimeout(() => setEarnTestToastMessage(""), 5200);
    return () => window.clearTimeout(toastTimer);
  }, [earnTestToastMessage]);

  useEffect(() => {
    let isCancelled = false;

    if (currentUser && !isTester && welcomeFixtureMode) {
      const hasCompletedTest = welcomeFixtureMode === "completed";
      const listingLocked = experimentFixtureVariant === "B" && !hasCompletedTest;
      setVisibilitySummary({
        experimentKey: "earn_activation_v1",
        experimentVariant: experimentFixtureVariant,
        listingLocked,
        submissionId: "submission-palette",
        productName: "Palette Pilot",
        hasCompletedTest,
        rank: listingLocked ? null : hasCompletedTest ? 1 : 3,
        rankAfterOneCredit: hasCompletedTest || listingLocked ? null : 1,
        rankedSubmissionCount: listingLocked ? 2 : 3,
        wouldRank: hasCompletedTest ? 1 : 3,
        wouldRankedSubmissionCount: 3,
        tokenBalance: hasCompletedTest ? 1 : 0,
        testBackRatePercent: 100,
        satisfactionRatePercent: 100,
      });
      setVisibilityError("");
      return undefined;
    }

    if (!currentUser || !isConfigured || isTester) {
      setVisibilitySummary(null);
      setVisibilityError("");
      return undefined;
    }

    const loadSummary = async () => {
      try {
        const summary = await loadEarnVisibilitySummary();

        if (isCancelled) {
          return;
        }

        setVisibilitySummary(summary);
        setVisibilityError("");
      } catch (error) {
        if (isCancelled) {
          return;
        }

        console.error(error);
        setVisibilitySummary(null);
        setVisibilityError(
          error instanceof Error
            ? error.message
            : "We could not load your Earn visibility summary right now.",
        );
      }
    };

    void loadSummary();

    return () => {
      isCancelled = true;
    };
  }, [currentUser, isConfigured, isTester, welcomeFixtureMode, experimentFixtureVariant]);

  useEffect(() => {
    const key = visibilitySummary?.experimentKey;
    const variant = visibilitySummary?.experimentVariant;
    const userId = currentUser?.id;
    if (
      !key ||
      !variant ||
      !userId ||
      !visibilitySummary?.submissionId ||
      visibilitySummary.hasCompletedTest ||
      !isConfigured ||
      designSystemFixturesEnabled ||
      onboardingObscuresPage
    )
      return;
    let cancelled = false;
    let recorded = false;
    let inFlight = false;
    let retry: number | undefined;
    const record = async () => {
      const panel = earnPageRef.current?.querySelector<HTMLElement>(".earn-visibility");
      if (cancelled || recorded || inFlight || document.visibilityState !== "visible" || !panel)
        return;
      const rect = panel.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) return;
      inFlight = true;
      try {
        recorded = await recordEarnExposure(userId, key, variant);
      } catch {
        /* Retry without blocking the experience or changing the assigned variant. */
      } finally {
        inFlight = false;
        if (!cancelled && !recorded) retry = window.setTimeout(() => void record(), 15000);
      }
    };
    const observe = () => void record();
    observe();
    document.addEventListener("visibilitychange", observe);
    window.addEventListener("scroll", observe, { passive: true });
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", observe);
      window.removeEventListener("scroll", observe);
    };
  }, [
    currentUser?.id,
    visibilitySummary,
    isConfigured,
    designSystemFixturesEnabled,
    onboardingObscuresPage,
  ]);

  useEffect(() => {
    let isCancelled = false;
    const submissionId = visibilitySummary?.submissionId;

    if (!currentUser || !isConfigured || !submissionId || isTester) {
      setVisibilitySubmission(null);
      return undefined;
    }

    if (stateVisibilitySubmission) {
      setVisibilitySubmission(stateVisibilitySubmission);
      return undefined;
    }

    const loadVisibilitySubmissionDetails = async () => {
      try {
        const submission = await loadEarnVisibilitySubmission(submissionId);

        if (isCancelled) {
          return;
        }

        setVisibilitySubmission(submission);
      } catch (error) {
        if (!isCancelled) {
          console.error(error);
          setVisibilitySubmission(stateVisibilitySubmission);
        }
      }
    };

    void loadVisibilitySubmissionDetails();

    return () => {
      isCancelled = true;
    };
  }, [
    currentUser?.id,
    isConfigured,
    isTester,
    stateVisibilitySubmission,
    visibilitySummary?.submissionId,
  ]);

  useEffect(() => {
    let isCancelled = false;

    if (
      !currentUser ||
      !isConfigured ||
      isTester ||
      !visibilitySummary ||
      visibilitySummary.satisfactionRatePercent >= 100
    ) {
      setRevisionTargetResponseId(null);
      setRevisionTargetError("");
      setIsLoadingRevisionTarget(false);
      return undefined;
    }

    const loadRevisionTarget = async () => {
      setRevisionTargetResponseId(null);
      setRevisionTargetError("");
      setIsLoadingRevisionTarget(true);

      try {
        const submittedFeedbackCards = await loadSubmittedFeedbackCards();
        const revisionTarget = submittedFeedbackCards.find(canReviseSubmittedFeedback);

        if (isCancelled) {
          return;
        }

        setRevisionTargetResponseId(revisionTarget?.responseId ?? null);
        setRevisionTargetError("");
      } catch (error) {
        if (isCancelled) {
          return;
        }

        console.error(error);
        setRevisionTargetResponseId(null);
        setRevisionTargetError(
          error instanceof Error
            ? error.message
            : "We could not find a review to revise right now.",
        );
      } finally {
        if (!isCancelled) {
          setIsLoadingRevisionTarget(false);
        }
      }
    };

    void loadRevisionTarget();

    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, isConfigured, isTester, visibilitySummary?.satisfactionRatePercent]);

  useEffect(() => {
    if (currentUser?.accountType === "pending") {
      setIsPlatformModalOpen(false);
      setAccountPreferencesReady(false);
      return;
    }
    if (!currentUser) {
      if (!defaultToWebsites) {
        setSelectedProductTypes(defaultSelectedProductTypes);
        setPendingProductTypes(defaultSelectedProductTypes);
      }
      setIsPlatformModalOpen(false);
      setAccountPreferencesReady(true);
      return;
    }

    if (currentUser.accountType === "tester" && currentUser.testerProfile) {
      if (!defaultToWebsites) {
        const nextProductTypes = devicesToProductTypes(currentUser.testerProfile.devices);
        setSelectedProductTypes(nextProductTypes);
        setPendingProductTypes(nextProductTypes);
      }
      setIsPlatformModalOpen(false);
      setAccountPreferencesReady(true);
      return;
    }

    if (platformSaveInFlight.current) return;

    const storedProductTypes = readStoredProductTypes(currentUser.id);
    const isConfirmed = readStoredPlatformConfirmation(currentUser.id);
    const nextSelectedProductTypes = storedProductTypes ?? defaultSelectedProductTypes;

    if (!defaultToWebsites) {
      setSelectedProductTypes(nextSelectedProductTypes);
      setPendingProductTypes(nextSelectedProductTypes);
    }
    setPlatformSaveError("");
    setIsPlatformModalOpen(!isConfigured && !isConfirmed);

    if (!isConfigured) {
      if (designSystemFixturesEnabled && !welcomeFinished.current) {
        setWelcomeTourStatus(readFounderWelcomeFixture(currentUser.id, tourFixtureMode));
      }
      setAccountPreferencesReady(true);
      return;
    }

    let cancelled = false;
    const version = platformSelectionVersion.current;
    const userId = currentUser.id;
    void loadEarnPlatformPreferences(userId)
      .then(async (preferences) => {
        if (cancelled) return;
        welcomeReplay.current = preferences.welcomeReplay ?? null;
        if (!welcomeFinished.current) {
          setWelcomeTourStatus(welcomeReplay.current?.welcomeStatus ?? preferences.welcomeStatus);
        }
        setAccountPreferencesError("");
        setAccountPreferencesReady(true);
        if (version !== platformSelectionVersion.current) return;

        const next = preferences.productTypes ?? nextSelectedProductTypes;
        // Desktop filters belong to this visit. Only explicit edits change them;
        // account hydration still caches/migrates the original saved preferences.
        if (!defaultToWebsites) {
          setSelectedProductTypes(next);
          setPendingProductTypes(next);
        }
        setIsPlatformModalOpen(
          welcomeReplay.current?.platformPending ?? (!preferences.confirmed && !isConfirmed),
        );

        if (preferences.confirmed) {
          saveStoredProductTypes(userId, next);
          saveStoredPlatformConfirmation(userId);
        } else if (isConfirmed) {
          // Carry confirmations made before account persistence forward without prompting again.
          await saveEarnPlatformPreferences(userId, next).catch(console.error);
        }
      })
      .catch((error: unknown) => {
        // An unavailable account check must not re-prompt someone who already saved.
        if (!cancelled) {
          console.error(error);
          setAccountPreferencesReady(false);
          setAccountPreferencesError(
            "We could not load your welcome and platform preferences. Please try again.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentUser?.accountType,
    currentUser?.id,
    currentUser?.testerProfile?.devices,
    defaultSelectedProductTypesKey,
    defaultToWebsites,
    isConfigured,
    designSystemFixturesEnabled,
    tourFixtureMode,
    preferencesRetry,
  ]);

  const finishWelcomeTour = async (outcome: FounderWelcomeOutcome) => {
    if (!currentUser) return;
    if (isConfigured) await saveFounderWelcome(currentUser.id, outcome);
    else if (designSystemFixturesEnabled) saveFounderWelcomeFixture(currentUser.id, outcome);
    if (!mounted.current) return;
    welcomeReplay.current = saveTestAccountWelcomeReplay(welcomeReplay.current, {
      welcomeStatus: outcome,
    });
    welcomeFinished.current = true;
    setWelcomeTourStatus(outcome);
  };

  useEffect(() => {
    let isCancelled = false;

    if (!currentUser || !isConfigured) {
      setServerEarnSubmissions(null);
      setIsLoadingServerEarnSubmissions(false);
      setServerEarnError("");
      return undefined;
    }

    if (selectedProductTypes.length === 0) {
      setServerEarnSubmissions([]);
      setIsLoadingServerEarnSubmissions(false);
      setServerEarnError("");
      return undefined;
    }

    const loadServerEarnSubmissions = async () => {
      setIsLoadingServerEarnSubmissions(true);

      try {
        const submissions = await listEarnSubmissions(selectedProductTypes);

        if (isCancelled) {
          return;
        }

        setServerEarnSubmissions(submissions);
        setServerEarnError("");
      } catch (error) {
        if (isCancelled) {
          return;
        }

        console.error(error);
        setServerEarnSubmissions(null);
        setServerEarnError(
          error instanceof Error
            ? error.message
            : "We could not load pool-filtered tests right now.",
        );
      } finally {
        if (!isCancelled) {
          setIsLoadingServerEarnSubmissions(false);
        }
      }
    };

    void loadServerEarnSubmissions();

    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, isConfigured, listEarnSubmissions, selectedProductTypesKey]);

  useEffect(() => {
    let isCancelled = false;

    if (!currentUser || !isConfigured) {
      setHiddenReportedSubmissionIds([]);
      return undefined;
    }

    const loadReportedSubmissions = async () => {
      try {
        const reports = await loadMySubmissionReportStatuses();

        if (isCancelled) {
          return;
        }

        setHiddenReportedSubmissionIds(
          reports
            .filter((report) => report.status === "pending" || report.status === "confirmed")
            .map((report) => report.submissionId),
        );
      } catch (error) {
        if (!isCancelled) {
          console.error(error);
          setHiddenReportedSubmissionIds([]);
        }
      }
    };

    void loadReportedSubmissions();

    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, isConfigured]);

  const togglePendingProductType = (productType: ProductType) => {
    setPendingProductTypes(
      pendingProductTypes.includes(productType)
        ? pendingProductTypes.filter((item) => item !== productType)
        : [...pendingProductTypes, productType],
    );
  };

  const closePlatformModal = () => {
    if (platformSaveInFlight.current) return;
    welcomeReplay.current = saveTestAccountWelcomeReplay(welcomeReplay.current, {
      platformPending: false,
    });
    setPendingProductTypes(selectedProductTypes);
    setPlatformSaveError("");
    setIsPlatformModalOpen(false);
  };

  const savePlatformSelection = async (productTypes: ProductType[], closeModal = false) => {
    if (platformSaveInFlight.current) return;
    platformSaveInFlight.current = true;
    platformSelectionVersion.current += 1;
    setIsSavingPlatformPreferences(true);
    setPlatformSaveError("");
    const next = normalizeProductTypes(productTypes);

    try {
      if (isTester && currentUser?.testerProfile) {
        const profile = currentUser.testerProfile;
        const result = await updateTesterProfile({
          firstName: profile.firstName,
          countryCode: profile.countryCode,
          region: profile.region ?? "",
          technologyProficiency: profile.technologyProficiency,
          devices: productTypesToDevices(next),
          employmentStatus: profile.employmentStatus,
          workArea: profile.workArea ?? "",
          paidTestEmailEnabled: profile.paidTestEmailEnabled,
        });

        if (!result.ok) {
          throw new Error(result.message);
        }
      } else if (currentUser) {
        if (isConfigured) {
          await saveEarnPlatformPreferences(currentUser.id, next);
        }
        saveStoredProductTypes(currentUser.id, next);
        saveStoredPlatformConfirmation(currentUser.id);
      }

      setSelectedProductTypes(next);
      setPendingProductTypes(next);
      if (closeModal) {
        welcomeReplay.current = saveTestAccountWelcomeReplay(welcomeReplay.current, {
          platformPending: false,
        });
        setIsPlatformModalOpen(false);
      }
      setServerEarnError("");
    } catch {
      const message = "We could not save your preferences. Please try again.";
      if (closeModal) setPlatformSaveError(message);
      else setServerEarnError(message);
    } finally {
      platformSelectionVersion.current += 1;
      platformSaveInFlight.current = false;
      setIsSavingPlatformPreferences(false);
    }
  };

  const toggleSelectedProductType = (productType: ProductType) => {
    const next = selectedProductTypes.includes(productType)
      ? selectedProductTypes.filter((item) => item !== productType)
      : [...selectedProductTypes, productType];

    void savePlatformSelection(next);
  };

  const confirmPlatformSelection = () => {
    void savePlatformSelection(pendingProductTypes, true);
  };

  const candidateSubmissions = useMemo(() => {
    if (selectedProductTypes.length === 0) {
      return [];
    }

    const hiddenReportedSubmissions = new Set(hiddenReportedSubmissionIds);

    const baseSubmissions = serverEarnSubmissions ?? (isConfigured ? [] : available);

    return baseSubmissions.filter(
      (item) =>
        !hiddenReportedSubmissions.has(item.id) &&
        (!isTester ||
          item.rewardType === (testerAccessSummary?.paidAccessUnlocked ? "paid" : "credit")) &&
        (serverEarnSubmissions !== null ||
          (item.needsGooglePlayClosedTesters === isGooglePlayClosedTestPool &&
            googlePlayClosedTestPoolUserIds.has(item.userId ?? "") ===
              isGooglePlayClosedTestPool)) &&
        item.productTypes.some((productType) => selectedProductTypes.includes(productType)),
    );
  }, [
    available,
    isConfigured,
    googlePlayClosedTestPoolUserIds,
    hiddenReportedSubmissionIds,
    isGooglePlayClosedTestPool,
    isTester,
    testerAccessSummary?.paidAccessUnlocked,
    selectedProductTypes,
    serverEarnSubmissions,
  ]);

  const candidateSubmissionIdsKey = useMemo(
    () => [...new Set(candidateSubmissions.map((item) => item.id))].sort().join("|"),
    [candidateSubmissions],
  );

  const displayedSubmissions = useMemo(() => {
    const next = [...candidateSubmissions];

    next.sort((first, second) => {
      const firstReputation = reputationBySubmissionId[first.id];
      const secondReputation = reputationBySubmissionId[second.id];
      const firstIsReciprocal = firstReputation?.ownerHasTestedYou === true;
      const secondIsReciprocal = secondReputation?.ownerHasTestedYou === true;

      if (firstIsReciprocal !== secondIsReciprocal) {
        return firstIsReciprocal ? -1 : 1;
      }

      return compareEarnSubmissions(
        first,
        second,
        "recommended",
        firstReputation,
        secondReputation,
      );
    });

    return next;
  }, [candidateSubmissions, reputationBySubmissionId]);

  const displayedSubmissionIdsKey = useMemo(
    () => [...new Set(displayedSubmissions.map((item) => item.id))].sort().join("|"),
    [displayedSubmissions],
  );

  useEffect(() => {
    let isCancelled = false;
    const submissionIds = candidateSubmissionIdsKey ? candidateSubmissionIdsKey.split("|") : [];

    if (!isConfigured || !currentUser || isTester || submissionIds.length === 0) {
      setReputationBySubmissionId({});
      return undefined;
    }

    const loadReputations = async () => {
      try {
        const reputations = await loadEarnSubmissionReputations(submissionIds);

        if (isCancelled) {
          return;
        }

        setReputationBySubmissionId(
          Object.fromEntries(
            reputations.map((reputation) => [reputation.submissionId, reputation]),
          ),
        );
      } catch (error) {
        if (isCancelled) {
          return;
        }

        console.error(error);
        setReputationBySubmissionId({});
      }
    };

    void loadReputations();

    return () => {
      isCancelled = true;
    };
  }, [candidateSubmissionIdsKey, currentUser?.id, isConfigured, isTester]);

  useEffect(() => {
    let isCancelled = false;
    const submissionIds = displayedSubmissionIdsKey ? displayedSubmissionIdsKey.split("|") : [];

    if (!currentUser || submissionIds.length === 0) {
      setDraftProgressBySubmissionId({});
      return undefined;
    }

    const loadDraftProgress = async () => {
      const progress = await loadTestResponseDraftProgress(currentUser.id, submissionIds, {
        skipServer: designSystemFixturesEnabled,
      });

      if (isCancelled) {
        return;
      }

      setDraftProgressBySubmissionId(progress);
    };

    void loadDraftProgress();

    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, designSystemFixturesEnabled, displayedSubmissionIdsKey]);

  const cards = useMemo<EarnSubmissionCard[]>(
    () =>
      displayedSubmissions.map((submission) => ({
        submission,
        reputation: reputationBySubmissionId[submission.id] ?? null,
      })),
    [displayedSubmissions, reputationBySubmissionId],
  );
  const privatePlacementSubmission = useMemo(
    () =>
      visibilitySummary?.submissionId && visibilitySubmission?.id === visibilitySummary.submissionId
        ? visibilitySubmission
        : stateVisibilitySubmission,
    [stateVisibilitySubmission, visibilitySubmission, visibilitySummary?.submissionId],
  );
  const shouldShowPrivatePlacement = Boolean(
    !isTester && currentUser && visibilitySummary?.submissionId && visibilitySummary.productName,
  );
  const earnStartPlacementSnapshot = useMemo<EarnPlacementSnapshot | null>(() => {
    if (!visibilitySummary?.submissionId) {
      return null;
    }

    return {
      ownerSubmissionId: visibilitySummary.submissionId,
      previousWouldRank: visibilitySummary.wouldRank,
      previousWouldRankedSubmissionCount: visibilitySummary.wouldRankedSubmissionCount,
      capturedAt: new Date().toISOString(),
    };
  }, [
    visibilitySummary?.submissionId,
    visibilitySummary?.wouldRank,
    visibilitySummary?.wouldRankedSubmissionCount,
  ]);

  useLayoutEffect(() => {
    const snapshot = creditCelebration?.placementSnapshot;
    const currentRank = visibilitySummary?.wouldRank ?? visibilitySummary?.rank;
    const previousRank = snapshot?.previousWouldRank;
    if (
      !creditCelebration ||
      completedRankAnimationRef.current === creditCelebration ||
      !shouldShowPrivatePlacement ||
      isLoadingServerEarnSubmissions ||
      !snapshot?.ownerSubmissionId ||
      snapshot.ownerSubmissionId !== visibilitySummary?.submissionId ||
      !previousRank ||
      !currentRank ||
      previousRank <= currentRank ||
      userPrefersReducedMotion()
    ) {
      return;
    }

    const ownerRow = privatePlacementRowRef.current;
    const ownerCard = ownerRow?.firstElementChild;
    const rows = displayedSubmissions
      .slice(0, previousRank - currentRank)
      .map((submission) => reciprocalRowRefs.current[submission.id])
      .filter((row): row is HTMLDivElement => Boolean(row));
    if (!ownerRow || !(ownerCard instanceof HTMLElement) || rows.length === 0) return;

    const ownerBounds = ownerRow.getBoundingClientRect();
    const ownerOffset = rows[rows.length - 1].getBoundingClientRect().bottom - ownerBounds.bottom;
    const peerOffset = ownerBounds.top - rows[0].getBoundingClientRect().top;
    if (ownerOffset <= 0 || peerOffset >= 0) return;

    const movingCards = [ownerCard, ...rows.map((row) => row.firstElementChild)].filter(
      (card): card is HTMLElement => card instanceof HTMLElement,
    );
    movingCards.forEach((card) => {
      // ds-exception: runtime-measurements — measured card offsets preserve the final list order.
      card.style.setProperty(
        "--earn-rank-up-offset",
        `${card === ownerCard ? ownerOffset : peerOffset}px`,
      );
      card.classList.add(styles.rankUp);
    });

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const clearAnimation = () => {
      movingCards.forEach((card) => {
        card.classList.remove(styles.rankUp);
        card.style.removeProperty("--earn-rank-up-offset");
      });
    };
    const finishAnimation = () => {
      completedRankAnimationRef.current = creditCelebration;
      clearAnimation();
    };
    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.target === ownerCard) finishAnimation();
    };
    ownerCard.addEventListener("animationend", onAnimationEnd, { once: true });
    window.addEventListener("resize", finishAnimation, { once: true });
    reducedMotion.addEventListener("change", finishAnimation, { once: true });
    return () => {
      clearAnimation();
      ownerCard.removeEventListener("animationend", onAnimationEnd);
      window.removeEventListener("resize", finishAnimation);
      reducedMotion.removeEventListener("change", finishAnimation);
    };
  }, [
    creditCelebration,
    displayedSubmissions,
    isLoadingServerEarnSubmissions,
    shouldShowPrivatePlacement,
    visibilitySummary?.rank,
    visibilitySummary?.submissionId,
    visibilitySummary?.wouldRank,
  ]);

  const firstTestBackCard = useMemo(
    () => cards.find((card) => card.reputation?.ownerHasTestedYou === true) ?? null,
    [cards],
  );

  const scrollToFirstAvailableTest = () => {
    const firstCard = cards[0];
    const target = firstCard && reciprocalRowRefs.current[firstCard.submission.id];
    if (!target) return;
    target.scrollIntoView({
      behavior: userPrefersReducedMotion() ? "auto" : "smooth",
      block: "center",
    });
    target.focus({ preventScroll: true });
  };

  const scrollToFirstTestBackTarget = () => {
    if (!firstTestBackCard) {
      return;
    }

    const target = reciprocalRowRefs.current[firstTestBackCard.submission.id];

    if (!target) {
      return;
    }

    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.focus({ preventScroll: true });
  };

  const saveVisibilitySubmissionDetails = async (submissionId: string, draft: SubmissionDraft) => {
    const currentStatus =
      editingVisibilitySubmission?.id === submissionId
        ? editingVisibilitySubmission.status
        : undefined;
    await updateSubmissionDetails(submissionId, draft, currentStatus);

    if (!isConfigured) {
      return;
    }

    try {
      const updatedSubmission = await loadEarnVisibilitySubmission(submissionId);
      setVisibilitySubmission(updatedSubmission);

      if (updatedSubmission) {
        setVisibilitySummary((current) =>
          current?.submissionId === submissionId
            ? { ...current, productName: updatedSubmission.productName }
            : current,
        );
      }
    } catch (error) {
      console.error(error);
    }
  };

  const selectVisibilitySubmission = (submissionId: string) => {
    setEditLinkError("");
    setDeepLinkSubmission(null);
    setEditingVisibilitySubmissionId(submissionId);
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.set("edit", submissionId);
    setSearchParams(nextSearchParams, { replace: true });
  };

  const activateVisibilitySubmission = async (submissionId: string) => {
    await activateEarnSubmission(submissionId);
    const selectedSubmission = ownedSubmissions.find((item) => item.id === submissionId) ?? null;

    if (isConfigured) {
      try {
        const [summary, updatedSubmission] = await Promise.all([
          loadEarnVisibilitySummary(),
          loadEarnVisibilitySubmission(submissionId),
        ]);
        setVisibilitySummary(summary);
        setVisibilitySubmission(updatedSubmission);
      } catch (error) {
        console.error(error);
        if (selectedSubmission) {
          setVisibilitySummary((current) =>
            current
              ? {
                  ...current,
                  submissionId: selectedSubmission.id,
                  productName: selectedSubmission.productName,
                  rank: null,
                  wouldRank: null,
                }
              : current,
          );
          setVisibilitySubmission({ ...selectedSubmission, isOpenForMoreTests: true });
        }
      }
    } else if (selectedSubmission) {
      setVisibilitySummary((current) =>
        current
          ? {
              ...current,
              submissionId: selectedSubmission.id,
              productName: selectedSubmission.productName,
            }
          : current,
      );
      setVisibilitySubmission({ ...selectedSubmission, isOpenForMoreTests: true });
    }

    setEarnTestToastMessage(
      `${selectedSubmission?.productName ?? "Your selected test"} is now receiving feedback from Earn.`,
    );
  };

  const openVisibilityEditModal = (submissionId: string) => {
    setEditLinkError("");
    setEditingVisibilitySubmissionId(submissionId);
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.set("edit", submissionId);
    setSearchParams(nextSearchParams, { replace: true });
  };

  const closeVisibilityEditModal = () => {
    setEditingVisibilitySubmissionId(null);
    setDeepLinkSubmission(null);
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("edit");
    setSearchParams(nextSearchParams, { replace: true });
  };

  useEffect(() => {
    if (!creditCelebration || !shouldShowPrivatePlacement) {
      return undefined;
    }

    let movingCard: HTMLElement | null = null;
    let focusedBeforeMotion: Element | null = null;
    const focusPlacement = () => {
      movingCard?.removeEventListener("animationend", focusPlacement);
      movingCard?.removeEventListener("animationcancel", focusPlacement);
      if (!movingCard || document.activeElement === focusedBeforeMotion) {
        privatePlacementRowRef.current?.focus({ preventScroll: true });
      }
    };
    const scrollTimer = window.setTimeout(() => {
      const target = privatePlacementRowRef.current;

      if (!target) {
        return;
      }

      target.scrollIntoView({
        behavior: userPrefersReducedMotion() ? "auto" : "smooth",
        block: "center",
      });
      const card = target.firstElementChild;
      if (card instanceof HTMLElement && card.classList.contains(styles.rankUp)) {
        movingCard = card;
        focusedBeforeMotion = document.activeElement;
        card.addEventListener("animationend", focusPlacement);
        card.addEventListener("animationcancel", focusPlacement);
      } else {
        focusPlacement();
      }
    }, 260);

    return () => {
      window.clearTimeout(scrollTimer);
      movingCard?.removeEventListener("animationend", focusPlacement);
      movingCard?.removeEventListener("animationcancel", focusPlacement);
    };
  }, [creditCelebration, privatePlacementSubmission?.id, shouldShowPrivatePlacement]);

  const firstCreditRankGain =
    currentUser &&
    welcomeDismissedForUserId !== currentUser.id &&
    !isTester &&
    !creditCelebration &&
    visibilitySummary?.submissionId &&
    !visibilitySummary.hasCompletedTest &&
    !visibilitySummary.listingLocked &&
    visibilitySummary.rank != null &&
    visibilitySummary.rankAfterOneCredit != null
      ? Math.max(0, visibilitySummary.rank - visibilitySummary.rankAfterOneCredit)
      : null;
  const isShowingInitialEarnLoad =
    isLoadingServerEarnSubmissions &&
    serverEarnSubmissions === null &&
    cards.length === 0 &&
    selectedProductTypes.length > 0;

  return (
    <AppShell>
      <Toast open={showCreditToast} tone="success" title="Credit earned">
        {EARN_CREDIT_CELEBRATION_COPY}
      </Toast>
      <Toast open={Boolean(earnTestToastMessage)} tone="success" title="Earn test updated">
        {earnTestToastMessage}
      </Toast>
      <div className={styles.page} ref={earnPageRef}>
        <h1 className="ds-sr-only">Earn</h1>
        {accountPreferencesError ? (
          <Alert tone="danger">
            <p>{accountPreferencesError}</p>
            <Button
              variant="secondary"
              onClick={() => {
                setAccountPreferencesError("");
                setPreferencesRetry((value) => value + 1);
              }}
            >
              Try again
            </Button>
          </Alert>
        ) : null}
        {!isTester && editLinkError ? (
          <Alert title="App could not be opened" tone="warning">
            {editLinkError}
          </Alert>
        ) : null}
        {firstCreditRankGain !== null ? (
          <Surface role="status" padding="compact" className={styles.welcomeAnnouncement}>
            <span className={styles.welcomeAnnouncementText}>
              <strong>Welcome to Test4Test!</strong> Increase your test&apos;s rank by{" "}
              {firstCreditRankGain} {firstCreditRankGain === 1 ? "rank" : "ranks"} when you complete
              any test below
            </span>
            <IconButton
              type="button"
              label="Dismiss welcome announcement"
              variant="quiet"
              className={styles.welcomeDismiss}
              onClick={() => setWelcomeDismissedForUserId(currentUser?.id ?? null)}
            >
              <X size={20} aria-hidden="true" />
            </IconButton>
          </Surface>
        ) : null}
        {isTester ? (
          <TesterEarnProgress
            summary={testerAccessSummary}
            isLoading={isLoadingTesterAccess}
            error={testerAccessError}
          />
        ) : (
          <EarnVisibilityPanel
            summary={visibilitySummary}
            error={visibilityError}
            isSignedIn={Boolean(currentUser)}
            hasTestBackTarget={Boolean(firstTestBackCard)}
            hasAvailableTest={cards.length > 0}
            onCompleteTest={scrollToFirstAvailableTest}
            revisionTargetResponseId={revisionTargetResponseId}
            revisionTargetError={revisionTargetError}
            isLoadingRevisionTarget={isLoadingRevisionTarget}
            onImproveRate={scrollToFirstTestBackTarget}
            onEditLiveTest={openVisibilityEditModal}
            onShare={() => navigate("/share")}
          />
        )}

        <div className="earn-filters">
          <span className="earn-filters__rule" aria-hidden="true" />
          <Button
            type="button"
            variant="quiet"
            className="earn-filters__toggle"
            aria-expanded={areFiltersOpen}
            aria-controls="earn-platform-filters"
            onClick={() => {
              setAreFiltersOpen((isOpen) => !isOpen);
              setSuppressedPlatformHoverType(null);
            }}
          >
            <span>Filters</span>
            {areFiltersOpen ? (
              <ChevronUp size={16} aria-hidden="true" />
            ) : (
              <ChevronDown size={16} aria-hidden="true" />
            )}
          </Button>
          {areFiltersOpen ? (
            <fieldset id="earn-platform-filters" className="earn-platform-filter-list">
              <legend className="ds-sr-only">Choose platforms you can test</legend>
              {PRODUCT_TYPE_ORDER.map((productType) => (
                <Checkbox
                  key={productType}
                  className={`earn-platform-filter-choice${
                    suppressedPlatformHoverType === productType
                      ? ` ${styles.platformFilterHoverSuppressed}`
                      : ""
                  }`}
                  checked={selectedProductTypes.includes(productType)}
                  disabled={isSavingPlatformPreferences}
                  onClick={(event) => {
                    if (event.detail > 0) {
                      if (selectedProductTypes.includes(productType)) {
                        setSuppressedPlatformHoverType(productType);
                      }
                      event.currentTarget.blur();
                    }
                  }}
                  onPointerLeave={() =>
                    setSuppressedPlatformHoverType((currentType) =>
                      currentType === productType ? null : currentType,
                    )
                  }
                  label={
                    <span className="earn-platform-filter-choice__content">
                      <PlatformMark productType={productType} />
                      <span>
                        {productType === "website" ? "Web" : earnPlatformLabel(productType)}
                      </span>
                    </span>
                  }
                  onChange={() => toggleSelectedProductType(productType)}
                />
              ))}
            </fieldset>
          ) : null}
        </div>

        {serverEarnError ? (
          <Surface as="section" tone="subtle" className="callout callout--warning">
            {serverEarnError}
          </Surface>
        ) : null}

        {cards.length > 0 || shouldShowPrivatePlacement ? (
          <div className="earn-list">
            {shouldShowPrivatePlacement && visibilitySummary ? (
              <div
                ref={privatePlacementRowRef}
                className="earn-row-anchor earn-row-anchor--private-placement"
                tabIndex={-1}
              >
                <EarnPrivatePlacementRow
                  summary={visibilitySummary}
                  submission={privatePlacementSubmission}
                  celebrate={Boolean(creditCelebration)}
                />
              </div>
            ) : null}
            {cards.map((card) => (
              <div
                key={card.submission.id}
                ref={(element) => {
                  reciprocalRowRefs.current[card.submission.id] = element;
                }}
                className="earn-row-anchor"
                tabIndex={-1}
              >
                <EarnRow
                  card={card}
                  hasDraftProgress={draftProgressBySubmissionId[card.submission.id] === true}
                  placementSnapshot={earnStartPlacementSnapshot}
                  showFounderReputation={!isTester}
                />
              </div>
            ))}
          </div>
        ) : isShowingInitialEarnLoad ? (
          <Surface as="section">
            <LoadingIndicator label="Loading tests…" />
          </Surface>
        ) : (
          <Surface as="section">
            <div className="empty-state">
              {isTester ? (
                <>
                  {testerAccessSummary?.paidAccessUnlocked ? (
                    <h3>No paid tests are available right now</h3>
                  ) : (
                    <h3>No credit tests are available right now</h3>
                  )}
                  <p>
                    {testerAccessSummary?.paidAccessUnlocked
                      ? "Test4Test will email you when a new matching paid test appears."
                      : "Check back soon or edit your device preferences to see other credit tests."}
                  </p>
                </>
              ) : selectedProductTypes.length === 0 ? (
                <>
                  <h3>No platforms selected</h3>
                  <p>Select at least one platform to see matching tests.</p>
                </>
              ) : (
                <>
                  <h3>No matching tests right now</h3>
                  <p>
                    Try a different filter or publish your own product so the exchange loop keeps
                    moving.
                  </p>
                  <Link to="/submit" className="button button--primary">
                    Submit your app
                  </Link>
                </>
              )}
            </div>
          </Surface>
        )}
      </div>

      {isWelcomeTourOpen && showEarnSetup ? (
        <FounderWelcomeTour
          appName={
            privatePlacementSubmission?.productName ||
            visibilitySummary?.productName ||
            ownedSubmissions[0]?.productName ||
            undefined
          }
          appDescription={
            privatePlacementSubmission?.description ||
            (!visibilitySummary?.submissionId ? ownedSubmissions[0]?.description : undefined) ||
            undefined
          }
          onFinish={finishWelcomeTour}
        />
      ) : null}
      {isPlatformModalOpen && showEarnSetup && !isWelcomeTourOpen ? (
        <EarnPlatformModal
          selectedProductTypes={pendingProductTypes}
          isSaving={isSavingPlatformPreferences}
          error={platformSaveError}
          onToggle={togglePendingProductType}
          onClose={closePlatformModal}
          onConfirm={confirmPlatformSelection}
        />
      ) : null}
      {!isTester && editingVisibilitySubmission && (editSubmissionId || !onboardingObscuresPage) ? (
        <EditSubmissionModal
          submissions={ownedSubmissions}
          activeSubmissionId={activeEarnSubmissionId}
          submission={editingVisibilitySubmission}
          onSelect={selectVisibilitySubmission}
          onActivate={activateVisibilitySubmission}
          onAdd={() => navigate("/submit")}
          onClose={closeVisibilityEditModal}
          onSave={saveVisibilitySubmissionDetails}
        />
      ) : null}
    </AppShell>
  );
}
function TesterEarnProgress({
  summary,
  isLoading,
  error,
}: {
  summary: TesterEarnAccessSummary | null;
  isLoading: boolean;
  error: string;
}) {
  const completedCreditTests = Math.min(summary?.completedCreditTests ?? 0, 2);
  const fiveStarRatings = Math.min(summary?.fiveStarRatings ?? 0, 2);
  const isUnlocked = summary?.paidAccessUnlocked === true;

  return (
    <Surface as="section" className={styles.testerProgress} aria-labelledby="tester-progress-title">
      <div className={styles.testerProgressHeader}>
        <div>
          <h2 id="tester-progress-title">
            {isUnlocked ? "Paid tests unlocked" : "Your paid-test progress"}
          </h2>
          <p>
            {isLoading
              ? "Loading your progress..."
              : isUnlocked
                ? "You qualify for paid tests that match your devices."
                : "Complete two credited tests and receive two 5-star ratings to unlock paid tests."}
          </p>
        </div>
        <Badge tone={isUnlocked ? "success" : "info"}>
          {isUnlocked ? "Unlocked" : "Credit tests"}
        </Badge>
      </div>
      {error ? (
        <Alert title="Progress unavailable" tone="warning">
          {error}
        </Alert>
      ) : null}
      <div className={styles.testerProgressGrid}>
        <Progress
          label={`Credited tests: ${completedCreditTests} of 2`}
          value={completedCreditTests}
          max={2}
        />
        <Progress
          label={`5-star ratings: ${fiveStarRatings} of 2`}
          value={fiveStarRatings}
          max={2}
        />
      </div>
    </Surface>
  );
}

function EarnRankPanelBackground() {
  return (
    // ds-exception: earn-rank-panel-gradient
    <svg
      className={styles.rankPanelBackground}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="earn-rank-panel-right-fade" x1="0" y1="0" x2="1" y2="0">
          <stop
            offset="0.48"
            stopColor="var(--ds-semantic-color-surface-default)"
            stopOpacity="0"
          />
          <stop offset="1" stopColor="var(--ds-semantic-color-surface-default)" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="earn-rank-panel-top-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ds-semantic-color-surface-default)" stopOpacity="1" />
          <stop
            offset="0.42"
            stopColor="var(--ds-semantic-color-surface-default)"
            stopOpacity="0"
          />
        </linearGradient>
      </defs>
      <rect
        width="1"
        height="1"
        fill="color-mix(in srgb, var(--ds-semantic-color-action-tint) 70%, var(--ds-semantic-color-surface-default))"
      />
      <rect width="1" height="1" fill="url(#earn-rank-panel-right-fade)" />
      <rect width="1" height="1" fill="url(#earn-rank-panel-top-fade)" />
    </svg>
  );
}

function EarnVisibilityPanel({
  summary,
  error,
  isSignedIn,
  hasTestBackTarget,
  hasAvailableTest,
  onCompleteTest,
  revisionTargetResponseId,
  revisionTargetError,
  isLoadingRevisionTarget,
  onImproveRate,
  onEditLiveTest,
  onShare,
}: {
  summary: EarnVisibilitySummary | null;
  error: string;
  isSignedIn: boolean;
  hasTestBackTarget: boolean;
  hasAvailableTest: boolean;
  onCompleteTest: () => void;
  revisionTargetResponseId: string | null;
  revisionTargetError: string;
  isLoadingRevisionTarget: boolean;
  onImproveRate: () => void;
  onEditLiveTest: (submissionId: string) => void;
  onShare: () => void;
}) {
  const hasLiveTest = Boolean(summary?.submissionId);
  const listingLocked = hasLiveTest && summary?.listingLocked === true;
  const hasCompletedTest = summary?.hasCompletedTest === true;
  const hideMetricValues = Boolean(summary && !hasCompletedTest);
  const showImproveRate = Boolean(summary && hasCompletedTest && summary.testBackRatePercent < 100);
  const showReviseReview = Boolean(
    summary && hasCompletedTest && summary.satisfactionRatePercent < 100,
  );
  const rankValue = !summary ? "..." : hasLiveTest && summary.rank ? `#${summary.rank}` : "--";
  const rankDetail = !summary
    ? null
    : hasLiveTest && summary.rank
      ? null
      : hasLiveTest
        ? "Not visible on Earn right now"
        : "Submit an app to earn a Rank";
  const appName = summary?.productName ?? (summary ? "No live test" : null);
  const liveSubmissionId = summary?.submissionId ?? null;
  const testBackValue = !summary
    ? "..."
    : hideMetricValues
      ? "--"
      : `${summary.testBackRatePercent}%`;
  const satisfactionValue = !summary
    ? "..."
    : hideMetricValues
      ? "--"
      : `${summary.satisfactionRatePercent}%`;
  const creditValue = !summary ? "..." : hideMetricValues ? "--" : summary.tokenBalance;

  if (!isSignedIn) {
    return (
      <Surface as="section" tone="raised" padding="none" className="earn-visibility">
        <div className="earn-visibility__app-bar">
          <div className="earn-visibility__app-name">
            <h2>Sign in to see your Rank</h2>
          </div>
          <Link to="/sign-in" className="button button--primary button--small">
            Log in
            <ArrowRight size={16} />
          </Link>
        </div>
      </Surface>
    );
  }

  return (
    <Surface as="section" tone="raised" padding="none" className="earn-visibility">
      <div className="earn-visibility__app-bar">
        <div className="earn-visibility__app-name">{appName ? <h2>{appName}</h2> : null}</div>
        {hasLiveTest && liveSubmissionId ? (
          <div className="earn-visibility__app-actions">
            <Button
              type="button"
              variant="secondary"
              size="compact"
              onClick={() => onEditLiveTest(liveSubmissionId)}
            >
              <PencilLine size={16} aria-hidden="true" />
              Edit
            </Button>
            <Button type="button" variant="secondary" size="compact" onClick={onShare}>
              <Share2 size={16} aria-hidden="true" />
              Share
            </Button>
          </div>
        ) : !hasLiveTest && summary ? (
          <Link to="/submit" className="button button--primary button--small">
            Submit app
            <ArrowRight size={16} />
          </Link>
        ) : null}
      </div>

      {error ? <div className="callout callout--warning">{error}</div> : null}

      <div className="earn-visibility__body" aria-label="Earn visibility metrics">
        <div className="earn-visibility__rank-panel">
          <EarnRankPanelBackground />
          {listingLocked ? (
            <>
              <strong className={styles.lockedTitle}>Your app isn&apos;t listed yet...</strong>
              <Button type="button" onClick={onCompleteTest} disabled={!hasAvailableTest}>
                Complete a test <ArrowRight size={16} aria-hidden="true" />
              </Button>
              {!hasAvailableTest ? (
                <small>No available tests match your filters right now.</small>
              ) : null}
            </>
          ) : (
            <div className="earn-visibility__rank-value">
              <strong>
                <span className="ds-sr-only">
                  {summary ? "Rank " : error ? "Rank unavailable" : "Loading Rank"}
                </span>
                {summary ? rankValue : <span aria-hidden="true">{rankValue}</span>}
              </strong>
            </div>
          )}
          <span className={styles.rankInfoPlacement}>
            <Tooltip content="Rank is based on your test-back rate, satisfaction rate, and available credits.">
              <IconButton
                label="How Earn ranking works"
                variant="quiet"
                className={styles.rankInfoTrigger}
                onMouseLeave={(event) => {
                  // Touch can emit mouseleave while the info button still has focus.
                  if (event.currentTarget.matches(":focus")) event.stopPropagation();
                }}
              >
                <Info size={16} aria-hidden="true" />
              </IconButton>
            </Tooltip>
          </span>
          {!listingLocked && rankDetail ? <small>{rankDetail}</small> : null}
        </div>

        <div className="earn-visibility__details">
          <div className="earn-visibility__detail-row">
            <strong>{testBackValue}</strong>
            <span className="earn-visibility__metric-label">Test-back rate</span>
            {showImproveRate ? (
              <Button
                type="button"
                variant="secondary"
                size="compact"
                className="earn-visibility__inline-action"
                onClick={onImproveRate}
                disabled={!hasTestBackTarget}
              >
                Improve
              </Button>
            ) : null}
          </div>

          <div className="earn-visibility__detail-row earn-visibility__detail-row--action">
            <strong>{satisfactionValue}</strong>
            <span className="earn-visibility__metric-label">Satisfaction rate</span>
            {showReviseReview ? (
              revisionTargetResponseId ? (
                <Link
                  to={`/submissions/${revisionTargetResponseId}/revise`}
                  className="button button--secondary button--small earn-visibility__inline-action"
                >
                  Improve
                </Link>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  className="earn-visibility__inline-action"
                  disabled
                >
                  Improve
                </Button>
              )
            ) : null}
          </div>
          {showReviseReview && isLoadingRevisionTarget ? (
            <small className="earn-visibility__detail-note">Finding review...</small>
          ) : null}
          {showReviseReview && !isLoadingRevisionTarget && revisionTargetError ? (
            <small className="earn-visibility__detail-note">{revisionTargetError}</small>
          ) : null}
          {showReviseReview &&
          !isLoadingRevisionTarget &&
          !revisionTargetResponseId &&
          !revisionTargetError ? (
            <small className="earn-visibility__detail-note">
              No revisable low or okay reviews right now.
            </small>
          ) : null}

          <div className="earn-visibility__detail-row">
            <strong>{creditValue}</strong>
            <span className="earn-visibility__metric-label">Credits</span>
          </div>
        </div>
      </div>
    </Surface>
  );
}

function PlatformAccessIllustration() {
  return (
    // ds-exception: earn-platform-modal-mockup-treatment
    <svg className="earn-platform-modal__illustration" viewBox="8 8 96 60" aria-hidden="true">
      <g className="earn-platform-modal__sparkles" aria-hidden="true">
        <path d="M14 14h8M18 10v8" />
        <path d="M94 17h6M97 14v6" />
        <path d="M17 53h5M19.5 50.5v5" />
        <path d="M97 58h7M100.5 54.5v7" />
      </g>
      <g className="earn-platform-modal__device-outline" aria-hidden="true">
        <rect x="24" y="16" width="57" height="40" rx="5" />
        <path d="M45 65h19M51 56v9M59 56v9" />
        <path className="earn-platform-modal__device-check" d="m42 34 6 6 12-13" />
        <rect x="74" y="28" width="22" height="37" rx="4" />
        <path d="M81 59h8" />
        <path className="earn-platform-modal__device-check" d="m80 43 4 4 7-8" />
      </g>
    </svg>
  );
}

function PlatformMark({ productType }: { productType: ProductType }) {
  if (productType === "website") {
    return (
      <span className="earn-platform-choice__mark earn-platform-choice__mark--website">
        <Globe2 aria-hidden="true" size={24} />
      </span>
    );
  }

  if (productType === "ios") {
    return (
      <span className="earn-platform-choice__mark earn-platform-choice__mark--ios">
        {/* ds-exception: earn-platform-modal-mockup-treatment */}
        <svg viewBox="6 2 17 23" aria-hidden="true">
          <path d="M19.66 13.17c-.02-2.26 1.85-3.36 1.94-3.42-1.06-1.55-2.71-1.76-3.3-1.78-1.39-.15-2.74.83-3.45.83-.72 0-1.82-.81-2.99-.79-1.51.02-2.93.9-3.71 2.29-1.6 2.77-.41 6.84 1.13 9.08.77 1.1 1.67 2.33 2.84 2.29 1.14-.05 1.57-.73 2.96-.73 1.38 0 1.77.73 2.96.7 1.23-.02 2-1.1 2.74-2.21.89-1.27 1.25-2.53 1.27-2.59-.03-.01-2.37-.92-2.39-3.67Zm-2.26-6.67c.62-.77 1.04-1.81.93-2.87-.9.04-2.03.62-2.68 1.37-.58.66-1.09 1.74-.96 2.76 1.02.08 2.07-.52 2.71-1.26Z" />
        </svg>
      </span>
    );
  }

  return (
    <span className="earn-platform-choice__mark earn-platform-choice__mark--android">
      {/* ds-exception: earn-platform-modal-mockup-treatment */}
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="m8.1 7.2-1.8-2.6a.8.8 0 0 1 .2-1.1.8.8 0 0 1 1.1.2l1.9 2.7A10.6 10.6 0 0 1 14 5.2c1.6 0 3.1.4 4.5 1.1l1.9-2.7a.8.8 0 0 1 1.1-.2.8.8 0 0 1 .2 1.1l-1.8 2.6A8.4 8.4 0 0 1 23 13H5a8.4 8.4 0 0 1 3.1-5.8ZM10 9.3a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm8 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM5 14.5h18v7.2c0 1.2-1 2.1-2.1 2.1h-1.1V27h-2.5v-3.2h-6.6V27H8.2v-3.2H7.1c-1.2 0-2.1-1-2.1-2.1v-7.2Zm-3 0h2v7.2a1 1 0 0 1-2 0v-7.2Zm22 0h2v7.2a1 1 0 0 1-2 0v-7.2Z" />
      </svg>
    </span>
  );
}

function EarnPlatformModalBackground() {
  return (
    // ds-exception: earn-platform-modal-mockup-treatment
    <svg
      className="earn-platform-modal__background"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="earn-platform-modal-background" x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0"
            stopColor="color-mix(in srgb, var(--ds-semantic-color-action-tint) 55%, var(--ds-semantic-color-surface-default))"
          />
          <stop offset="0.72" stopColor="var(--ds-semantic-color-surface-default)" />
        </linearGradient>
      </defs>
      <rect width="1" height="1" fill="url(#earn-platform-modal-background)" />
    </svg>
  );
}

function EarnPlatformModal({
  selectedProductTypes,
  isSaving,
  error,
  onToggle,
  onClose,
  onConfirm,
}: {
  selectedProductTypes: ProductType[];
  isSaving: boolean;
  error: string;
  onToggle: (productType: ProductType) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      className="earn-platform-modal"
      title={
        <span className="earn-platform-modal__title">
          <PlatformAccessIllustration />
          <span>What platforms can you reliably access?</span>
        </span>
      }
      description={
        <span className="earn-platform-modal__description">
          It&apos;s important to keep your preferences up to date so it&apos;s easy to test back
          other users.
        </span>
      }
      footer={
        <div className="earn-platform-modal__footer">
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <p className="earn-platform-modal__helper">
            <Info aria-hidden="true" size={16} />
            <span>You can update this anytime.</span>
          </p>
          <Button
            className="earn-platform-modal__button"
            size="compact"
            fullWidth
            loading={isSaving}
            loadingLabel="Saving preferences"
            onClick={onConfirm}
          >
            Save preferences
            <ArrowRight aria-hidden="true" size={16} />
          </Button>
        </div>
      }
    >
      <EarnPlatformModalBackground />
      <fieldset className="earn-platform-choice-list">
        <legend className="ds-sr-only">Platforms you can test</legend>
        {PRODUCT_TYPE_ORDER.map((productType) => {
          const isSelected = selectedProductTypes.includes(productType);
          return (
            <Checkbox
              key={productType}
              className="earn-platform-choice"
              checked={isSelected}
              disabled={isSaving}
              label={
                <span className="earn-platform-choice__content">
                  <PlatformMark productType={productType} />
                  <span>{earnPlatformLabel(productType)}</span>
                  <span className="earn-platform-choice__selected" aria-hidden="true">
                    <Check size={16} />
                  </span>
                </span>
              }
              onChange={() => onToggle(productType)}
            />
          );
        })}
      </fieldset>
    </Dialog>
  );
}

function EarnPrivatePlacementRow({
  summary,
  submission,
  celebrate,
}: {
  summary: EarnVisibilitySummary;
  submission: Submission | null;
  celebrate: boolean;
}) {
  const productName = submission?.productName ?? summary.productName ?? "Your test";
  const description = submission?.description || "Your selected app on the Earn page.";
  const placementClasses = [
    "earn-row--private-placement",
    celebrate ? "earn-row--private-placement-pulse" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const badges: EarnTestCardBadge[] = [
    {
      id: "owner",
      label: summary.listingLocked ? "Only visible to you" : "Your app",
      tone: "success",
    },
    ...(submission
      ? productTypesBadges(submission.productTypes).map((badge) => ({
          id: `${submission.id}-${badge}`,
          label: badge,
          tone: "info" as const,
        }))
      : []),
    ...(submission?.needsGooglePlayClosedTesters
      ? [{ id: "closed-test", label: "Google Play closed test", tone: "warning" as const }]
      : []),
  ];

  return (
    <EarnTestCard
      as="section"
      expandableDescription
      title={productName}
      description={description}
      badges={badges}
      supportingNote={
        summary.listingLocked
          ? "Your app will be listed on Earn after you complete one credited test."
          : undefined
      }
      supportingNoteTone="accent"
      action={{ label: "View analytics", to: "/analytics", variant: "secondary" }}
      className={placementClasses}
    />
  );
}

function EarnRow({
  card,
  hasDraftProgress,
  placementSnapshot,
  showFounderReputation,
}: {
  card: EarnSubmissionCard;
  hasDraftProgress: boolean;
  placementSnapshot: EarnPlacementSnapshot | null;
  showFounderReputation: boolean;
}) {
  const { submission, reputation } = card;
  const showReciprocalTag = showFounderReputation && reputation?.ownerHasTestedYou === true;
  const showRateReputation = showFounderReputation && reputation?.ownerHasCompletedTest === true;
  const badges: EarnTestCardBadge[] = [
    ...(showReciprocalTag
      ? [{ id: "reciprocal", label: "This user tested your app", tone: "warning" as const }]
      : []),
    ...(submission.rewardType === "paid"
      ? [{ id: "paid", label: "Paid test", tone: "success" as const }]
      : []),
    ...productTypesBadges(submission.productTypes).map((badge) => ({
      id: `${submission.id}-${badge}`,
      label: badge,
      tone: "info" as const,
    })),
    ...(submission.needsGooglePlayClosedTesters
      ? [{ id: "closed-test", label: "Google Play closed test", tone: "warning" as const }]
      : []),
  ];

  const savePlacementSnapshot = () => {
    if (!placementSnapshot) {
      return;
    }

    saveEarnPlacementSnapshot({
      ...placementSnapshot,
      capturedAt: new Date().toISOString(),
    });
  };

  return (
    <EarnTestCard
      expandableDescription
      title={submission.productName}
      description={
        submission.description ||
        "Open the app, move through the main experience, and share thoughtful usability feedback."
      }
      badges={badges}
      supportingNote={
        submission.needsGooglePlayClosedTesters
          ? "Google Play closed test: join the Android test and check in once a day for 14 consecutive days."
          : undefined
      }
      action={{
        label: hasDraftProgress ? "Resume test" : "View test",
        to: earnTestHref(submission.id),
        onClick: savePlacementSnapshot,
      }}
      reputation={
        showRateReputation && reputation
          ? {
              avatarUrl: reputation.ownerAvatarUrl,
              testBackRatePercent: reputation.ownerTestBackRatePercent,
              satisfactionRatePercent: reputation.ownerSatisfactionRatePercent,
            }
          : undefined
      }
    />
  );
}
