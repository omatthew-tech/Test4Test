import { creatorEndpoint } from "../_shared/creator-http.ts";
import {
  LogoError,
  normalizeSourceUrl,
} from "../get-home-trusted-logos/network.ts";
import { generateDraft, readPage } from "./draft.ts";

const previewOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];

const handler = creatorEndpoint(async (request, body, reply, admin) => {
  // Drafting is available before sign-in. Check the project key and enforce the
  // service-side budget independently of the browser's origin.
  const clientKey = request.headers.get("apikey");
  const publicKeys = JSON.parse(
    Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}",
  );
  if (
    !clientKey ||
    (clientKey !== Deno.env.get("SUPABASE_ANON_KEY") &&
      !Object.values(publicKeys).includes(clientKey))
  ) {
    return reply(401, { message: "Invalid project key." });
  }
  const apiKey = Deno.env.get("OPENAI_API_KEY")?.trim();
  if (!apiKey) return reply(503, { message: "Draft suggestions unavailable." });
  if (
    typeof body.url !== "string" || body.url.length > 2048 ||
    typeof body.includeSteps !== "boolean"
  ) {
    return reply(400, { message: "Enter a public app URL." });
  }
  let url;
  try {
    url = normalizeSourceUrl(body.url);
  } catch {
    return reply(400, { message: "Check your public app URL." });
  }
  // The last forwarded address varies with the gateway serving the request.
  const ip = request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(ip),
  );
  const key = Array.from(
    new Uint8Array(hash),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const budget = await admin.rpc("reserve_draft_request", { p_key: key });
  if (budget.error || !budget.data) {
    if (budget.error) console.warn("Draft budget failed", budget.error.code);
    return reply(budget.error ? 503 : 429, {
      message: "Please try again later.",
    });
  }
  let page;
  try {
    page = await readPage(url);
  } catch (error) {
    console.warn(
      "Draft page unavailable",
      error instanceof LogoError
        ? error.code
        : error instanceof Error
        ? error.name
        : "unknown",
    );
    return reply(422, { message: "Could not read the public page." });
  }
  try {
    const result = await generateDraft(
      page,
      body.includeSteps,
      apiKey,
      Deno.env.get("OPENAI_DRAFT_MODEL")?.trim() || "gpt-5.4-mini",
    );
    return reply(200, result);
  } catch (error) {
    console.warn(
      "Draft generation failed",
      error instanceof Error ? error.name : "unknown",
    );
    return reply(502, { message: "Draft suggestions unavailable." });
  }
}, previewOrigins);

Deno.serve(handler);
