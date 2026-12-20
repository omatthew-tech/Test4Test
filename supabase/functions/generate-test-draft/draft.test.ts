import { generateDraft, readPage } from "./draft.ts";
import { creatorEndpoint } from "../_shared/creator-http.ts";
import { strict as assert } from "node:assert";
const source = "https://demo.example/";
const fixture = (html: string) => async () => ({
  url: source,
  bytes: new TextEncoder().encode(html),
  contentType: "text/html",
});
const shop = {
  title: "Demo",
  description: "Compare groceries.",
  content: "Find apples",
};
Deno.test("local draft preflight is opt-in and respects a configured allowlist", async () => {
  const origin = "http://localhost:5173";
  const endpoint = (previews: string[]) =>
    creatorEndpoint(() => {
      throw new Error("Preflight must not invoke the draft service");
    }, previews);
  const request = new Request("https://example.com/", {
    method: "OPTIONS",
    headers: { origin },
  });
  const previous = Deno.env.get("CREATOR_ALLOWED_ORIGINS");
  const base = Deno.env.get("APP_BASE_URL");
  try {
    Deno.env.delete("CREATOR_ALLOWED_ORIGINS");
    Deno.env.set("APP_BASE_URL", "https://example.com");
    const draft = endpoint([origin]);
    const allowed = await draft(request);
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal((await endpoint([])(request)).status, 403);
    Deno.env.set("CREATOR_ALLOWED_ORIGINS", "https://example.com");
    assert.equal((await draft(request)).status, 403);
  } finally {
    if (previous === undefined) Deno.env.delete("CREATOR_ALLOWED_ORIGINS");
    else Deno.env.set("CREATOR_ALLOWED_ORIGINS", previous);
    if (base === undefined) Deno.env.delete("APP_BASE_URL");
    else Deno.env.set("APP_BASE_URL", base);
  }
});
Deno.test("extracts bounded visible content and excludes hidden elements, scripts and URL credentials", async () => {
  const data = await readPage(
    source + "?token=secret",
    fixture(
      '<html><head><title>Demo shop</title><script>secret</script></head><body><main><h1>Apples</h1><p>Browse local fruit and compare varieties and delivery options.</p><a href="/?secret">Shop now</a><p hidden>secret</p></main></body></html>',
    ),
  );
  assert.equal(data.title, "Demo shop");
  assert.ok(data.content.includes("Apples"));
  assert.ok(!JSON.stringify(data).includes("secret"));
});
Deno.test("cannot analyze login screens or empty client-only pages", async () => {
  for (
    const html of [
      "<html></html>",
      "<html><title>Sign in</title><input type=password></html>",
    ]
  ) await assert.rejects(() => readPage(source, fixture(html)));
});
Deno.test("keeps the product description and skips footer links on a sparse page", async () => {
  const page = await readPage(
    source,
    fixture(
      '<html><head><title>Video club</title><meta name="description" content="Watch cooking videos and learn new recipes from home cooks."></head><body><footer><a>Privacy</a></footer><div role="contentinfo"><a>About</a></div></body></html>',
    ),
  );
  assert.match(page.description, /cooking videos/);
  assert.equal(page.content, "");
});
const details = { productName: "Demo shop", description: shop.description };
const research = {
  homePageFocus: "the way the groceries are organized",
  siteTask:
    "Find a bag of apples you’d buy and talk us through how you chose it.",
};

function provider(response: Record<string, string>) {
  return async (_input: unknown, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.store, false);
    const schema = payload.text.format.schema;
    assert.deepEqual(schema.required, Object.keys(response));
    assert.deepEqual(Object.keys(schema.properties), schema.required);
    return Response.json({
      output: [{
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(response) }],
      }],
    });
  };
}

Deno.test("first impressions, one site task and a magic-wand question stay in order", async () => {
  const request = provider({ ...details, ...research });
  const draft = await generateDraft(shop, true, "fake", "model", request);
  assert.deepEqual(draft, {
    ...details,
    instructionSteps: [
      "What’s your first impression of the home page? How do you feel about the way the groceries are organized?",
      research.siteTask,
      "If you had a magic wand, what would you change about this site?",
    ],
  });
});

Deno.test("details-only analysis leaves the owner's steps alone", async () => {
  const draft = await generateDraft(
    shop,
    false,
    "fake",
    "model",
    provider(details),
  );
  assert.deepEqual(draft, { ...details, instructionSteps: [] });
});

Deno.test("validates both generated parts before returning the prompts", async () => {
  for (
    const invalid of [
      { homePageFocus: "?" },
      { siteTask: "Visit https://example.com" },
      {
        siteTask:
          "If you had a magic wand, what would you change about this site?",
      },
    ]
  ) {
    const request = provider({ ...details, ...research, ...invalid });
    await assert.rejects(() =>
      generateDraft(shop, true, "fake", "model", request)
    );
  }
});
