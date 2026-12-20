import { createClient } from "npm:@supabase/supabase-js@2.100.1";

function adminClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SECRET_KEY") ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

type Reply = (status: number, body: unknown) => Response;
export function creatorEndpoint(
  run: (
    request: Request,
    body: Record<string, unknown>,
    reply: Reply,
    admin: ReturnType<typeof adminClient>,
  ) => Promise<Response>,
  previewOrigins: readonly string[] = [],
) {
  return async (request: Request) => {
    const origin = request.headers.get("origin") ?? "";
    const configured = Deno.env.get("CREATOR_ALLOWED_ORIGINS");
    const allowed = (configured ||
      Deno.env.get("APP_BASE_URL") || "https://test4test.io")
      .split(",").map((value) => value.trim().replace(/\/+$/, ""));
    if (!configured) allowed.push(...previewOrigins);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Vary": "Origin",
      "Access-Control-Allow-Headers":
        "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    };
    const reply: Reply = (status, body) =>
      new Response(JSON.stringify(body), { status, headers });
    if (!origin || !allowed.includes(origin)) {
      return reply(403, { message: "Origin unavailable." });
    }
    headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (
      request.method !== "POST" ||
      !request.headers.get("content-type")?.startsWith("application/json")
    ) {
      return reply(400, { message: "Invalid request." });
    }
    let input;
    try {
      const reader = request.body?.getReader();
      if (!reader) throw new Error();
      const decoder = new TextDecoder();
      let payload = "", size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 8192) {
          await reader.cancel();
          throw new Error();
        }
        payload += decoder.decode(value, { stream: true });
      }
      input = JSON.parse(payload + decoder.decode());
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error();
      }
    } catch {
      return reply(400, { message: "Invalid request." });
    }
    try {
      return await run(request, input, reply, adminClient());
    } catch {
      return reply(503, { message: "This service is unavailable. Try again." });
    }
  };
}
