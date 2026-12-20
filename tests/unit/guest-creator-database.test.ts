// @vitest-environment node
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, afterEach, expect, it } from "vitest";

const id = (n: number) => "be897670-9000-4111-8222-" + String(n).padStart(12, "0");
const guest = id(1),
  owner = id(2),
  other = id(3),
  guestSession = id(4),
  ownerSession = id(5);
const migration = (name: string) => readFile("supabase/migrations/" + name + ".sql", "utf8");
const db = new PGlite();
const rows = async (sql: string) => (await db.query(sql)).rows;
const login = (user: string) =>
  db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
async function publish(user: string | null = null, key = id(7)) {
  const { rows } = await db.query<{ test: { id: string; slug: string } }>(
    "select public.publish_recording_test($1,'Corner shop','Local produce',array['Find the fruit.'], $2, $3) as test",
    [key, JSON.stringify({ website: "https://shop.example/cart?ref=hidden" }), user],
  );
  return rows[0].test;
}
const merge = () =>
  db.query("select public.merge_guest_test($1,$2,$3,$4)", [
    guest,
    owner,
    guestSession,
    ownerSession,
  ]);

beforeAll(async () => {
  const [base, share, create, upload, participate, contacts, roles, creator, budget] =
    await Promise.all(
      [
        "20260327_initial",
        "20260616_public_share_slugs",
        "20260807172447_three_step_recording_submissions",
        "20260516_r2_recording_storage",
        "20260623_public_shared_recording_tests",
        "20260405_response_tip_methods",
        "20260820031244_tester_signup_paid_progression",
        "20261217185342_guest_recording_tests",
        "20261217223659_isolate_draft_request_budget",
      ].map(migration),
    );
  await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema private;create schema auth;create schema vault;
 create table vault.decrypted_secrets(name text,decrypted_secret text,created_at timestamptz);
 create table auth.users(id uuid primary key,email text,is_anonymous boolean default false,email_confirmed_at timestamptz,raw_user_meta_data jsonb,banned_until timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;
 ${base.slice(base.indexOf("create table if not exists public.profiles"), base.indexOf("alter table public.profiles enable"))}
 alter table public.profiles add account_type text default 'founder', add ban_status text default 'clear',add banned_at timestamptz;
 create function public.current_user_has_app_access() returns boolean language sql stable as $$ select true $$;
 create function public.profile_is_clear(p uuid) returns boolean language sql stable as $$ select ban_status='clear' from public.profiles where id=p $$;
 alter table submissions add product_types text[], add access_links jsonb,add requires_recording boolean,add needs_google_play_closed_testers boolean default false,add google_play_closed_test_instructions text,add reward_type text default 'credit',add promoted boolean default false;
 create unique index submissions_one_live_per_user_idx on submissions(user_id) where status='live';
 create table submission_versions(id uuid primary key default gen_random_uuid(),submission_id uuid,version_number int,title text,description text,is_active boolean,created_at timestamptz default now());
 alter table test_responses alter column tester_user_id drop not null,add public_tester_key text,add submission_version_id uuid,add owner_notified_at timestamptz,
 add recording_bucket text, add recording_path text,add recording_file_name text,add recording_mime_type text,add recording_file_size_bytes bigint,
 add recording_uploaded_at timestamptz,add recording_expires_at timestamptz;
 alter table credit_transactions drop constraint credit_transactions_type_check;
 create table test_response_drafts(submission_id uuid,tester_user_id uuid);
 create table test_response_favorites(user_id uuid);
 create table recording_transcripts(response_id uuid,owner_user_id uuid);
 create table private.received_feedback_views(response_id uuid,owner_user_id uuid);
 create table recording_clips(creator_id uuid);
 create table chat_notification_outbox(recipient_user_id uuid);
 create table chat_conversations(founder_user_id uuid,tester_user_id uuid);
 create table chat_messages(sender_user_id uuid);
 create table chat_read_states(user_id uuid);
 create table test_back_reminder_sequences(tester_user_id uuid,owner_user_id uuid,status text);
 create table private.earn_experiments(key text,status text);
 create table private.earn_experiment_assignments(user_id uuid,experiment_key text,variant text,first_completed_at timestamptz);
 create function public.user_has_completed_credited_test(uuid) returns boolean language sql as $$ select false $$;
 create function private.enroll_earn_experiment(p uuid) returns void language sql as $$ insert into private.earn_experiment_assignments values(p,'earn_activation_v1','B',null) $$;
 ${share}
 ${create}
 ${upload}
 ${participate}
 ${base.slice(base.indexOf("alter table public.profiles enable"), base.indexOf('drop policy if exists "submissions_select_live_or_own"'))}
 ${base.slice(base.indexOf('drop policy if exists "responses_select_related"'), base.indexOf('drop policy if exists "feedback_ratings_select_related"'))}
 ${contacts}
 ${roles.slice(roles.indexOf("create or replace function private.current_user_account_type()"), roles.indexOf("create or replace function private.current_user_has_paid_test_access()"))}
 create function private.current_user_has_paid_test_access() returns boolean language sql as $$ select false $$;
 ${roles.slice(roles.indexOf('drop policy if exists "submissions_select_live_or_own"'), roles.indexOf('drop policy if exists "question_sets_insert_own"'))}
 grant select on public.profiles,public.test_responses to authenticated;
 ${budget}
 ${creator}
 create trigger sync_transcript_owner_after_save after update of user_id on submissions for each row execute function private.sync_transcript_owner();
 create trigger enroll_earn_experiment_on_submission after insert or update of user_id on submissions for each row execute function private.enroll_earn_submission_trigger();
 create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
 insert into private.earn_experiments values('earn_activation_v1','running');
 insert into auth.users(id,is_anonymous,email,email_confirmed_at) values('${guest}',true,null,null),('${owner}',false,'owner@example.com',now()),('${other}',false,'other@example.com',now());
 insert into auth.sessions values('${guestSession}','${guest}'),('${ownerSession}','${owner}');
 `);
}, 30000);
beforeEach(async () => {
  await login(guest);
  await db.exec("begin");
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db.close();
});

it("publishes once, lists immediately and reveals only public search fields", async () => {
  const test = await publish();
  expect(await publish()).toEqual(test);
  expect(
    await rows(
      "select is_open_for_more_tests,private.earn_listing_locked(user_id) locked from submissions",
    ),
  ).toEqual([{ is_open_for_more_tests: true, locked: false }]);
  expect(await rows("select * from private.earn_experiment_assignments")).toEqual([]);
  await login("");
  await db.exec("set local role anon");
  const expected = [{ name: "Corner shop", domain: "shop.example", slug: "corner-shop" }];
  expect(await rows("select * from search_unclaimed_tests('corner')")).toEqual(expected);
  expect(await rows("select * from search_unclaimed_tests('https://shop.example/cart')")).toEqual(
    expected,
  );
  expect(await rows("select * from search_unclaimed_tests('hidden')")).toEqual([]);
  await expect(merge()).rejects.toThrow(/permission denied/);
});
it("allows the guest to edit their own test without exposing unrelated profiles or write access", async () => {
  await db.exec("set local role authenticated");
  const first = await publish();
  expect(await rows("select id,email from profiles")).toEqual([{ id: guest, email: null }]);
  expect(
    await rows(
      `update submissions set product_name='My change' where id='${first.id}' returning id`,
    ),
  ).toEqual([{ id: first.id }]);
  await login(other);
  expect(
    await rows(
      `update submissions set product_name='Wrong browser' where id='${first.id}' returning id`,
    ),
  ).toEqual([]);
  await expect(merge()).rejects.toThrow(/permission denied/);
});
it("rejects a second guest publication", async () => {
  await publish();
  await expect(publish(null, id(11))).rejects.toThrow(/Claim your test/);
});
it("rejects direct publication outside the guest RPC", async () => {
  await expect(
    db.query("select create_recording_submission('App','',array['Try it.'],$1)", [
      JSON.stringify({ website: "https://example.com" }),
    ]),
  ).rejects.toThrow(/test creator/);
});
it("converts in place and keeps old share URLs when publishing again", async () => {
  const first = await publish();
  await db.exec(
    `update auth.users set is_anonymous=false,email='guest@example.com',email_confirmed_at=now() where id='${guest}'`,
  );
  expect(await rows("select * from search_unclaimed_tests('corner')")).toEqual([]);
  await publish(guest, id(8));
  expect(
    await rows(`select status, is_open_for_more_tests from submissions where id='${first.id}'`),
  ).toEqual([{ status: "live", is_open_for_more_tests: false }]);
});
it("accepts a public recording, awards a guest credit and transfers access exactly once", async () => {
  const first = await publish();
  await login(owner);
  const old = await publish(owner);
  await login(other);
  const target = await publish(other);
  await login("");
  const key = "public-test-browser-295";
  const bucket = "r2:test-response-recordings";
  await db.exec(`insert into test_response_recording_uploads(tester_user_id,public_tester_key,storage_bucket,object_key,upload_mode,status,file_name,mime_type,file_size_bytes)
 values(null,'${key}','${bucket}','draft/${key}/sample.webm','single','completed','sample.webm','video/webm',1950000),
 ('${guest}',null,'${bucket}','draft/${guest}/sample.webm','single','completed','sample.webm','video/webm',1950000);`);
  await db.query("select submit_public_test_response($1,'[]',300,$2,$3,$4)", [
    first.id,
    key,
    bucket,
    `draft/${key}/sample.webm`,
  ]);
  expect(await rows("select owner_email_suppressed from test_responses")).toEqual([
    { owner_email_suppressed: true },
  ]);
  await login(guest);
  await db.query("select submit_test_response($1,'[]',300,$2,$3)", [
    target.id,
    bucket,
    `draft/${guest}/sample.webm`,
  ]);
  expect(await rows("select type,amount from credit_transactions")).toEqual([
    { type: "earned_test", amount: 1 },
  ]);
  await login("");
  await db.exec(`insert into credit_transactions(user_id,type,amount,reason) values('${guest}','adjustment',1,'prior balance');
 insert into credit_transactions(user_id,type,amount,reason,related_test_response_id)
 select '${guest}','feedback_unlock',-1,'already open',id from test_responses where submission_id='${first.id}';
 insert into recording_transcripts select id,'${guest}' from test_responses where submission_id='${first.id}';
 insert into private.received_feedback_views select id,'${guest}' from test_responses where submission_id='${first.id}';
 set local role service_role;`);
  await merge();
  await merge();
  await db.exec("reset role");
  expect(await rows(`select owner_user_id from recording_transcripts`)).toEqual([
    { owner_user_id: owner },
  ]);
  expect(await rows("select owner_user_id from private.received_feedback_views")).toEqual([
    { owner_user_id: owner },
  ]);
  expect(
    await rows(
      "select tester_user_id from test_response_recording_uploads where tester_user_id is not null",
    ),
  ).toEqual([{ tester_user_id: owner }]);
  expect(
    await rows(
      `select sum(amount)::integer balance,count(*) filter(where type='feedback_unlock')::integer unlocks from credit_transactions where user_id='${owner}'`,
    ),
  ).toEqual([{ balance: 1, unlocks: 1 }]);
  expect(
    await rows(
      `select id,status,is_open_for_more_tests from submissions where user_id='${owner}' order by is_open_for_more_tests desc`,
    ),
  ).toEqual([
    { id: first.id, status: "live", is_open_for_more_tests: true },
    { id: old.id, status: "live", is_open_for_more_tests: false },
  ]);
});
it("prevents a credit-bearing review from becoming a self-review", async () => {
  const first = await publish();
  await login(owner);
  const bucket = "r2:test-response-recordings";
  const path = `draft/${owner}/sample.webm`;
  await db.exec(`insert into test_response_recording_uploads(tester_user_id,storage_bucket,object_key,upload_mode,status,file_name,mime_type,file_size_bytes)
    values('${owner}','${bucket}','${path}','single','completed','sample.webm','video/webm',1950000)`);
  await db.query("select submit_test_response($1,'[]',300,$2,$3)", [first.id, bucket, path]);
  await login("");
  await db.exec("savepoint before_merge");
  await expect(merge()).rejects.toThrow(/Overlapping reviews/);
  await db.exec("rollback to before_merge");
  expect(await rows("select user_id from submissions")).toEqual([{ user_id: guest }]);
  expect(await rows("select user_id, amount from credit_transactions")).toEqual([
    { user_id: owner, amount: 1 },
  ]);
});
it("limits the analysis budget and keeps the budget service-only", async () => {
  await db.exec("set local role service_role");
  const results = await rows(
    "select reserve_draft_request('same-client') as allowed from generate_series(1,16)",
  );
  expect(results.slice(0, 15)).toEqual(Array(15).fill({ allowed: true }));
  expect(results[15]).toEqual({ allowed: false });
  await db.exec("set local role authenticated");
  await expect(rows("select reserve_draft_request('another-client')")).rejects.toThrow(
    /permission denied/,
  );
});
it("rejects an unrelated session", async () => {
  await publish();
  await expect(
    db.query("select merge_guest_test($1,$2,$3,$4)", [guest, owner, ownerSession, ownerSession]),
  ).rejects.toThrow(/Verify both/);
});
it.each(["account_type='tester'", "ban_status='banned'"])(
  "rejects restricted accounts %s",
  async (set) => {
    await publish();
    await login("");
    await db.exec(`update profiles set ${set} where id='${owner}'`);
    await expect(merge()).rejects.toThrow(/active founder/);
  },
);
