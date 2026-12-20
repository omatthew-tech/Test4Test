// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const preview = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    ok: true,
    status: "ready",
    url: "https://media.example/preview.mp4",
    previewSeconds: 15,
  }),
);
vi.mock("../../supabase/functions/_shared/feedback-preview.ts", () => ({
  feedbackPreview: preview,
}));
const context = vi.hoisted(() => ({ admin: null as unknown as SupabaseClient }));
vi.mock("../../supabase/functions/_shared/response-recordings.ts", () => ({
  createRecordingAdminClient: () => context.admin,
  getRecordingEnvironment: () => ({}),
  recordingCorsHeaders: {},
  recordingJson: (body: unknown, status = 200) => Response.json(body, { status }),
}));
vi.mock("../../supabase/functions/_shared/r2-recordings.ts", () => ({
  buildDownloadContentDisposition: vi.fn(),
  createR2PresignedUrl: vi.fn().mockResolvedValue("https://media.example/signed-video.webm"),
  getR2RecordingEnvironment: () => ({ providerBucket: "r2:recordings" }),
  r2Fetch: vi.fn().mockResolvedValue({ ok: true }),
}));

const token = "00000000-0000-4000-8000-000000000001";
const responseId = "00000000-0000-4000-8000-000000000002";
let handler: (request: Request) => Promise<Response>;
let db: PGlite;
type Row = Record<string, unknown>;
let rows: Record<string, Row[]>;
let getUser: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  vi.stubGlobal("Deno", {
    serve: (value: typeof handler) => {
      handler = value;
    },
  });
  // Variable import keeps this Deno entrypoint out of the browser TS compilation.
  const entrypoint = "../../supabase/functions/get-response-recording-access/index.ts";
  await import(entrypoint);
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table test_responses (id uuid primary key); insert into test_responses values ('${responseId}');`);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20260918190627_recording_share_links.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  await db?.close();
});

beforeEach(() => {
  preview.mockClear();
  rows = {
    test_responses: [
      {
        id: responseId,
        submission_id: "app",
        tester_user_id: "tester",
        recording_bucket: "r2:recordings",
        recording_path: "video.webm",
        recording_file_name: "video.webm",
        recording_deleted_at: null,
      },
    ],
    submissions: [{ id: "app", user_id: "owner", product_name: "Example app" }],
    recording_share_links: [
      {
        token,
        response_id: responseId,
        recording_bucket: "r2:recordings",
        recording_path: "video.webm",
      },
    ],
  };
  getUser = vi
    .fn()
    .mockImplementation(async (value: string) => ({ data: { user: { id: value } }, error: null }));
  context.admin = {
    auth: { getUser },
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          return query;
        },
        single: async () => {
          const row = rows[table]?.find((item) =>
            filters.every(([key, value]) => item[key] === value),
          );
          const data =
            row && table === "test_responses"
              ? { ...row, submission: rows.submissions.find((s) => s.id === row.submission_id) }
              : row;
          return { data: data ?? null, error: null };
        },
        maybeSingle: async () => query.single(),
        upsert: async (row: Row) => {
          if (
            !rows[table].some((item) =>
              Object.entries(row).every(([key, value]) => item[key] === value),
            )
          )
            rows[table].push({ ...row, token });
          return { error: null };
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
});

function request(body: unknown, user?: string) {
  return handler(
    new Request("https://example.test/access", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

it("authorizes the owner before signing a download and never signs for an unrelated account", async () => {
  const from = vi.spyOn(context.admin, "from");
  expect((await request({ responseId, download: true }, "owner")).status).toBe(200);
  expect(from.mock.calls.map(([table]) => table)).toEqual(["test_responses"]);
  expect((await request({ responseId, download: true }, "unrelated")).status).toBe(403);
  rows.submissions = [];
  expect((await request({ responseId, download: true }, "owner")).status).toBe(404);
});

it("allows token-only guest playback without authenticating or exposing contact data", async () => {
  const result = await request({ shareToken: token });
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({
    ok: true,
    url: "https://media.example/signed-video.webm",
    fileName: "video.webm",
    productName: "Example app",
    expiresInSeconds: 300,
  });
  expect(getUser).not.toHaveBeenCalled();
});

it.each([undefined, "unrelated"])("rejects sharing by unauthorized callers: %s", async (user) => {
  expect((await request({ responseId, action: "share" }, user)).status).toBe(user ? 403 : 401);
});

it.each(["owner", "tester"])("creates a stable link after authorizing %s", async (user) => {
  const result = await request({ responseId, action: "share" }, user);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ ok: true, shareToken: token });
  expect(getUser).toHaveBeenCalledWith(user);
});

it.each([
  { responseId: "another-recording" },
  { versionId: "old-version" },
  { action: "share" },
  { download: true },
])("does not let a capability select a different resource or operation: %j", async (extra) => {
  expect((await request({ shareToken: token, ...extra })).status).toBe(400);
});

it.each(["bad-token", "00000000-0000-4000-8000-000000000099", null, 123])(
  "rejects unknown or malformed tokens: %s",
  async (shareToken) => {
    expect((await request({ shareToken })).status).toBe(404);
  },
);

it.each([
  { recording_deleted_at: "2026-09-18" },
  { recording_path: "replacement.webm" },
  { recording_bucket: "another-bucket" },
])("invalidates public access when the recording changes: %j", async (change) => {
  Object.assign(rows.test_responses[0], change);
  expect((await request({ shareToken: token })).status).toBe(410);
});

it("continues requiring authentication for private playback", async () => {
  expect((await request({ responseId })).status).toBe(401);
  expect((await request({ responseId }, "unrelated")).status).toBe(403);
  expect((await request({ responseId }, "owner")).status).toBe(200);
});

it("blocks locked owner playback and new shares, while keeping tester playback and existing shares", async () => {
  rows.test_responses[0].feedback_source = "earn";
  const rpc = vi
    .fn()
    .mockResolvedValue({ data: [{ response_id: responseId, access: "locked" }], error: null });
  Object.assign(context.admin, { rpc });
  expect((await request({ responseId }, "owner")).status).toBe(403);
  expect((await request({ responseId, download: true }, "owner")).status).toBe(403);
  expect((await request({ responseId, action: "share" }, "owner")).status).toBe(403);
  expect((await request({ responseId, action: "share" }, "tester")).status).toBe(403);
  expect((await request({ responseId }, "tester")).status).toBe(200);
  expect((await request({ shareToken: token })).status).toBe(200);
  rpc.mockResolvedValue({ data: [{ response_id: responseId, access: "unlocked" }], error: null });
  expect((await request({ responseId }, "owner")).status).toBe(200);
});

it("fails closed when feedback access cannot be verified", async () => {
  rows.test_responses[0].feedback_source = "earn";
  Object.assign(context.admin, { rpc: vi.fn().mockResolvedValue({ error: { code: "XX000" } }) });
  expect((await request({ responseId }, "owner")).status).toBe(503);
});

it("applies the migration with RLS and no client access to share tokens", async () => {
  expect(
    (await db.query("select relrowsecurity from pg_class where relname = 'recording_share_links'"))
      .rows,
  ).toEqual([{ relrowsecurity: true }]);
  for (const role of ["anon", "authenticated"]) {
    for (const permission of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      const { rows: privileges } = await db.query(
        "select has_table_privilege($1, 'recording_share_links', $2) allowed",
        [role, permission],
      );
      expect(privileges).toEqual([{ allowed: false }]);
    }
  }
  await db.exec(`set role service_role;
    insert into recording_share_links(response_id,recording_bucket,recording_path) values ('${responseId}','r2:recordings','video.webm');`);
  const result = await db.query<{ token: string }>("select token from recording_share_links");
  expect(result.rows[0].token).toMatch(/^[0-9a-f-]{36}$/);
  await db.exec(`reset role; delete from test_responses where id = '${responseId}';`);
  expect((await db.query("select * from recording_share_links")).rows).toHaveLength(0);
});

it("permits only owner previews while retaining the full recording and sharing lock", async () => {
  rows.test_responses[0].feedback_source = "earn";
  rows.test_responses[0].duration_seconds = 120;
  Object.assign(context.admin, {
    rpc: vi
      .fn()
      .mockResolvedValue({ data: [{ response_id: responseId, access: "locked" }], error: null }),
  });
  expect((await request({ responseId, preview: true })).status).toBe(401);
  expect((await request({ responseId, preview: true }, "unrelated")).status).toBe(403);
  expect((await request({ responseId, preview: true }, "tester")).status).toBe(403);
  expect(preview).not.toHaveBeenCalled();
  const result = await request({ responseId, preview: true }, "owner");
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({
    url: "https://media.example/preview.mp4",
    previewSeconds: 15,
  });
  expect(preview).toHaveBeenCalledWith(
    context.admin,
    expect.objectContaining({ ownerId: "owner", responseId, path: "video.webm" }),
  );
  expect((await request({ responseId }, "owner")).status).toBe(403);
});
it.each([{ download: true }, { action: "share" }, { shareToken: token }])(
  "rejects preview requests combined with another operation",
  async (extra) => {
    expect((await request({ responseId, preview: true, ...extra }, "owner")).status).toBe(400);
    expect(preview).not.toHaveBeenCalled();
  },
);
it("resolves the requested preview version without falling back to a different recording", async () => {
  const versionId = "00000000-0000-4000-8000-000000000010";
  rows.test_response_versions = [];
  expect((await request({ responseId, versionId, preview: true }, "owner")).status).toBe(404);
  expect(preview).not.toHaveBeenCalled();
  rows.test_response_versions.push({
    id: versionId,
    response_id: responseId,
    recording_path: "revision.webm",
    recording_bucket: "r2:recordings",
    duration_seconds: 20,
  });
  expect((await request({ responseId, versionId, preview: true }, "owner")).status).toBe(200);
  expect(preview).toHaveBeenCalledWith(
    context.admin,
    expect.objectContaining({ versionId, path: "revision.webm", durationSeconds: 20 }),
  );
});
