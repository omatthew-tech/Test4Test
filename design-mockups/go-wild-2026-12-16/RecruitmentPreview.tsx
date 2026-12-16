import { Button, Card, Cluster, Section, Stack, Test4TestMark } from "@test4test/design-system";
import { Check, Mail } from "lucide-react";
import owners from "./owners.png";
import processArt from "./process.png";
import css from "./preview.module.css";

const steps = [
  {
    view: "38 76 644 602",
    title: "Describe your audience",
    detail: "Tell us who should try your app and whether you need 3, 5, or 10 testers.",
  },
  {
    view: "678 77 770 604",
    title: "We recruit testers",
    detail: "Our team searches forums and social groups for people who fit your brief.",
  },
  {
    view: "1472 73 692 604",
    title: "Watch the recordings",
    detail: "See each tester’s screen and hear them explain what’s clear and where they get stuck.",
  },
];
const levels = [
  4, 7, 3, 9, 14, 7, 11, 5, 3, 6, 7, 13, 19, 10, 16, 7, 11, 5, 6, 4, 8, 3, 12, 15, 7, 18, 10, 13, 6,
  4, 8, 5, 6, 15, 10, 18, 6, 9, 4, 5, 3, 7, 11, 7, 12, 19, 9, 16, 7, 5, 2, 5, 4, 12, 18, 11, 7, 4,
  8, 6, 3, 9, 6, 4, 3, 8, 5, 3,
];

export function RecruitmentPreview({ inquire }: { inquire: () => void }) {
  const choice = new URLSearchParams(location.search).get("concept");
  const service = (
    <Cluster className={css.brand} gap="sm">
      <Test4TestMark className={css.mark} />
      <span>Test4Test Premium</span>
      {choice !== "process" && <span className={css.paid}>Paid service</span>}
    </Cluster>
  );
  const contact = (
    <Button type="button" size="large" onClick={inquire} className={css.inquiry}>
      <Mail size={20} aria-hidden="true" />
      {choice === "process"
        ? "Email us for pricing"
        : choice === "insight"
          ? "Email us about your audience"
          : "Email us about recruitment"}
    </Button>
  );

  if (choice === "process")
    return (
      <Section
        className={`${css.preview} ${css.process}`}
        aria-labelledby="recruitment"
        data-concept="process"
      >
        <div className={css.intro}>
          {service}
          <h2 id="recruitment">How paid recruitment works</h2>
        </div>
        <ol className={css.steps} role="list">
          {steps.map((step) => (
            <li key={step.title}>
              <svg viewBox={step.view} aria-hidden="true" className={css.illustration}>
                <image href={processArt} width="2172" height="724" />
              </svg>
              <Stack gap="sm">
                <h3>{step.title}</h3>
                <p>{step.detail}</p>
              </Stack>
            </li>
          ))}
        </ol>
        {contact}
      </Section>
    );

  if (choice === "insight")
    return (
      <Section
        className={`${css.preview} ${css.insight}`}
        aria-labelledby="recruitment"
        data-concept="insight"
      >
        <div className={css.copy}>
          {service}
          <h2 id="recruitment">Test with people who know the task</h2>
          <p>Building a shipping app? We’d recruit shop owners who pack orders every day.</p>
          <p>
            Tell us what your product does. Our team will find people with the right experience to
            try it and record their feedback.
          </p>
          {contact}
        </div>
        <figure className={css.sample}>
          <svg viewBox="629 632 622 578" aria-hidden="true" className={css.scene}>
            <image href={owners} width="1254" height="1254" />
          </svg>
          <Card raised as="figcaption" className={css.caption}>
            <div className={css.audio}>
              <span>Sample feedback</span>
              <svg viewBox="0 0 272 24" aria-hidden="true" className={css.wave}>
                {levels.map((h, i) => (
                  <path
                    key={i}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    d={`M${i * 4 + 2} ${12 - h / 2} v${h}`}
                  />
                ))}
              </svg>
              <time dateTime="PT42S">00:42</time>
            </div>
            <blockquote>
              “I’ve got 12 orders to ship. Do I have to print each label separately?”
            </blockquote>
          </Card>
        </figure>
      </Section>
    );

  return (
    <Section
      className={`${css.preview} ${css.audience}`}
      aria-labelledby="recruitment"
      data-concept="audience"
    >
      <div className={css.copy}>
        {service}
        <h2 id="recruitment">Reach the people you’re building for</h2>
        <p>
          Tell us who should try your app. Our team recruits them from online communities. You get a
          screen recording with spoken feedback from each tester.
        </p>
        {contact}
      </div>
      <Card as="figure" raised className={css.brief}>
        <div className={css.portraits} aria-hidden="true">
          {["1 1", "628 1", "1 628"].map((start) => (
            <svg viewBox={start + " 624 624"} key={start}>
              <image href={owners} width="1254" height="1254" />
            </svg>
          ))}
        </div>
        <figcaption>
          <span className={css.example}>Example audience for a shipping app</span>
          <h3>Online shop owners</h3>
          <ul role="list">
            <li>
              <Check size={20} aria-hidden="true" />
              Ship at least 20 orders a week
            </li>
            <li>
              <Check size={20} aria-hidden="true" />
              Print their own shipping labels
            </li>
          </ul>
        </figcaption>
      </Card>
    </Section>
  );
}
