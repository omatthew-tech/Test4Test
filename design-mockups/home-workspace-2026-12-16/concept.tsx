import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FolderOpen,
  Link2,
  Mic,
  Monitor,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  ApplicationShell,
  Button,
  Cluster,
  Container,
  Dialog,
  FormSummary,
  type FormSummaryItem,
  IconButton,
  Link,
  Stack,
  TextField,
  Textarea,
  Test4TestMark,
} from "@test4test/design-system";
import css from "./concept.module.css";

// All links, tasks and reactions below are fictional examples.
const examples = [
  {
    name: "First impressions",
    domain: "tallybook.example",
    task: "Look around the homepage. Tell me what you think you can do here.",
    time: "0:09",
    quote: "I thought it was a calendar until I saw the invoices.",
  },
  {
    name: "Sign-up",
    domain: "pinboard.example",
    task: "Try to create an account. Stop before entering any personal details.",
    time: "0:24",
    quote: "I see ‘Sign in’. Is that where I make an account too?",
  },
  {
    name: "Checkout",
    domain: "fieldshop.example",
    task: "Find out what delivery would cost for one item. Stop before paying.",
    time: "0:18",
    quote: "I’d like to see shipping before I give them my email.",
  },
];
const key = "test4test.homepage-concept.tabs";
function blank() {
  return { id: crypto.randomUUID(), url: "", tasks: [""] };
}
type Draft = ReturnType<typeof blank>;
function nonempty(data: Draft) {
  return !!(data.url.trim() || data.tasks.some((t) => t.trim()));
}
function valid(data: Draft) {
  return (
    typeof data?.id === "string" &&
    typeof data.url === "string" &&
    Array.isArray(data.tasks) &&
    data.tasks.length > 0 &&
    data.tasks.length <= 5 &&
    data.tasks.every((task) => typeof task === "string")
  );
}
function loadDrafts(): Draft[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || "null");
    if (Array.isArray(data) && data.length && data.every(valid)) return data;
  } catch {
    /* Private windows can block browser storage. */
  }
  return [blank()];
}
function titleOf(item: Draft) {
  return (
    destination(item.url.trim())?.hostname.replace(/^www\./, "") ||
    item.tasks.find((t) => t.trim())?.trim() ||
    "Untitled test"
  );
}
function destination(value: string) {
  try {
    const url = new URL(/^[a-z]+:/i.test(value) ? value : "https://" + value);
    if (
      ["https:", "http:"].includes(url.protocol) &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password
    )
      return url;
  } catch {
    /* Leave short or unfinished links in the draft. */
  }
}

function Concept() {
  const [drafts, save] = useState(loadDrafts);
  const draft = drafts[0];
  const [view, setView] = useState(location.hash);
  const library = view === "#tests";
  const [clearing, selectForRemoval] = useState<Draft | null>(null);
  useEffect(() => {
    const navigate = () => {
      setView(location.hash);
      setPanel(null);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.querySelector("main")?.focus({ preventScroll: true }));
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  function edit(item: Draft) {
    save([item, ...drafts.filter((d) => d.id !== item.id && nonempty(d))]);
    setErrors([]);
    setPanel(null);
    location.hash = "editor";
    focusField(item.url ? "task-0" : "url");
  }
  const [storage, setStorage] = useState(true);
  const [errors, setErrors] = useState<FormSummaryItem[]>([]);
  const summary = useRef<HTMLDivElement>(null);

  const [panel, setPanel] = useState<"preview" | "example" | "clear" | "how" | "invite" | null>(
    null,
  );
  const [sample, choose] = useState(0);
  const example = examples[sample];
  const isDraft = nonempty(draft);
  const url = destination(draft.url.trim());
  const name = titleOf(draft);
  const saveHint = storage ? "Saved in this tab" : "Kept until you reload";
  const onBoard = view === "#identity";
  useEffect(() => {
    try {
      if (drafts.some(nonempty)) sessionStorage.setItem(key, JSON.stringify(drafts));
      else sessionStorage.removeItem(key);
    } catch {
      setStorage(false);
    }
  }, [drafts]);
  function focusField(id: string) {
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.focus()));
  }
  function change(values: Partial<typeof draft>) {
    setErrors([]);
    save([{ ...draft, ...values }, ...drafts.slice(1)]);
  }
  function addTask(value = "") {
    if (library) {
      edit({ ...blank(), tasks: [value] });
      return;
    }
    const tasks = [...draft.tasks];
    const empty = value ? tasks.findIndex((t) => !t.trim()) : -1;
    const index = empty < 0 ? tasks.length : empty;
    tasks[index] = value;
    change({ tasks });
    setPanel(null);
    focusField(value && !draft.url.trim() ? "url" : "task-" + index);
  }
  function preview() {
    const items = [];
    if (!url) items.push({ fieldId: "url", message: "Add a link such as example.com." });
    draft.tasks.forEach((task, i) => {
      if (!task.trim())
        items.push({
          fieldId: "task-" + i,
          message: "Add an instruction for task " + (i + 1) + ".",
        });
    });
    setErrors(items);
    if (items.length) requestAnimationFrame(() => summary.current?.focus());
    else setPanel("preview");
  }
  function openExample(i: number) {
    choose(i);
    setPanel("example");
  }
  function resume() {
    edit(draft);
  }
  const title =
    panel === "example"
      ? example.name
      : panel === "clear"
        ? "Clear this draft?"
        : panel === "how"
          ? "How it’s free"
          : panel === "invite"
            ? "Sharing preview"
            : "Tester preview";
  const wordmark = (
    <span className={css.wordmark}>
      <svg viewBox="0 0 56 56" aria-hidden="true" className={css.logo}>
        <path
          fill="currentColor"
          d="M15 3h26a13 13 0 0 1 13 13v16a13 13 0 0 1-13 13H21L8 54q-2 1-2-2V41a13 13 0 0 1-4-9V16A13 13 0 0 1 15 3Z"
        />
        <path
          className={css.cut}
          d="M16 14q-.6-2.8 2-2l25 11q2 1.3-.3 2.3l-10.2 2.8L28 38q-1.3 2-2.3-.2Z"
        />
      </svg>
      Test4Test
    </span>
  );
  const art = (
    <svg
      className={css.art}
      viewBox="0 0 1280 320"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className={css.tint}>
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
            className={css.deep}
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
          <path className={css.paper} d="M16 16l33 13" />
        </g>
        <g transform="translate(1081 121) rotate(-9)">
          <path
            d="M34 7H118Q152 7 152 41V78Q152 112 118 112H57L18 139V108Q0 99 0 78V41Q0 7 34 7Z"
            fill="currentColor"
            strokeWidth="6"
          />
          <path
            className={css.bubble}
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
  const signature = (
    <div className={css.wave} aria-hidden="true">
      {Array.from({ length: 54 }, (_, i) => (
        <svg key={i} viewBox="0 0 6 48">
          <path
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M3 ${24 - heights[i % heights.length]} V${24 + heights[i % heights.length]}`}
          />
        </svg>
      ))}
    </div>
  );

  if (onBoard)
    return (
      <main tabIndex={-1} className={css.board}>
        <Container>
          <div className={css.top}>
            {wordmark}
            <Link external to="#editor">
              Open prototype <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <section className={css.banner}>
            {art}
            <h1>
              See the click.
              <br />
              <span>Hear the thought.</span>
            </h1>
          </section>
          <div className={css.boardDetails}>
            <Stack gap="md">
              <h2>Mark</h2>
              <div className={css.largeBrand}>{wordmark}</div>
              <p>The pointer is what someone did. The speech bubble is what they said.</p>
              <Cluster>
                <Test4TestMark className={css.loop} /> Keep the loop for test exchanges.
              </Cluster>
            </Stack>
            <Stack gap="md">
              <h2>Type &amp; color</h2>
              <div className={css.specimen}>
                Geist <code>0:18</code>
              </div>
              <p>Geist for everyday language. Geist Mono for timecodes.</p>
              <div className={css.inks}>
                <span>Ink</span>
                <span>Aegean</span>
                <span>Sky</span>
                <span>Paper</span>
              </div>
            </Stack>
            <Stack gap="md">
              <h2>Voice</h2>
              <p className={css.question}>What should someone try?</p>
              <p>Use a concrete task and let the person testing have the last word.</p>
              <div className={css.fragment}>
                <code>0:18</code>
                {signature}
              </div>
              <p>“I’d like to see shipping before I give them my email.”</p>
            </Stack>
          </div>
        </Container>
      </main>
    );
  return (
    <>
      <Link
        external
        to="#main-content"
        className="ds-skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </Link>
      <ApplicationShell
        header={
          <header>
            <Container>
              <div className={css.top}>
                {wordmark}
                <Cluster gap="sm" as="nav" aria-label="Main">
                  <Button className={css.desktop} variant="quiet" onClick={() => setPanel("how")}>
                    How it’s free
                  </Button>
                  {library ? (
                    <Button key="new" onClick={() => edit(blank())}>
                      <Plus size={20} aria-hidden="true" /> New test
                    </Button>
                  ) : (
                    <Button
                      key="tests"
                      variant="secondary"
                      onClick={() => {
                        location.hash = "tests";
                      }}
                    >
                      <FolderOpen size={20} aria-hidden="true" /> My tests
                    </Button>
                  )}
                </Cluster>
              </div>
            </Container>
          </header>
        }
      >
        {library ? (
          <Container>
            <div className={css.library}>
              <h1>My tests</h1>
              <section className={css.drafts} aria-labelledby="drafts">
                <h2 id="drafts">Drafts</h2>
                {drafts.filter(nonempty).length === 0 && (
                  <p>
                    Start a test or try a task from an example below. Your drafts will appear here.
                  </p>
                )}
                {drafts.filter(nonempty).map((item) => (
                  <div className={css.draft} key={item.id}>
                    <Stack gap="xs">
                      <strong>{titleOf(item)}</strong>
                      <span>{item.tasks[0] || "No task yet"}</span>
                    </Stack>
                    <Cluster gap="sm">
                      <Button variant="secondary" onClick={() => edit(item)}>
                        Continue draft <ArrowRight size={16} aria-hidden="true" />
                      </Button>
                      <IconButton
                        label={"Clear draft for " + titleOf(item)}
                        variant="quiet"
                        onClick={() => {
                          selectForRemoval(item);
                          setPanel("clear");
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </IconButton>
                    </Cluster>
                  </div>
                ))}
              </section>
              {drafts.some(nonempty) && (
                <span className={css.saved}>
                  <Check size={16} aria-hidden="true" />
                  {saveHint}
                </span>
              )}
            </div>
          </Container>
        ) : (
          <section className={css.stage} aria-labelledby="intro">
            <Container>
              <div className={css.head}>
                <h1 id="intro">
                  Free user testing, <span>one link away.</span>
                </h1>
                <p>Give someone a task. Get a recording of their screen and voice.</p>
              </div>
              <div className={css.work}>
                {art}
                <form
                  className={css.sheet}
                  onSubmit={(event) => {
                    event.preventDefault();
                    preview();
                  }}
                  noValidate
                >
                  <FormSummary title="Before you preview" items={errors} ref={summary} />
                  <div className={css.url}>
                    <TextField
                      id="url"
                      type="url"
                      autoComplete="off"
                      spellCheck={false}
                      label="Website, prototype or app link"
                      placeholder="https://example.com"
                      value={draft.url}
                      aria-required="true"
                      onChange={(event) => change({ url: event.target.value })}
                      error={errors.find((e) => e.fieldId === "url")?.message}
                    />
                    <Link2 size={20} aria-hidden="true" />
                  </div>
                  {draft.tasks.map((value, i) => (
                    <div key={i} className={css.task}>
                      <Textarea
                        rows={2}
                        id={"task-" + i}
                        label={i === 0 ? "What should someone try?" : "Task " + (i + 1)}
                        placeholder={
                          i === 0 ? "Find out how much delivery costs." : "Give them another task."
                        }
                        value={value}
                        aria-required="true"
                        onChange={(event) =>
                          change({
                            tasks: draft.tasks.map((task, j) =>
                              j === i ? event.target.value : task,
                            ),
                          })
                        }
                        error={errors.find((e) => e.fieldId === "task-" + i)?.message}
                      />
                      {i > 0 && (
                        <IconButton
                          label={"Remove task " + (i + 1)}
                          variant="quiet"
                          onClick={() => {
                            change({ tasks: draft.tasks.filter((_, j) => j !== i) });
                            focusField("task-" + (i - 1));
                          }}
                          type="button"
                        >
                          <X aria-hidden="true" size={16} />
                        </IconButton>
                      )}
                    </div>
                  ))}
                  <div className={css.actions}>
                    {draft.tasks.length < 5 ? (
                      <Button onClick={() => addTask()} variant="quiet" type="button">
                        <Plus size={16} aria-hidden="true" />
                        Add task
                      </Button>
                    ) : (
                      <span>5 tasks</span>
                    )}
                    <span className={css.saved} role="status">
                      {isDraft && (
                        <>
                          <Check size={16} aria-hidden="true" />
                          {saveHint}
                        </>
                      )}
                    </span>
                    <Button size="large" type="submit">
                      Preview test <ArrowRight size={20} aria-hidden="true" />
                    </Button>
                  </div>
                </form>
              </div>
              <Button variant="quiet" className={css.terms} onClick={() => setPanel("how")}>
                Invite testers for free or swap tests <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </Container>
          </section>
        )}
        <Container>
          <section className={css.examples} aria-labelledby="examples">
            <h2 id="examples">{library ? "Sample feedback" : "Start with an example"}</h2>
            <div className={library ? css.recordings : css.rows}>
              {examples.map((entry, i) => (
                <Button
                  key={entry.name}
                  variant="quiet"
                  className={css.example}
                  onClick={() => openExample(i)}
                >
                  <span className={css.artbox}>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 96 84"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {i === 0 ? (
                        <g transform="rotate(-8 48 42)">
                          <rect className={css.wash} x="10" y="13" width="76" height="58" rx="8" />
                          <path d="M10 27h76M20 20h.5M28 20h.5M36 20h.5" />
                          <path className={css.bubble} d="M23 49q25-31 50 0-25 31-50 0Z" />
                          <circle cx="48" cy="49" r="9" fill="currentColor" />
                        </g>
                      ) : i === 1 ? (
                        <g transform="rotate(10 48 42)">
                          <path className={css.wash} d="M43 40a23 23 0 1 1 14 14L37 75H15V60Z" />
                          <circle className={css.bubble} cx="68" cy="26" r="6" />
                          <path d="M25 75v-9h11v-9h8M14 22l10 5m3-18 5 9M9 40l10-2" />
                        </g>
                      ) : (
                        <g transform="rotate(-8 48 42)">
                          <path className={css.wash} d="M48 6 84 23V60L48 78 12 60V23Z" />
                          <path d="M12 23l36 18 36-18M48 41v37" />
                          <path fill="currentColor" d="M26 30L62 13l8 4-36 17v15l-8-4Z" />
                          <path d="M60 61l12-6" />
                        </g>
                      )}
                    </svg>
                  </span>
                  <span className={css.exampleText}>
                    {entry.name}
                    <span>
                      {library
                        ? entry.domain
                        : [
                            "Check your message.",
                            "Spot sign-up friction.",
                            "Check delivery costs.",
                          ][i]}
                    </span>
                  </span>
                  {library && (
                    <span className={css.excerpt}>
                      <code>{entry.time}</code>“{entry.quote}”
                    </span>
                  )}
                  <ArrowUpRight size={20} aria-hidden="true" />
                </Button>
              ))}
            </div>
          </section>
          <footer className={css.foot}>
            <span>Design preview · Nothing is published or recorded.</span>
            <Button
              variant="quiet"
              onClick={() => {
                location.hash = "identity";
              }}
            >
              Brand concept <ArrowUpRight size={16} aria-hidden="true" />
            </Button>
          </footer>
        </Container>
      </ApplicationShell>
      <Dialog
        title={title}
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(null);
        }}
      >
        <Stack gap="lg" className={css.panel}>
          {panel === "example" && (
            <>
              <Stack gap="sm">
                <strong>Task</strong>
                <p>{example.task}</p>
              </Stack>
              <div className={css.result}>
                <span>Sample transcript · {example.domain}</span>
                <div className={css.fragment}>
                  <code>{example.time}</code>
                  {signature}
                </div>
                <p>“{example.quote}”</p>
              </div>
              {!library && draft.tasks.length === 5 && draft.tasks.every((t) => t.trim()) ? (
                <p>You have five tasks. Remove one to add this example.</p>
              ) : (
                <Button onClick={() => addTask(example.task)}>
                  {library ? "New test with this task" : "Use this task"}{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </Button>
              )}
            </>
          )}
          {panel === "how" && (
            <>
              <Stack gap="sm">
                <strong>Invite your own testers</strong>
                <p>
                  Share your test link. You can watch every recording from that link for free,
                  without credits.
                </p>
              </Stack>
              <Stack gap="sm">
                <strong>Exchange tests</strong>
                <p>
                  Test someone else’s product. Each approved recording earns one credit. Use it to
                  unlock one community recording of your product.
                </p>
              </Stack>
              <p>Paid recruitment is optional.</p>
              <Button onClick={resume}>{isDraft ? "Continue draft" : "Start a test"}</Button>
            </>
          )}
          {panel === "clear" && clearing && (
            <>
              <p>This removes the link and tasks for {titleOf(clearing)} from this tab.</p>
              <Cluster>
                <Button variant="secondary" onClick={() => setPanel(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    const kept = drafts.filter((item) => item.id !== clearing.id);
                    save(kept.length ? kept : [blank()]);
                    selectForRemoval(null);
                    setPanel(null);
                    focusField("main-content");
                  }}
                >
                  Clear draft
                </Button>
              </Cluster>
            </>
          )}
          {panel === "preview" && (
            <>
              <Stack gap="sm">
                <strong>{name}</strong>
                <p>
                  Think out loud as you try {draft.tasks.length === 1 ? "this task" : "these tasks"}
                  . You’re testing the product. There are no wrong answers.
                </p>
                <ol>
                  {draft.tasks.map((task, i) => (
                    <li key={i}>{task}</li>
                  ))}
                </ol>
              </Stack>
              <Cluster>
                <Monitor size={20} aria-hidden="true" />
                <Mic size={20} aria-hidden="true" />
                Screen and microphone required
              </Cluster>
              <p>This is a preview. Nothing is being recorded.</p>
              <Cluster>
                <Button variant="secondary" onClick={() => setPanel(null)}>
                  Edit test
                </Button>
                <Button onClick={() => setPanel("invite")}>
                  Preview sharing <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </Cluster>
            </>
          )}
          {panel === "invite" && (
            <>
              <div className={css.result}>
                <strong>Sample invitation</strong>
                <p>
                  Could you try {name} and talk me through it? I’ll see your screen and hear your
                  voice.
                </p>
                <code>test4test.example/test/preview</code>
              </div>
              <p>
                In the product, verify your email to share a test link. This prototype keeps your
                draft in this tab and never sends an invitation.
              </p>
              <Button onClick={() => setPanel(null)}>Back to draft</Button>
            </>
          )}
        </Stack>
      </Dialog>
    </>
  );
}
const heights = [
  2, 4, 7, 3, 8, 14, 9, 16, 21, 12, 6, 9, 4, 2, 3, 8, 6, 4, 8, 10, 16, 8, 5, 9, 3, 2, 2,
];
createRoot(document.getElementById("root")!).render(<Concept />);
