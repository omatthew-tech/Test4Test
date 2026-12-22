import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Card } from "@test4test/design-system";
import { AppShell } from "../components/Layout";
import { testerMetadata, usePageMetadata } from "../lib/pageMetadata";
import styles from "./TesterLandingPage.module.css";

const earningsLine =
  "M6 92 C16 92 20 83 36 83 C51 83 57 87 71 83 S90 68 109 68 C124 68 129 77 151 76 C171 75 181 53 199 53 S220 57 236 54 C254 51 265 35 278 34 S304 45 321 42 C333 40 343 25 360 25 C375 25 385 27 396 19 S407 10 414 8";

export function TesterLandingPage() {
  usePageMetadata(testerMetadata);
  const navigate = useNavigate();

  return (
    <AppShell variant="marketing">
      <div className={styles.page}>
        <section className={styles.hero} aria-labelledby="tester-hero-title">
          <div className={styles.heroCopy}>
            <h1 id="tester-hero-title">
              Make over <span className={styles.rate}>$22/hour</span>{" "}
              <span className={styles.activity}>testing websites and apps</span>
            </h1>
            <p>Signing up is free and only takes a minute.</p>
            <Button
              size="large"
              className={styles.heroCta}
              onClick={() => navigate("/get-paid-to-test/signup")}
            >
              Get started
              <ArrowRight size={20} aria-hidden="true" />
            </Button>
          </div>

          <div className={styles.heroVisual}>
            <img
              className={styles.photo}
              src="/images/tester-at-home.webp"
              alt="A tester wearing headphones uses a laptop at home."
              width={1536}
              height={1024}
              fetchPriority="high"
            />
            <Card
              as="article"
              raised
              className={styles.earningsCard}
              aria-label="Example tester earnings"
            >
              <div className={styles.earningsHeader}>
                <div>
                  Your earnings
                  <strong>$186.50</strong>
                </div>
                <svg className={styles.earningsChart} viewBox="0 -8 430 116" aria-hidden="true">
                  <path className={styles.chartFill} d={`${earningsLine} V108 H6 Z`} />
                  <path
                    d={earningsLine}
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle className={styles.chartFill} cx="414" cy="8" r="14" />
                  <circle cx="414" cy="8" r="8" fill="currentColor" />
                </svg>
              </div>
              <dl className={styles.stats}>
                <div>
                  <dt>Available tests</dt>
                  <dd>12</dd>
                </div>
                <div>
                  <dt>Total tests completed</dt>
                  <dd>24</dd>
                </div>
                <div>
                  <dt>Next payout</dt>
                  <dd>
                    <img src="/images/paypal-symbol.svg" alt="PayPal" />
                    $75.00
                  </dd>
                </div>
              </dl>
            </Card>
          </div>
        </section>

        <section className={styles.start} aria-labelledby="tester-start-title">
          <h2 id="tester-start-title">How it works</h2>
          <ol className={styles.steps}>
            <li>
              <h3>Sign up for a free account</h3>
              <p>Create your account in seconds.</p>
            </li>
            <li>
              <h3>Complete your profile</h3>
              <p>Tell us a bit about yourself so we can match you with the right tests.</p>
            </li>
            <li>
              <h3>Unlock paid tests</h3>
              <p>
                Complete two credited tests and receive two 5-star ratings to unlock paid tests.
              </p>
            </li>
          </ol>
        </section>
      </div>
    </AppShell>
  );
}
