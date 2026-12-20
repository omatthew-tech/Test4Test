import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Plus, Trash2, Copy, Check, Sparkles } from "lucide-react";
import { useLocation, useNavigate, useSearchParams, Navigate } from "react-router-dom";
import {
  Alert,
  Button,
  Cluster,
  Dialog,
  FormSummary,
  IconButton,
  Link,
  Select,
  Surface,
  TextField,
  Textarea,
  Stack,
  Stepper,
  Test4TestBrand,
  type FormSummaryItem,
} from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { VerificationFlowShell } from "../components/VerificationFlowShell";
import { useAppState } from "../context/AppStateContext";
import { trackEvent, trackEventOncePerSession } from "../lib/analytics";
import {
  accessLinkFieldLabel,
  accessLinkPlaceholder,
  normalizeAccessLinks,
  normalizeAccessUrl,
  productTypesFromAccessLinks,
} from "../lib/format";
import {
  MAX_INSTRUCTION_STEPS,
  normalizeInstructionSteps,
  serializeInstructionSteps,
} from "../lib/instructions";
import {
  getStoredOtpChallenge,
  getSubmitFlowResume,
  saveSubmitFlowResume,
  clearSubmitFlowResume,
} from "../lib/pendingSubmission";
import {
  draftErrorMessage,
  validateDestination,
  suggestTest,
  suggestedName,
} from "../lib/testCreator";
import { buildShareUrlFromSlug, copyTextToClipboard } from "../lib/shareLinks";
import { recordShareLinkCopyClick } from "../lib/shareCopyActivity";
import type { AccessLinks, SubmissionDraft, Submission } from "../types";
import styles from "./SubmitFlowPage.module.css";

const steps = ["App link", "Instructions", "Review"];
const additionalLinkKinds = ["ios", "android", "figma", "other"] as const;

type AdditionalLinkKind = (typeof additionalLinkKinds)[number];

const additionalLinkLabels: Record<AdditionalLinkKind, string> = {
  ios: "iOS app",
  android: "Android app",
  figma: "Figma",
  other: "Other",
};

function createDefaultDraft(productName: string): SubmissionDraft {
  return {
    productName,
    productTypes: ["website"],
    description: "",
    targetAudience: "",
    instructions: "",
    instructionSteps: [""],
    googlePlayClosedTestInstructions: "",
    accessLinks: { website: "" },
    requiresRecording: true,
    needsGooglePlayClosedTesters: false,
    questionMode: "general",
  };
}

function preserveDraftAccessLinks(value: unknown): AccessLinks {
  const normalized = normalizeAccessLinks(value);

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { website: normalized.website ?? "" };
  }

  const source = value as Record<string, unknown>;
  const preserved: AccessLinks = { ...normalized, website: normalized.website ?? "" };

  additionalLinkKinds.forEach((kind) => {
    if (!(kind in source)) return;

    if (kind === "other") {
      const other = source.other;
      if (other && typeof other === "object" && !Array.isArray(other)) {
        const candidate = other as Record<string, unknown>;
        preserved.other = {
          label: typeof candidate.label === "string" ? candidate.label : "",
          url: typeof candidate.url === "string" ? candidate.url : "",
        };
      }
      return;
    }

    if (typeof source[kind] === "string") {
      preserved[kind] = source[kind];
    }
  });

  return preserved;
}

function normalizeResumeDraft(draft: SubmissionDraft): SubmissionDraft {
  const accessLinks = preserveDraftAccessLinks(draft.accessLinks);
  const normalizedSteps = normalizeInstructionSteps(draft.instructionSteps, draft.instructions);
  const instructionSteps = normalizedSteps.length > 0 ? normalizedSteps : [""];

  return {
    ...createDefaultDraft(draft.productName ?? ""),
    ...draft,
    accessLinks,
    productTypes: productTypesFromAccessLinks(accessLinks),
    instructions: serializeInstructionSteps(instructionSteps),
    instructionSteps,
    requiresRecording: true,
    needsGooglePlayClosedTesters: false,
    googlePlayClosedTestInstructions: "",
    questionMode: "general",
  };
}

function LegacyEmail({
  submissionId,
  email: initialEmail,
}: {
  submissionId: string;
  email: string;
}) {
  const { requestOtp } = useAppState();
  const navigate = useNavigate();
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <VerificationFlowShell title="Verify your email">
      <form
        className={styles.stack}
        onSubmit={async (e) => {
          e.preventDefault();
          setSending(true);
          try {
            await requestOtp(email, { intent: "founder_signup", submissionId });
            navigate("/verify");
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not send code.");
          } finally {
            setSending(false);
          }
        }}
      >
        <TextField
          required
          type="email"
          label="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {message && <Alert tone="danger">{message}</Alert>}
        <Button loading={sending} loadingLabel="Sending">
          Send one-time code
        </Button>
      </form>
    </VerificationFlowShell>
  );
}

function Published({ test, first, guest }: { test: Submission; first: boolean; guest: boolean }) {
  const navigate = useNavigate();
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const link = buildShareUrlFromSlug(test.publicShareSlug!);
  const field = useRef<HTMLInputElement>(null);
  const share = async () => {
    if (test.userId) void recordShareLinkCopyClick(test.id, test.userId);
    if (await copyTextToClipboard(link)) {
      setCopy("done");
      return;
    }
    field.current?.select();
    setCopy("failed");
  };
  return (
    <VerificationFlowShell
      title={first ? "Congratulations on creating your first test!" : "Your new test is ready."}
    >
      <Stack gap="lg">
        <p>Your test is live. Share this link with anyone you’d like to hear from.</p>
        <div className={styles.share}>
          <TextField
            ref={field}
            readOnly
            label="Share test link"
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <Button onClick={() => void share()}>
            {copy === "done" ? (
              <Check size={20} aria-hidden="true" />
            ) : (
              <Copy size={20} aria-hidden="true" />
            )}
            Copy link
          </Button>
        </div>
        <div role="status" className={styles.copyStatus}>
          {copy === "done"
            ? "Link copied."
            : copy === "failed"
              ? "Your link is selected. Copy it using your browser’s Copy command."
              : ""}
        </div>
        {guest ? (
          <Stack className={styles.claim} gap="md">
            <h2>Save your test with email</h2>
            <p>
              Get notified when someone completes your test, and manage your test, recordings, and
              credits from any device.
            </p>
            <Cluster>
              <Button onClick={() => navigate("/claim")}>Sign up with email</Button>
              <Button variant="quiet" onClick={() => navigate("/earn")}>
                Skip for now
              </Button>
            </Cluster>
            <p className={styles.note}>
              If you skip, you can still edit your test and watch recordings in this browser. Come
              back here to claim your test before clearing your browsing data or switching devices.
              Otherwise, you could lose access.
            </p>
          </Stack>
        ) : (
          <Cluster>
            <Button onClick={() => navigate("/earn")}>Go to Earn</Button>
            <Link to="/my-tests">My tests</Link>
          </Cluster>
        )}
      </Stack>
    </VerificationFlowShell>
  );
}

export function SubmitFlowPage() {
  const { state, currentUser } = useAppState();
  const [params] = useSearchParams();
  const location = useLocation();
  const owned = currentUser ? state.submissions.filter((s) => s.userId === currentUser.id) : [];
  const created = owned.find((s) => s.id === params.get("created"));
  const published = created?.publicShareSlug && created.status === "live" ? created : null;
  const resume = getSubmitFlowResume();
  const challenge = getStoredOtpChallenge();
  const legacyId = params.get("submissionId") ?? challenge?.submissionId ?? resume?.submissionId;
  const limit = currentUser?.isGuest && owned.length > 0;
  const legacy =
    !currentUser &&
    !location.state?.startUrl &&
    legacyId?.startsWith("pending-") &&
    (params.has("submissionId") || resume?.phase !== "wizard");
  return (
    <AppShell eyebrowLabel={null} hideSiteHeader={!published && !limit && !legacy}>
      {published ? (
        <Published test={published} guest={!!currentUser?.isGuest} first={owned.length === 1} />
      ) : limit ? (
        <VerificationFlowShell title="You already have a test">
          <Stack>
            <p>
              Claim {owned[0].productName} with email to create more tests and keep your recordings
              and credits.
            </p>
            <Cluster>
              <Link to="/claim">Claim with email</Link>
              <Link to="/my-tests">My tests</Link>
            </Cluster>
          </Stack>
        </VerificationFlowShell>
      ) : legacy &&
        (params.get("phase") === "verify-email" ||
          resume?.phase === "email" ||
          !challenge?.submissionId) ? (
        <LegacyEmail submissionId={legacyId!} email={params.get("email") ?? resume?.email ?? ""} />
      ) : legacy && challenge?.submissionId ? (
        <Navigate to="/verify" replace />
      ) : (
        <Creator
          ownerId={currentUser?.id ?? null}
          guest={!currentUser || !!currentUser.isGuest}
          previous={owned.find((s) => s.status === "live" && s.isOpenForMoreTests)?.productName}
        />
      )}
    </AppShell>
  );
}

function Creator({
  ownerId,
  guest,
  previous,
}: {
  ownerId: string | null;
  guest: boolean;
  previous?: string;
}) {
  const { createSubmission } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [initial] = useState(() => {
    const resume = getSubmitFlowResume();
    const startUrl = location.state?.startUrl;
    const fresh = createDefaultDraft(params.get("productName") ?? "");
    if (
      resume &&
      resume.phase === "wizard" &&
      (!startUrl || startUrl === resume.draft.accessLinks?.website) &&
      ((resume.ownerId ?? null) === ownerId || (guest && !resume.ownerId))
    ) {
      const next = resume.version === 3 ? resume.draft : normalizeResumeDraft(resume.draft);
      return {
        draft: next,
        step:
          resume.version === 3
            ? resume.currentStep
            : validateDestination(next.accessLinks.website ?? "").valid
              ? 1
              : 0,
        requestId: resume.requestId,
        analyzedUrl: resume.analyzedUrl,
        hasGeneratedSteps: resume.hasGeneratedSteps,
      };
    }
    if (typeof startUrl === "string" && validateDestination(startUrl).valid)
      return { draft: { ...fresh, accessLinks: { website: startUrl } }, step: 1 };
    return { draft: fresh, step: 0 };
  });
  const [requestId] = useState(() => initial.requestId ?? crypto.randomUUID());
  const [draft, setDraft] = useState(initial.draft);
  // Older review drafts could be saved with an unfinished instruction.
  const [currentStep, setCurrentStep] = useState(() =>
    initial.step === 2 && initial.draft.instructionSteps.some((step) => !step.trim())
      ? 1
      : initial.step,
  );
  const [analyzedUrl, setAnalyzedUrl] = useState(initial.analyzedUrl ?? "");
  const [hasGeneratedSteps, setHasGeneratedSteps] = useState(initial.hasGeneratedSteps === true);
  const [formErrors, setFormErrors] = useState<FormSummaryItem[]>([]);
  const [selectedAdditionalKind, setSelectedAdditionalKind] = useState<AdditionalLinkKind>("ios");
  const [working, setWorking] = useState<"steps" | "details" | "publish" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState("");
  const formSummaryRef = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<AbortController | null>(null);
  const published = useRef(false);
  const url = draft.accessLinks.website ?? "";

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (location.state?.startUrl) navigate("/submit", { replace: true, state: null });
  }, [location.state, navigate]);
  useEffect(() => {
    if (published.current) return;
    if (
      !currentStep &&
      !draft.productName &&
      !draft.accessLinks.website &&
      !draft.instructionSteps.some(Boolean)
    )
      return;
    saveSubmitFlowResume({
      requestId,
      ownerId,
      analyzedUrl,
      hasGeneratedSteps,
      draft,
      currentStep,
      phase: "wizard",
      submissionId: null,
      email: "",
      updatedAt: new Date().toISOString(),
      generalQuestions: [],
      customQuestions: [],
      aiQuestions: [],
      hasGeneratedGeneralQuestions: false,
      aiQuestionStatus: "idle",
      aiQuestionError: "",
      aiQuestionNotice: "",
      aiQuestionSourceKey: null,
    });
  }, [draft, currentStep, requestId, ownerId, analyzedUrl, hasGeneratedSteps]);
  useEffect(() => {
    trackEventOncePerSession(
      "submit_step_viewed",
      { stepIndex: currentStep, stepName: steps[currentStep] },
      `submit_step_viewed:v3:${currentStep}`,
    );
  }, [currentStep]);

  const activeAdditionalKinds = useMemo(
    () => additionalLinkKinds.filter((kind) => draft.accessLinks[kind] !== undefined),
    [draft.accessLinks],
  );
  const availableAdditionalKinds = useMemo(
    () => additionalLinkKinds.filter((kind) => !activeAdditionalKinds.includes(kind)),
    [activeAdditionalKinds],
  );
  useEffect(() => {
    if (
      availableAdditionalKinds.length > 0 &&
      !availableAdditionalKinds.includes(selectedAdditionalKind)
    ) {
      setSelectedAdditionalKind(availableAdditionalKinds[0]);
    }
  }, [availableAdditionalKinds, selectedAdditionalKind]);

  const clearErrors = () => setFormErrors([]);

  const updateDraft = (next: Partial<SubmissionDraft>) => {
    clearErrors();
    setDraft((current) => ({ ...current, ...next }));
  };

  const updateAccessLinks = (nextAccessLinks: AccessLinks) => {
    clearErrors();
    setDraft((current) => ({
      ...current,
      accessLinks: nextAccessLinks,
      productTypes: productTypesFromAccessLinks(nextAccessLinks),
    }));
  };

  const updateInstructionStep = (index: number, value: string) => {
    clearErrors();
    setDraft((current) => {
      const instructionSteps = current.instructionSteps.map((step, stepIndex) =>
        stepIndex === index ? value : step,
      );
      return {
        ...current,
        instructionSteps,
        instructions: serializeInstructionSteps(instructionSteps),
      };
    });
  };

  const addInstructionStep = () => {
    if (draft.instructionSteps.length >= MAX_INSTRUCTION_STEPS) return;

    const nextIndex = draft.instructionSteps.length;
    clearErrors();
    setDraft((current) => ({
      ...current,
      instructionSteps: [...current.instructionSteps, ""],
    }));
    window.requestAnimationFrame(() =>
      document.getElementById(`instruction-step-${nextIndex}`)?.focus(),
    );
  };

  const removeInstructionStep = (index: number) => {
    clearErrors();
    setDraft((current) => {
      const instructionSteps = current.instructionSteps.filter(
        (_, stepIndex) => stepIndex !== index,
      );
      return {
        ...current,
        instructionSteps,
        instructions: serializeInstructionSteps(instructionSteps),
      };
    });
  };

  const addAdditionalLink = () => {
    if (!availableAdditionalKinds.includes(selectedAdditionalKind)) return;

    const nextAccessLinks: AccessLinks = { ...draft.accessLinks };
    if (selectedAdditionalKind === "other") {
      nextAccessLinks.other = { label: "", url: "" };
    } else {
      nextAccessLinks[selectedAdditionalKind] = "";
    }
    updateAccessLinks(nextAccessLinks);
    window.requestAnimationFrame(() => {
      const targetId =
        selectedAdditionalKind === "other" ? "other-link-label" : `${selectedAdditionalKind}-link`;
      document.getElementById(targetId)?.focus();
    });
  };

  const removeAdditionalLink = (kind: AdditionalLinkKind) => {
    const nextAccessLinks = { ...draft.accessLinks };
    delete nextAccessLinks[kind];
    updateAccessLinks(nextAccessLinks);
  };

  const getFieldError = (fieldId: string) =>
    formErrors.find((item) => item.fieldId === fieldId)?.message;

  const validateStep = (step: number): FormSummaryItem[] => {
    if (step === 0) {
      return draft.productName.trim()
        ? []
        : [{ fieldId: "app-name", message: "Add an app name to continue." }];
    }

    if (step === 1) {
      const errors: FormSummaryItem[] = [];
      const website = draft.accessLinks.website ?? "";
      const websiteValidation = validateDestination(website);

      if (!website.trim() || !websiteValidation.valid) {
        errors.push({
          fieldId: "website-link",
          message: website.trim()
            ? websiteValidation.message
            : "Add a public website link for testers.",
        });
      }

      if (currentStep === 0) return errors;
      activeAdditionalKinds.forEach((kind) => {
        if (kind === "other") {
          if (!draft.accessLinks.other?.label.trim()) {
            errors.push({ fieldId: "other-link-label", message: "Add a name for the Other link." });
          }
          const url = draft.accessLinks.other?.url ?? "";
          const validation = validateDestination(url);
          if (!url.trim() || !validation.valid) {
            errors.push({
              fieldId: "other-link",
              message: url.trim() ? validation.message : "Add a public URL for the Other link.",
            });
          }
          return;
        }

        const url = draft.accessLinks[kind] ?? "";
        const validation = validateDestination(url);
        if (!url.trim() || !validation.valid) {
          errors.push({
            fieldId: `${kind}-link`,
            message: url.trim()
              ? validation.message
              : `Add a public ${additionalLinkLabels[kind]} link or remove this field.`,
          });
        }
      });

      return errors;
    }

    if (step === 2) {
      return draft.instructionSteps.flatMap((instruction, index) =>
        instruction.trim()
          ? []
          : [
              {
                fieldId: `instruction-step-${index}`,
                message: `Add a task for Step ${index + 1} or remove it.`,
              },
            ],
      );
    }

    return [];
  };

  const showValidation = (errors: FormSummaryItem[]) => {
    setFormErrors(errors);
    window.requestAnimationFrame(() => formSummaryRef.current?.focus());
  };

  function go(step: number) {
    clearErrors();
    setFailed("");
    setCurrentStep(step);
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function review(includeSteps: boolean) {
    if (working || pending.current) return;
    if (!includeSteps && (analyzedUrl === url || (draft.productName && draft.description))) {
      go(2);
      return;
    }
    setFailed("");
    setNotice("");
    clearErrors();
    const controller = new AbortController();
    pending.current = controller;
    setWorking(includeSteps ? "steps" : "details");
    try {
      const result = await suggestTest(normalizeAccessUrl(url), includeSteps, controller.signal);
      if (controller.signal.aborted) return;
      updateDraft({
        productName: draft.productName || result.productName,
        description: draft.description || result.description,
        ...(includeSteps
          ? {
              instructionSteps: result.instructionSteps,
              instructions: serializeInstructionSteps(result.instructionSteps),
            }
          : {}),
      });
      setAnalyzedUrl(url);
      if (includeSteps) {
        setHasGeneratedSteps(true);
        requestAnimationFrame(() => document.getElementById("instruction-step-0")?.focus());
      } else {
        setNotice("AI suggested app details. Check them before publishing.");
        go(2);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setNotice(draftErrorMessage(error));
      if (!includeSteps) {
        if (!draft.productName)
          updateDraft({ productName: suggestedName(normalizeAccessUrl(url)) });
        go(2);
      }
    } finally {
      pending.current = null;
      setWorking(null);
    }
  }
  async function next() {
    if (working || published.current) return;
    const errors =
      currentStep === 2
        ? [...validateStep(0), ...validateStep(1), ...validateStep(2)]
        : validateStep(currentStep + 1);
    if (errors.length) {
      showValidation(errors);
      return;
    }
    if (currentStep === 0) {
      const normalized = normalizeAccessUrl(url);
      updateAccessLinks({ ...draft.accessLinks, website: normalized });
      setNotice("");
      go(1);
      return;
    }
    if (currentStep === 1) {
      await review(false);
      return;
    }
    published.current = true;
    setFailed("");
    setWorking("publish");
    try {
      const accessLinks = normalizeAccessLinks(draft.accessLinks);
      for (const key of ["website", "ios", "android", "figma"] as const) {
        if (accessLinks[key]) accessLinks[key] = normalizeAccessUrl(accessLinks[key]);
      }
      if (accessLinks.other)
        accessLinks.other = {
          ...accessLinks.other,
          url: normalizeAccessUrl(accessLinks.other.url),
        };
      const result = await createSubmission(
        {
          ...draft,
          accessLinks,
          productTypes: productTypesFromAccessLinks(accessLinks),
          requiresRecording: true,
          questionMode: "general",
          instructions: serializeInstructionSteps(draft.instructionSteps),
        },
        requestId,
      );
      trackEvent("product_name_entered", { source: "submit_flow" });
      clearSubmitFlowResume();
      navigate("/submit?created=" + encodeURIComponent(result.id), { replace: true });
    } catch (error) {
      published.current = false;
      setWorking(null);
      setFailed(
        error instanceof Error ? error.message : "We couldn't publish this test. Try again.",
      );
    }
  }

  return (
    <>
      <div className={styles.wizard}>
        <Test4TestBrand className={styles.brand} />
        <Stepper
          steps={steps.map((label, i) => ({ label, id: String(i) }))}
          currentStep={String(currentStep)}
          variant="numbers-only"
        />
        <Surface tone="raised">
          <form
            className={currentStep === 1 ? styles.instructions : styles.stack}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void next();
            }}
          >
            <h1 className={styles.heading} ref={heading} tabIndex={-1}>
              {
                [
                  "Where can testers open your app?",
                  "Give testers tasks or ask questions",
                  "Review your test",
                ][currentStep]
              }
            </h1>
            <FormSummary ref={formSummaryRef} items={formErrors} title="Check your test" />
            {currentStep === 2 && analyzedUrl && analyzedUrl !== url ? (
              <Alert>You changed the app link. Check that the details and tasks still match.</Alert>
            ) : notice ? (
              <Alert>{notice}</Alert>
            ) : null}
            {failed && <Alert tone="danger">{failed}</Alert>}
            <fieldset disabled={!!working} className={styles.stack}>
              <legend className="ds-sr-only">{steps[currentStep]}</legend>
              {currentStep === 2 && (
                <>
                  <TextField
                    id="app-name"
                    label="App name"
                    maxLength={120}
                    value={draft.productName}
                    onChange={(event) => updateDraft({ productName: event.target.value })}
                    placeholder="Palette Pilot"
                    error={getFieldError("app-name")}
                    required
                  />
                  <Textarea
                    id="app-description"
                    label="Short app description visible to testers (optional)"
                    maxLength={2000}
                    rows={2}
                    value={draft.description}
                    onChange={(event) => updateDraft({ description: event.target.value })}
                    placeholder="What does your app help people do?"
                  />
                </>
              )}
              {currentStep !== 1 && (
                <>
                  <TextField
                    id="website-link"
                    type="url"
                    label="Paste your app, website or prototype link"
                    value={draft.accessLinks.website ?? ""}
                    onChange={(event) =>
                      updateAccessLinks({ ...draft.accessLinks, website: event.target.value })
                    }
                    placeholder={accessLinkPlaceholder("website")}
                    error={getFieldError("website-link")}
                    required
                  />
                  {currentStep === 2 && (
                    <div className={styles.stack}>
                      {activeAdditionalKinds.map((kind) => {
                        if (kind === "other") {
                          return (
                            <div className={styles.linkRow} key={kind}>
                              <div className={styles.linkFields}>
                                <TextField
                                  id="other-link-label"
                                  label="Other link name"
                                  value={draft.accessLinks.other?.label ?? ""}
                                  onChange={(event) =>
                                    updateAccessLinks({
                                      ...draft.accessLinks,
                                      other: {
                                        label: event.target.value,
                                        url: draft.accessLinks.other?.url ?? "",
                                      },
                                    })
                                  }
                                  placeholder="Interactive prototype"
                                  error={getFieldError("other-link-label")}
                                  required
                                />
                                <TextField
                                  id="other-link"
                                  type="url"
                                  label="Other link URL"
                                  value={draft.accessLinks.other?.url ?? ""}
                                  onChange={(event) =>
                                    updateAccessLinks({
                                      ...draft.accessLinks,
                                      other: {
                                        label: draft.accessLinks.other?.label ?? "",
                                        url: event.target.value,
                                      },
                                    })
                                  }
                                  placeholder={accessLinkPlaceholder("other")}
                                  error={getFieldError("other-link")}
                                  required
                                />
                              </div>
                              <IconButton
                                type="button"
                                label="Remove Other link"
                                variant="danger"
                                onClick={() => removeAdditionalLink(kind)}
                              >
                                <Trash2 size={16} />
                              </IconButton>
                            </div>
                          );
                        }

                        return (
                          <div className={styles.linkRow} key={kind}>
                            <div className={styles.linkFields}>
                              <TextField
                                id={`${kind}-link`}
                                type="url"
                                label={accessLinkFieldLabel(kind)}
                                value={draft.accessLinks[kind] ?? ""}
                                onChange={(event) =>
                                  updateAccessLinks({
                                    ...draft.accessLinks,
                                    [kind]: event.target.value,
                                  })
                                }
                                placeholder={accessLinkPlaceholder(kind)}
                                error={getFieldError(`${kind}-link`)}
                                required
                              />
                            </div>
                            <IconButton
                              type="button"
                              label={`Remove ${additionalLinkLabels[kind]} link`}
                              variant="danger"
                              onClick={() => removeAdditionalLink(kind)}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          </div>
                        );
                      })}

                      {availableAdditionalKinds.length > 0 ? (
                        <div className={styles.addLink}>
                          <Select
                            label="Additional link type"
                            value={selectedAdditionalKind}
                            onChange={(event) =>
                              setSelectedAdditionalKind(event.target.value as AdditionalLinkKind)
                            }
                          >
                            {availableAdditionalKinds.map((kind) => (
                              <option key={kind} value={kind}>
                                {additionalLinkLabels[kind]}
                              </option>
                            ))}
                          </Select>
                          <Button type="button" variant="secondary" onClick={addAdditionalLink}>
                            <Plus size={16} />
                            Add another link
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </>
              )}
              {currentStep === 1 && (
                <>
                  <div className={styles.draftPanel}>
                    <Stack className={styles.draftCopy} gap="xs">
                      <strong>Need a starting point?</strong>
                      <span id="draft-help">Generate them based on your link</span>
                    </Stack>
                    <Button
                      variant="secondary"
                      type="button"
                      aria-describedby="draft-help"
                      loading={working === "steps"}
                      loadingLabel="Reading your app…"
                      onClick={() =>
                        draft.instructionSteps.some((s) => s.trim())
                          ? setConfirm(true)
                          : void review(true)
                      }
                    >
                      <Sparkles size={16} aria-hidden="true" />
                      {hasGeneratedSteps ? "Generate again" : "Draft steps with AI"}
                    </Button>
                  </div>
                  <Stack gap="sm">
                    <div className={styles.instructionList}>
                      {draft.instructionSteps.map((instruction, index) => (
                        <div className={styles.instructionRow} key={`instruction-${index}`}>
                          <div className={styles.instructionField}>
                            <Textarea
                              id={`instruction-step-${index}`}
                              label={`Step ${index + 1}`}
                              maxLength={2000}
                              rows={3}
                              value={instruction}
                              onChange={(event) => updateInstructionStep(index, event.target.value)}
                              placeholder={
                                index === 0
                                  ? "Browse the homepage and tell us what you think the app does."
                                  : "Describe the next task for the tester."
                              }
                              error={getFieldError(`instruction-step-${index}`)}
                              required
                            />
                          </div>
                          {index > 0 ? (
                            <IconButton
                              type="button"
                              label={`Remove Step ${index + 1}`}
                              variant="danger"
                              onClick={() => removeInstructionStep(index)}
                            >
                              <Trash2 size={16} />
                            </IconButton>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    {draft.instructionSteps.length < MAX_INSTRUCTION_STEPS ? (
                      <Button
                        className={styles.addStep}
                        type="button"
                        variant="quiet"
                        onClick={addInstructionStep}
                      >
                        <Plus size={16} aria-hidden="true" />
                        Add another step
                      </Button>
                    ) : (
                      <Alert>Five steps is the maximum for a focused tester task.</Alert>
                    )}
                  </Stack>
                </>
              )}
            </fieldset>
            {currentStep === 2 && !guest && previous && (
              <p className={styles.note}>
                This replaces {previous} on Earn. Its share link will keep working.
              </p>
            )}
            <div className={styles.actions}>
              <Button
                variant="secondary"
                type="button"
                disabled={!!working}
                onClick={() => (currentStep ? go(currentStep - 1) : navigate("/"))}
              >
                Back
              </Button>
              <Button
                type="submit"
                disabled={!!working}
                loading={working === "details" || working === "publish"}
                loadingLabel={working === "publish" ? "Creating test…" : "Reading app…"}
              >
                {["Continue", "Review test", "Create my test"][currentStep]}{" "}
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </div>
            <span className="ds-sr-only" role="status">
              {working === "publish"
                ? "Creating test"
                : working
                  ? "Reading the public app page"
                  : ""}
            </span>
          </form>
        </Surface>
      </div>
      <Dialog title="Replace your steps?" open={confirm} onOpenChange={setConfirm}>
        <Stack>
          <p>Your current instructions will be replaced only if AI can suggest three new steps.</p>
          <Cluster>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Keep my steps
            </Button>
            <Button
              onClick={() => {
                setConfirm(false);
                void review(true);
              }}
            >
              Replace steps
            </Button>
          </Cluster>
        </Stack>
      </Dialog>
    </>
  );
}
