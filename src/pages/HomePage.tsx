import { ArrowRight, Link2, Check, Globe, Minus, PanelsTopLeft, Plus, Star } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  Card,
  Cluster,
  Container,
  EarnTestCard,
  Grid,
  Link,
  Section,
  Stack,
  Test4TestMark,
  TextField,
  Surface,
  FormSummary,
  tokens,
} from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { useAppState } from "../context/AppStateContext";
import { loadHomeTrustedLogos, productInitials } from "../lib/homeTrustedLogos";
import {
  type HomeTrustedSubmission,
  loadHomeTrustedSubmissions,
  selectFixtureHomeTrustedSubmissions,
} from "../lib/homeTrustedSubmissions";
import {
  defaultImage,
  getAbsoluteUrl,
  siteTitle,
  siteUrl,
  usePageMetadata,
} from "../lib/pageMetadata";
import { validateDestination } from "../lib/testCreator";
import { getSubmitFlowResume } from "../lib/pendingSubmission";
import styles from "./HomePage.module.css";
import { useHomeSubmittedTestCount } from "./useHomeSubmittedTestCount";

const homeOrganizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: siteTitle,
  url: siteUrl,
  logo: {
    "@type": "ImageObject",
    url: getAbsoluteUrl(defaultImage),
  },
};

// Retained for possible future reuse. Vite removes these false branches from production builds.
const showRetiredHomeSections = false;

interface HomeProcessStepProps {
  children: ReactNode;
  illustration: string;
}

function HomeProcessStep({ children, illustration }: HomeProcessStepProps) {
  return (
    <Card as="article" className={styles.step}>
      <img
        className={styles.processIllustration}
        src={illustration}
        alt=""
        aria-hidden="true"
        decoding="async"
        width={960}
        height={540}
      />
      <div className={styles.stepCopy}>{children}</div>
    </Card>
  );
}

function HomeBenefitCard({ children }: { children: ReactNode }) {
  return (
    <Card as="article" className={styles.benefit}>
      {children}
    </Card>
  );
}

interface HomeTestableProductProps {
  children: ReactNode;
  icon: ReactNode;
  title: string;
}

function HomeTestableProduct({ children, icon, title }: HomeTestableProductProps) {
  return (
    <Stack as="article" className={styles.testableProduct} gap="md">
      <span className={styles.testableProductMark} aria-hidden="true">
        {icon}
      </span>
      <Stack className={styles.testableProductCopy} gap="sm">
        <h3>{title}</h3>
        <p>{children}</p>
      </Stack>
    </Stack>
  );
}

function HomeMobilePlatformMarks() {
  return (
    <span className={styles.mobilePlatformMarks}>
      {/* ds-exception: home-platform-brand-marks */}
      <svg viewBox="6 2 17 23">
        <path d="M19.66 13.17c-.02-2.26 1.85-3.36 1.94-3.42-1.06-1.55-2.71-1.76-3.3-1.78-1.39-.15-2.74.83-3.45.83-.72 0-1.82-.81-2.99-.79-1.51.02-2.93.9-3.71 2.29-1.6 2.77-.41 6.84 1.13 9.08.77 1.1 1.67 2.33 2.84 2.29 1.14-.05 1.57-.73 2.96-.73 1.38 0 1.77.73 2.96.7 1.23-.02 2-1.1 2.74-2.21.89-1.27 1.25-2.53 1.27-2.59-.03-.01-2.37-.92-2.39-3.67Zm-2.26-6.67c.62-.77 1.04-1.81.93-2.87-.9.04-2.03.62-2.68 1.37-.58.66-1.09 1.74-.96 2.76 1.02.08 2.07-.52 2.71-1.26Z" />
      </svg>
      {/* ds-exception: home-platform-brand-marks */}
      <svg viewBox="0 0 28 28">
        <path d="m8.1 7.2-1.8-2.6a.8.8 0 0 1 .2-1.1.8.8 0 0 1 1.1.2l1.9 2.7A10.6 10.6 0 0 1 14 5.2c1.6 0 3.1.4 4.5 1.1l1.9-2.7a.8.8 0 0 1 1.1-.2.8.8 0 0 1 .2 1.1l-1.8 2.6A8.4 8.4 0 0 1 23 13H5a8.4 8.4 0 0 1 3.1-5.8ZM10 9.3a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm8 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM5 14.5h18v7.2c0 1.2-1 2.1-2.1 2.1h-1.1V27h-2.5v-3.2h-6.6V27H8.2v-3.2H7.1c-1.2 0-2.1-1-2.1-2.1v-7.2Zm-3 0h2v7.2a1 1 0 0 1-2 0v-7.2Zm22 0h2v7.2a1 1 0 0 1-2 0v-7.2Z" />
      </svg>
    </span>
  );
}

function HomeTrustedLogo({ name, url }: { name: string; url: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <span className={styles.trustedByLogo} aria-hidden="true" data-testid="home-trusted-logo">
      {!loaded || failed ? <span>{productInitials(name)}</span> : null}
      {url && !failed ? (
        <img
          alt=""
          className={loaded ? styles.trustedByLogoImage : styles.trustedByLogoLoading}
          decoding="async"
          src={url}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

function HomeTrustedTestCard({
  submission,
  logoUrl,
  duplicate,
}: {
  submission: HomeTrustedSubmission;
  logoUrl: string | null;
  duplicate: boolean;
}) {
  const displayName =
    submission.id === "3e7dee0a-ab78-40c9-a5aa-56b0bbafc374" ? "Pinch" : submission.productName;

  return (
    <EarnTestCard
      className={styles.trustedByCard}
      title={
        <Link
          aria-label={`Open ${displayName} test`}
          aria-description="Opens in a new tab"
          className={`${styles.trustedByCardTitle} ${styles.trustedByOpenLink}`}
          title={`Open ${displayName} test (opens in a new tab)`}
          to={`/test/${submission.id}`}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={duplicate ? -1 : undefined}
        >
          <HomeTrustedLogo key={logoUrl ?? "initials"} name={displayName} url={logoUrl} />
          <span className={styles.trustedByProductName}>{displayName}</span>
        </Link>
      }
      description={null}
      badges={[]}
    />
  );
}

function HomeTrustedBySection({
  submissions,
  submittedTestCount,
}: {
  submissions: HomeTrustedSubmission[];
  submittedTestCount: number | null;
}) {
  const shouldAnimate = submissions.length > 1;
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const primaryListRef = useRef<HTMLOListElement>(null);
  const [sequenceCopies, setSequenceCopies] = useState(2);
  const [logos, setLogos] = useState<Record<string, string | null>>({});

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const primaryList = primaryListRef.current;
    if (!shouldAnimate || !viewport || !track || !primaryList) return;

    const measure = () => {
      const gap = Number.parseFloat(window.getComputedStyle(track).columnGap);
      const sequenceWidth = primaryList.getBoundingClientRect().width + gap;
      if (!(sequenceWidth > 0) || viewport.clientWidth === 0) return;

      // ds-exception: runtime-measurements
      track.style.setProperty("--home-trusted-by-cycle-width", `${sequenceWidth}px`);
      setSequenceCopies(Math.ceil(viewport.clientWidth / sequenceWidth) + 2);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(primaryList);
    measure();
    return () => observer.disconnect();
  }, [shouldAnimate, submissions]);

  useEffect(() => {
    const controller = new AbortController();
    void loadHomeTrustedLogos(submissions, controller.signal)
      .then((nextLogos) => {
        if (!controller.signal.aborted) setLogos(nextLogos);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLogos({});
      });
    return () => controller.abort();
  }, [submissions]);

  if (submissions.length === 0) return null;

  const renderCards = (duplicate: boolean) =>
    submissions.map((submission, index) => (
      <li
        className={styles.trustedByItem}
        key={`${duplicate ? "duplicate" : "primary"}-${submission.id}`}
      >
        <HomeTrustedTestCard
          submission={submission}
          logoUrl={logos[submission.id] ?? null}
          duplicate={duplicate}
        />
        {!duplicate ? (
          <span className="ds-sr-only">
            Rank {index + 1} of {submissions.length}
          </span>
        ) : null}
      </li>
    ));

  return (
    <Section
      className={styles.trustedBy}
      aria-labelledby="home-trusted-by-title"
      data-testid="home-trusted-by-section"
    >
      <div
        className={styles.trustedByViewport}
        ref={viewportRef}
        data-contained-horizontal-overflow="true"
        data-testid="home-trusted-by-viewport"
      >
        <div
          className={`${styles.trustedByTrack}${
            shouldAnimate ? "" : ` ${styles.trustedByTrackStatic}`
          }`}
          data-testid="home-trusted-by-track"
          ref={trackRef}
        >
          {shouldAnimate ? (
            <ol
              className={`${styles.trustedByList} ${styles.trustedByDuplicate}`}
              aria-hidden="true"
            >
              {renderCards(true)}
            </ol>
          ) : null}
          <ol
            className={styles.trustedByList}
            aria-label="Top tests available on Earn"
            ref={primaryListRef}
          >
            {renderCards(false)}
          </ol>
          {shouldAnimate
            ? Array.from({ length: sequenceCopies - 2 }, (_, index) => (
                <ol
                  className={`${styles.trustedByList} ${styles.trustedByDuplicate}`}
                  aria-hidden="true"
                  key={`trailing-sequence-${index}`}
                >
                  {renderCards(true)}
                </ol>
              ))
            : null}
        </div>
      </div>
      <Container>
        <h2 className={styles.trustedByCaption} id="home-trusted-by-title">
          Trusted by{" "}
          {submittedTestCount === null ? "" : `${submittedTestCount.toLocaleString("en-US")}+ `}
          global startups {/* ds-exception: home-trust-caption-stars */}
          <span className={styles.trustedByStars} aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => (
              <Star key={index} size={16} />
            ))}
          </span>
        </h2>
      </Container>
    </Section>
  );
}

const homeHowItWorksSteps = [
  {
    title: "Create your test",
    description: "Paste a link and write your own steps or let AI suggest them.",
    image: "/images/home-step-create-test-actual.webp",
    screenshot: { x: 68, y: 185, width: 1312, height: 845, radius: 26 },
  },
  {
    title: "Get testers",
    description:
      "Share your test to unlimited users or earn credits by testing other founder's tests",
    image: "/images/home-step-get-testers-actual.webp",
    screenshot: { x: 33, y: 184, width: 1383, height: 734, radius: 30 },
  },
  {
    title: "Gain insights",
    description:
      "Manage every insight from one dashboard. Watch your tests, clip or export it to your favorite LLM",
    image: "/images/home-step-gain-insights-actual.webp",
    screenshot: { x: 39, y: 138, width: 1370, height: 849, radius: 26 },
  },
] as const;

// ds-exception: home-how-it-works-mobile-autoplay
const homeHowItWorksHoldMs = 5000;
const homeHowItWorksFadeMs = tokens["semantic.motion.interaction.duration"].dtcgValue.value * 3;

function HomeHowItWorksSection() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const maskId = useId();
  const [activeStep, setActiveStep] = useState(0);
  const [backgroundPlaying, setBackgroundPlaying] = useState(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const media = Array.from(viewport.querySelectorAll<HTMLElement>("[data-how-it-works-media]"));
    const alignBackgrounds = () => {
      const bounds = viewport.getBoundingClientRect();
      for (const frame of media) {
        const frameBounds = frame.getBoundingClientRect();
        // ds-exception: runtime-measurements
        frame.style.setProperty("--home-how-flow-width", `${bounds.width}px`);
        frame.style.setProperty("--home-how-flow-left", `${bounds.left - frameBounds.left}px`);
      }
    };
    const observer = new ResizeObserver(alignBackgrounds);
    observer.observe(viewport);
    media.forEach((frame) => observer.observe(frame));
    alignBackgrounds();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const desktop = window.matchMedia(
      `(min-width: ${tokens["primitive.breakpoint.medium"].value})`,
    );
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const forcedColors = window.matchMedia("(forced-colors: active)");
    let inView = false;
    let timer: number | undefined;
    const shouldPlay = () =>
      inView && !document.hidden && !desktop.matches && !reducedMotion.matches;
    const advance = () => {
      if (!shouldPlay()) return;
      setActiveStep((current) => (current + 1) % homeHowItWorksSteps.length);
      // Each incoming card gets a full reading interval after its fade finishes.
      timer = window.setTimeout(advance, homeHowItWorksFadeMs + homeHowItWorksHoldMs);
    };
    const updatePlayback = () => {
      window.clearTimeout(timer);
      setBackgroundPlaying(
        inView && !document.hidden && !reducedMotion.matches && !forcedColors.matches,
      );
      if (shouldPlay()) timer = window.setTimeout(advance, homeHowItWorksHoldMs);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (inView === entry.isIntersecting) return;
      inView = entry.isIntersecting;
      updatePlayback();
    });

    observer.observe(viewport);
    desktop.addEventListener("change", updatePlayback);
    reducedMotion.addEventListener("change", updatePlayback);
    forcedColors.addEventListener("change", updatePlayback);
    document.addEventListener("visibilitychange", updatePlayback);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      desktop.removeEventListener("change", updatePlayback);
      reducedMotion.removeEventListener("change", updatePlayback);
      forcedColors.removeEventListener("change", updatePlayback);
      document.removeEventListener("visibilitychange", updatePlayback);
    };
  }, []);

  return (
    <Section
      aria-labelledby="home-how-it-works-title"
      data-background-playing={backgroundPlaying}
      data-testid="home-how-it-works-section"
    >
      {/* ds-exception: home-how-it-works-flow-background */}
      <svg aria-hidden="true" className={styles.howItWorksClipDefinitions} focusable="false">
        <defs>
          {homeHowItWorksSteps.map((step, index) => (
            <clipPath clipPathUnits="objectBoundingBox" id={`${maskId}-${index}`} key={step.title}>
              <rect
                x={step.screenshot.x / 1448}
                y={step.screenshot.y / 1086}
                width={step.screenshot.width / 1448}
                height={step.screenshot.height / 1086}
                rx={step.screenshot.radius / 1448}
                ry={step.screenshot.radius / 1086}
              />
              {index === 0 ? (
                <>
                  {[588, 724, 860].map((center) => (
                    <ellipse
                      key={center}
                      cx={center / 1448}
                      cy={99 / 1086}
                      rx={35 / 1448}
                      ry={35 / 1086}
                    />
                  ))}
                  <rect x={622 / 1448} y={98 / 1086} width={68 / 1448} height={2 / 1086} />
                  <rect x={758 / 1448} y={98 / 1086} width={68 / 1448} height={2 / 1086} />
                </>
              ) : null}
            </clipPath>
          ))}
        </defs>
      </svg>
      <Stack className={styles.howItWorksContent} gap="xl">
        <h2 className={styles.howItWorksHeading} id="home-how-it-works-title">
          How it works
        </h2>
        <div className={styles.howItWorksViewport} ref={viewportRef}>
          <Grid as="ol" className={styles.howItWorksSteps} gap="lg" role="list">
            {homeHowItWorksSteps.map((step, index) => (
              <Stack
                as="li"
                className={styles.howItWorksStep}
                data-active={index === activeStep}
                gap="lg"
                key={step.title}
              >
                <div
                  className={styles.howItWorksMedia}
                  data-how-it-works-media
                  data-testid="home-how-it-works-media"
                >
                  <div
                    aria-hidden="true"
                    className={styles.howItWorksFlow}
                    data-contained-horizontal-overflow="true"
                    data-testid="home-how-it-works-flow"
                  >
                    <span className={styles.howItWorksFlowCyan} />
                    <span className={styles.howItWorksFlowMint} />
                    <span className={styles.howItWorksFlowYellow} />
                    <span className={styles.howItWorksFlowBlue} />
                  </div>
                  {/* ds-exception: home-how-it-works-flow-background */}
                  <img
                    alt=""
                    className={styles.howItWorksImage}
                    style={
                      { "--home-how-image-mask": `url("#${maskId}-${index}")` } as CSSProperties
                    }
                    decoding="async"
                    height={1086}
                    loading="lazy"
                    src={step.image}
                    width={1448}
                  />
                </div>
                <Stack className={styles.howItWorksCopy} gap="sm">
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </Stack>
              </Stack>
            ))}
          </Grid>
        </div>
      </Stack>
    </Section>
  );
}

const freeFeedbackMethods = [
  {
    title: "Earn credits by testing apps",
    description: "Earn credits 1:1 (we don't take a cut)",
    id: "home-test-other-founders-title",
    poster: "/videos/home-earn-credit-poster.webp",
    staticPoster: "/videos/home-earn-credit-static.webp",
    sources: [{ src: "/videos/home-earn-credit.mp4", type: "video/mp4" }],
    width: 1620,
    height: 1080,
  },
  {
    title: "Bring your own testers",
    description: "There are no limits - bring as many as you want",
    id: "home-bring-your-own-testers-title",
    poster: "/videos/home-share-test-poster.webp",
    staticPoster: "/videos/home-share-test-poster.webp",
    sources: [
      { src: "/videos/home-share-test.av1.mp4", type: 'video/mp4; codecs="av01.0.08M.08"' },
      { src: "/videos/home-share-test.mp4", type: "video/mp4" },
    ],
    width: 1440,
    height: 960,
  },
] as const;

function HomeFeedbackPreview({ method }: { method: (typeof freeFeedbackMethods)[number] }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(false);
  const [allowAutoplay, setAllowAutoplay] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (
      navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }
    ).connection;
    const updatePreferences = () => {
      setAllowAutoplay(!motion.matches && !connection?.saveData);
    };
    const updateVisibility = () => setPageVisible(!document.hidden);
    updatePreferences();
    updateVisibility();
    motion.addEventListener("change", updatePreferences);
    connection?.addEventListener("change", updatePreferences);
    document.addEventListener("visibilitychange", updateVisibility);
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(frame);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updatePreferences);
      connection?.removeEventListener("change", updatePreferences);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || failed) return;
    const shouldPlay = inView && pageVisible && allowAutoplay;
    if (!shouldPlay) {
      video.pause();
      return;
    }
    if (!loaded) {
      setLoaded(true);
      return;
    }
    // Source URLs are only attached on first playback, so preload cannot start early.
    if (!video.currentSrc) video.load();
    void video.play().catch(() => {
      // Autoplay restrictions leave a static preview in place.
    });
  }, [allowAutoplay, failed, inView, loaded, pageVisible]);

  return (
    <div className={`${styles.feedbackPreview} ${styles.feedbackVideoFrame}`} ref={frameRef}>
      {/* ds-exception: home-feedback-demo-media */}
      <img
        alt=""
        aria-hidden="true"
        className={styles.feedbackVideoPoster}
        decoding="async"
        height={method.height}
        loading="lazy"
        src={allowAutoplay && !failed ? method.poster : method.staticPoster}
        width={method.width}
      />
      {!failed ? (
        <>
          {/* ds-exception: home-feedback-demo-media */}
          <video
            aria-hidden="true"
            className={styles.feedbackVideo}
            data-ready={ready && allowAutoplay}
            height={method.height}
            loop
            muted
            playsInline
            preload="none"
            ref={videoRef}
            tabIndex={-1}
            width={method.width}
            onError={(event) => {
              // A failed source must still let the browser try the next codec.
              if (event.target === event.currentTarget) setFailed(true);
            }}
            onLoadedData={() => setReady(true)}
          >
            {loaded
              ? method.sources.map((source, index) => (
                  <source
                    key={source.src}
                    src={source.src}
                    type={source.type}
                    onError={() => {
                      if (index === method.sources.length - 1) setFailed(true);
                    }}
                  />
                ))
              : null}
          </video>
        </>
      ) : null}
    </div>
  );
}

function FreeFeedbackShowcase() {
  return (
    <Stack className={styles.freeFeedbackContent}>
      {freeFeedbackMethods.map((method) => (
        <Grid
          as="article"
          aria-labelledby={method.id}
          className={styles.feedbackMethod}
          key={method.id}
        >
          <HomeFeedbackPreview method={method} />
          <Stack className={styles.feedbackMethodCopy} gap="md">
            <h3 id={method.id}>{method.title}</h3>
            <p>{method.description}</p>
          </Stack>
        </Grid>
      ))}
    </Stack>
  );
}

const shopOwnerPortraits = [
  "/images/home-shop-owner-1.webp",
  "/images/home-shop-owner-2.webp",
  "/images/home-shop-owner-3.webp",
];

function HomeManagedRecruitmentSection({ onTryNow }: { onTryNow: () => void }) {
  return (
    <Section
      className={styles.managedRecruitment}
      aria-labelledby="home-managed-recruitment-title"
      data-testid="home-managed-recruitment-section"
    >
      <Stack className={styles.managedRecruitmentCopy} gap="md">
        <Cluster className={styles.managedPremiumLabel} gap="sm">
          <Test4TestMark className={styles.managedPremiumMark} />
          Test4Test Premium
        </Cluster>
        <h2 id="home-managed-recruitment-title">Reach the people you’re building for</h2>
        <p>
          Tell us who should try your app. Our AI agents find real users for you. They're not
          professional survey takers, they're actually experiencing the problem you're trying to
          solve.
        </p>
        <Button
          className={styles.managedRecruitmentCta}
          onClick={onTryNow}
          size="large"
          type="button"
        >
          Try now
          <ArrowRight aria-hidden="true" size={20} />
        </Button>
      </Stack>

      <Card as="figure" className={styles.managedAudience} raised>
        <Grid className={styles.managedPortraits} gap="sm">
          {shopOwnerPortraits.map((src) => (
            <img
              key={src}
              alt=""
              src={src}
              width={384}
              height={384}
              loading="lazy"
              decoding="async"
            />
          ))}
        </Grid>
        <figcaption>
          <h3>First time business owners</h3>
          <Stack as="ul" gap="sm" role="list">
            <li>
              <Check aria-hidden="true" size={20} />
              Struggles to setup social media ads
            </li>
            <li>
              <Check aria-hidden="true" size={20} />
              No idea what AI agents are
            </li>
            <li>
              <Check aria-hidden="true" size={20} />
              Just wants to sell their homemade products
            </li>
          </Stack>
        </figcaption>
      </Card>
    </Section>
  );
}

const homeFaq = [
  {
    question: "Is Test4Test free to use?",
    answer:
      'Yes. Test4Test is 100% free. You can recruit, view and export as many usability tests as you want. There are currently no limits. We believe that user feedback is the new "code" in the AI era and everyone should have access to it.',
  },
  {
    question: "Can I test a prototype before I launch?",
    answer:
      "Yes. You can link to anything, a prototype, website, app or even your Instagram account. The sky's the limit!",
  },
  {
    question: "What do I get after someone tests my app?",
    answer:
      "You get a recording. You can view it or export it to ChatGPT, Claude or another LLM. This is an important part to understanding your users and how to improve your app.",
  },
  {
    question: "How do I earn credits?",
    answer:
      'You can test another founder’s app on the "Earn" page. Each completed test earns one credit, which unlocks one recording from someone else. This helps founders exchange valuable feedback, while also ensuring their efforts don\'t go wasted.',
  },
  {
    question: "Can I invite my own testers?",
    answer:
      "Yes. Share your test link with anyone you’d like to invite. All feedback from your link is free to view and does not require any credits to unlock it.",
  },
  {
    question: "What’s included with Test4Test Premium?",
    answer:
      "Tell us who you want to reach. We recruit people from social media and online communities who are actively talking about the problem your app is trying to solve. All recordings are on a pay-per-view basis. You'll see a live preview and the conversation we used to recruit, then you'll choose to approve it or not.",
  },
];

function HomeFaqSection() {
  return (
    <Section className={styles.faq} aria-labelledby="home-faq-title">
      <h2 id="home-faq-title">Frequently asked questions</h2>
      <div className={styles.faqList}>
        {homeFaq.map(({ question, answer }, index) => (
          <details key={question} name="home-faq" open={index === 0}>
            <summary>
              {question}
              <span className={styles.faqIcon} aria-hidden="true">
                <Plus size={24} />
                <Minus size={24} />
              </span>
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
      <Cluster className={styles.faqContact} gap="sm">
        Still have questions?
        <Link external to="mailto:support@test4test.io">
          Email us
        </Link>
      </Cluster>
    </Section>
  );
}

const exampleRanks = [
  { rank: 1, name: "Your app", detail: "8 credits", current: true },
  { rank: 2, name: "FlowPilot", detail: "6 credits" },
  { rank: 3, name: "NoteNest", detail: "5 credits" },
  { rank: 4, name: "QuickCart", detail: "4 credits" },
];

function HeroIllustration() {
  return (
    <svg
      className={styles.art}
      viewBox="0 0 1280 320"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className={styles.tint}>
        <circle cx="125" cy="99" r="81" fill="currentColor" />
        <path
          fill="currentColor"
          d="M1032 180c0-59 51-99 123-99s104 48 104 103-34 106-117 106c-66 0-110-39-110-110Z"
        />
      </g>
      <g stroke="currentColor" strokeWidth="3">
        <path
          strokeDasharray="6 10"
          d="M142 146C258 242 56 303 58 219c1-57 87-14 45 16s-98-67 217 17M923 133c230-38 69 199 236 165 42-9 38-67-1-43-22 12-10 47 44 26 84-35 36-97-6-87"
        />
        <g transform="translate(96 74) rotate(7)">
          <path d="M-17 11l-27-4M-8-8l-19-20M12-16l-1-25" strokeWidth="5" />
          <path
            className={styles.deep}
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="6"
            d="M1 8l31 104 20-47 55-16Z"
          />
          <path
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="6"
            d="M1 0l31 104 20-47 55-16Z"
          />
          <path className={styles.paper} d="M16 16l33 13" />
        </g>
        <g transform="translate(1081 121) rotate(-9)">
          <path
            d="M34 7H118Q152 7 152 41V78Q152 112 118 112H57L18 139V108Q0 99 0 78V41Q0 7 34 7Z"
            fill="currentColor"
            strokeWidth="6"
          />
          <path
            className={styles.bubble}
            d="M34 0H118Q152 0 152 34V71Q152 105 118 105H57L18 132V101Q0 92 0 71V34Q0 0 34 0Z"
            strokeWidth="6"
          />
          <path
            strokeWidth="7"
            d="M26 48v10m13-23v34m13-19v6m13-33v60m13-44v28m13-37v46m13-29v12m13-23v34m13-23v12"
          />
          <path strokeWidth="5" d="M143-16l12-21m8 33 23-10m-18 30 20 4" />
        </g>
      </g>
    </svg>
  );
}

export function HomePage() {
  usePageMetadata({
    canonicalPath: "/",
    image: defaultImage,
    jsonLd: homeOrganizationJsonLd,
  });

  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const summary = useRef<HTMLDivElement>(null);
  const [resume] = useState(getSubmitFlowResume);
  const [trustedSubmissions, setTrustedSubmissions] = useState<HomeTrustedSubmission[]>([]);
  const { state, currentUser, isConfigured } = useAppState();
  const hasResumeSubmission =
    resume &&
    ((resume.ownerId ?? null) === (currentUser?.id ?? null) ||
      (currentUser?.isGuest && !resume.ownerId));
  const submittedTestCount = useHomeSubmittedTestCount(
    isConfigured,
    import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1"
      ? state.submissions.filter(
          (submission) =>
            submission.status === "live" &&
            state.users.some((user) => user.id === submission.userId && user.banStatus === "clear"),
        ).length
      : undefined,
  );
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const designSystemFixturesEnabled =
      import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1";

    if (designSystemFixturesEnabled) {
      setTrustedSubmissions(selectFixtureHomeTrustedSubmissions(state.submissions));
      return undefined;
    }

    if (!isConfigured) {
      setTrustedSubmissions([]);
      return undefined;
    }

    void loadHomeTrustedSubmissions()
      .then((submissions) => {
        if (!cancelled) setTrustedSubmissions(submissions);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Could not load homepage trusted tests.", error);
        setTrustedSubmissions([]);
      });

    return () => {
      cancelled = true;
    };
  }, [isConfigured, state.submissions]);

  const startSubmission = () => {
    const result = validateDestination(url);
    if (!result.valid) {
      setError(result.message);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    navigate("/submit", { state: { startUrl: result.url } });
  };

  return (
    <AppShell variant="marketing" contentWidth="viewport">
      <div className={styles.page}>
        <div className={styles.intro}>
          <Section className={styles.hero} aria-labelledby="home-hero-title">
            <Container>
              <div className={styles.head}>
                <h1 id="home-hero-title" className={styles.heroTitle}>
                  Free user testing <span>in seconds</span>
                </h1>
                <p className={styles.heroLead}>
                  The only 100% free UX platform with unlimited testing and no credit cards required
                </p>
              </div>
              <div className={styles.work}>
                <HeroIllustration />
                <Surface className={styles.sheet} padding="none" tone="raised">
                  <form
                    noValidate
                    onSubmit={(event) => {
                      event.preventDefault();
                      startSubmission();
                    }}
                  >
                    <FormSummary
                      ref={summary}
                      title="Check your link"
                      items={error ? [{ fieldId: "home-url", message: error }] : []}
                    />
                    <div className={styles.url}>
                      <TextField
                        id="home-url"
                        type="url"
                        autoComplete="url"
                        spellCheck={false}
                        aria-required="true"
                        label="Paste your app, website or prototype link"
                        placeholder="https://example.com"
                        value={url}
                        onChange={(event) => {
                          setUrl(event.target.value);
                          setError("");
                        }}
                        error={error}
                      />
                      <Link2 size={20} aria-hidden="true" />
                    </div>
                    <Cluster className={styles.heroActions}>
                      {hasResumeSubmission && <Link to="/submit">Continue draft</Link>}
                      <Button size="large" type="submit">
                        Generate test <ArrowRight aria-hidden="true" size={20} />
                      </Button>
                    </Cluster>
                  </form>
                </Surface>
              </div>
            </Container>
          </Section>

          <HomeTrustedBySection
            submissions={trustedSubmissions}
            submittedTestCount={submittedTestCount}
          />
          <svg
            className={styles.introWaves}
            viewBox="0 0 1774 370"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              className={styles.tint}
              fill="currentColor"
              d="M-4 73C220 84 447 167 754 167C1210 167 1490 18 1778 0V374H-4Z"
            />
            <path
              className={styles.middleWave}
              d="M-4 176C307 110 557 238 850 238C1170 238 1401 82 1778 87V374H-4Z"
            />
            <path
              fill="currentColor"
              d="M-4 270C353 220 536 366 908 366C1280 366 1506 315 1778 349V374H-4Z"
            />
            <path d="M-4 370C306 370 617 332 947 332C1329 332 1531 368 1778 368V374H-4Z" />
          </svg>
        </div>

        <Container>
          <div className={styles.pageSections}>
            <HomeHowItWorksSection />

            {showRetiredHomeSections ? (
              <Section className={styles.process} aria-labelledby="home-process-title">
                <Stack gap="xl">
                  <Stack className={styles.sectionHeading} gap="sm">
                    <h2 id="home-process-title">How it works</h2>
                    <p>One dashboard tracks every insight</p>
                  </Stack>
                  <Grid className={styles.processGrid}>
                    <HomeProcessStep illustration="/images/how-it-works-bring-testers.png">
                      <h3>Bring your own testers</h3>
                      <p>
                        Create a usability test in seconds. Add an app, instructions and share it.
                        It's 100% free - no credit cards required.
                      </p>
                    </HomeProcessStep>
                    <HomeProcessStep illustration="/images/how-it-works-test-credits.png">
                      <h3>Earn free test credits</h3>
                      <p>
                        Are you looking for quick user feedback? Earn credits 1:1 by testing out
                        other users apps. The more you test, the more feedback you'll receive.
                      </p>
                    </HomeProcessStep>
                    <HomeProcessStep illustration="/images/how-it-works-ai-testers.png">
                      <h3>Use AI to find testers</h3>
                      <p>
                        Use Test4Test's recruitment agents to find real users. They'll search social
                        media, forums and online communities, introducing you and your app. This is
                        perfect if you're looking for the purest form of user feedback.
                      </p>
                    </HomeProcessStep>
                  </Grid>
                </Stack>
              </Section>
            ) : null}

            <Section aria-labelledby="home-free-feedback-title" data-testid="free-feedback-section">
              <Stack className={styles.freeFeedbackSectionContent} gap="xl">
                <h2 className={styles.freeFeedbackHeading} id="home-free-feedback-title">
                  2 <s aria-hidden="true">paid</s> <span>free</span> ways to get feedback
                </h2>
                <FreeFeedbackShowcase />
              </Stack>
            </Section>

            <Section
              className={styles.testableProducts}
              aria-labelledby="home-testable-products-title"
              data-testid="home-testable-products-section"
            >
              <Stack className={styles.testableProductsContent} gap="xl">
                <Stack className={styles.testableProductsHeading} gap="sm">
                  <h2 id="home-testable-products-title">
                    <span>If you can link to it,</span> <span>you can test it</span>
                  </h2>
                  <p>
                    Founders, students, UX designers, product managers, or researchers — Test4Test
                    makes getting valuable insights free and easy
                  </p>
                </Stack>
                <Grid className={styles.testableProductsGrid} gap="xl">
                  <HomeTestableProduct
                    icon={<Globe aria-hidden="true" size={24} />}
                    title="Websites"
                  >
                    Test live websites, sites in development, password-protected pages, and even
                    competitors’ sites
                  </HomeTestableProduct>
                  <HomeTestableProduct
                    icon={<PanelsTopLeft aria-hidden="true" size={24} />}
                    title="Prototypes"
                  >
                    Test any prototype with a link — Figma, Adobe XD, Axure, Sketch, Balsamiq, and
                    others
                  </HomeTestableProduct>
                  <HomeTestableProduct icon={<HomeMobilePlatformMarks />} title="Mobile apps">
                    Test mobile apps on Android or iOS. Whether they're published or still in beta
                  </HomeTestableProduct>
                </Grid>
              </Stack>
            </Section>

            <HomeManagedRecruitmentSection
              onTryNow={() => (url.trim() ? startSubmission() : navigate("/submit"))}
            />

            {showRetiredHomeSections ? (
              <>
                <Section
                  className={styles.quality}
                  tone="subtle"
                  aria-labelledby="home-quality-title"
                >
                  <div className={styles.qualityGrid}>
                    <Stack className={styles.qualityCopy} gap="md">
                      <h2 id="home-quality-title">1 Test = 1 Credit</h2>
                      <p>
                        Every time you complete a test, someone will test-back your app. The more
                        you test, the more you&apos;ll rank up and the more feedback you&apos;ll
                        receive.
                      </p>
                    </Stack>
                    <Card className={styles.rankFrame}>
                      <div className={styles.rankHeader}>
                        <strong>Earn</strong>
                        <span>Example ranking</span>
                      </div>
                      <ol className={styles.rankList}>
                        {exampleRanks.map((item) => (
                          <li
                            className={item.current ? styles.currentRank : undefined}
                            key={item.name}
                          >
                            <span className={styles.rankNumber}>#{item.rank}</span>
                            <strong>{item.name}</strong>
                            <span>{item.detail}</span>
                          </li>
                        ))}
                      </ol>
                    </Card>
                  </div>
                </Section>

                <Section aria-labelledby="home-benefits-title">
                  <Stack gap="xl">
                    <Stack className={styles.sectionHeading} gap="sm">
                      <h2 id="home-benefits-title">Why Test4Test?</h2>
                    </Stack>
                    <Grid>
                      <HomeBenefitCard>
                        <h3>More Users</h3>
                        <p>
                          Users love trying new things and sometimes, they&apos;ll stick around.
                          Your first users are your most important users.
                        </p>
                      </HomeBenefitCard>
                      <HomeBenefitCard>
                        <h3>More Feedback</h3>
                        <p>
                          Have you ever gotten stuck and you&apos;re not sure what do next? User
                          feedback helps you think of things you&apos;ve never thought of before.
                        </p>
                      </HomeBenefitCard>
                      <HomeBenefitCard>
                        <h3>More Usage</h3>
                        <p>
                          Google and other search engines love how much time users spend on your
                          app. Your engagement will soar and you&apos;ll start ranking higher.
                        </p>
                      </HomeBenefitCard>
                    </Grid>
                  </Stack>
                </Section>
              </>
            ) : null}

            <HomeFaqSection />
          </div>
        </Container>
      </div>
    </AppShell>
  );
}
