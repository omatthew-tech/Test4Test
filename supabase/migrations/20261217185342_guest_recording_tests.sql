begin;
set local lock_timeout = '5s';

-- Some installations still pause earlier URLs. Leave previously moderated or
-- paused rows alone. Only the Earn selection changes when a new test goes live.
drop trigger if exists pause_other_live_submissions_for_owner_on_submissions on public.submissions;
drop index if exists public.submissions_one_live_per_user_idx;
drop trigger if exists enforce_single_earn_submission_on_submissions on public.submissions;
create unique index if not exists submissions_one_earn_test_per_user_idx
  on public.submissions(user_id) where status='live' and is_open_for_more_tests and user_id is not null;

create or replace function private.enforce_single_earn_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'live' then
    new.is_open_for_more_tests := false;
    return new;
  end if;

  if new.is_open_for_more_tests = true and new.user_id is not null then
    update public.submissions submissions
    set is_open_for_more_tests = false
    where submissions.user_id = new.user_id
      and submissions.status = 'live'
      and submissions.is_open_for_more_tests = true
      and submissions.id is distinct from new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_single_earn_submission()
  from public, anon, authenticated;

create trigger enforce_single_earn_submission_on_submissions
  before insert or update of user_id, status, is_open_for_more_tests
  on public.submissions
  for each row
  execute procedure private.enforce_single_earn_submission();

create or replace function public.activate_earn_submission(
  p_submission_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account_type text;
  v_submission_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in before choosing an Earn test.';
  end if;

  if not public.current_user_has_app_access() then
    raise exception 'Your account cannot access Test4Test right now.';
  end if;

  select profiles.account_type
  into v_account_type
  from public.profiles profiles
  where profiles.id = v_user_id;

  if v_account_type is distinct from 'founder' then
    raise exception 'Only founder accounts can choose an Earn test.';
  end if;

  -- Lock the owner's rows in a stable order so concurrent swaps cannot leave two
  -- tests selected or overwrite one another unpredictably.
  perform submissions.id
  from public.submissions submissions
  where submissions.user_id = v_user_id
  order by submissions.id
  for update;

  select submissions.id
  into v_submission_id
  from public.submissions submissions
  where submissions.id = p_submission_id
    and submissions.user_id = v_user_id
    and submissions.status = 'live';

  if v_submission_id is null then
    raise exception 'That test is unavailable for Earn while it is paused or under review.';
  end if;

  update public.submissions submissions
  set is_open_for_more_tests = true
  where submissions.id = v_submission_id
  returning submissions.id into v_submission_id;

  return v_submission_id;
end;
$$;

revoke all on function public.activate_earn_submission(uuid)
  from public, anon, authenticated;
grant execute on function public.activate_earn_submission(uuid)
  to authenticated;


-- Guest status always comes from Auth, never editable profile fields.
alter table public.profiles alter column email drop not null;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymous then
    insert into public.profiles(id, email, display_name, account_type)
    values(new.id,null,'Guest','founder');
  else
    insert into public.profiles(id,email,display_name)
    values(new.id,new.email,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),
      nullif(new.raw_user_meta_data->>'full_name',''),split_part(new.email,'@',1)))
    on conflict(id) do update set email=excluded.email,display_name=excluded.display_name;
  end if;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create table private.guest_tests (
  guest_id uuid primary key references public.profiles(id) on delete cascade,
  submission_id uuid not null unique references public.submissions(id) on delete cascade,
  merged_to uuid references public.profiles(id) on delete set null,
  merged_at timestamptz
);
create table private.test_publications(
  user_id uuid references public.profiles(id) on delete cascade,
  request_id uuid not null,
  submission_id uuid not null references public.submissions(id) on delete cascade,
  primary key(user_id,request_id)
);
alter table private.guest_tests enable row level security;
alter table private.test_publications enable row level security;
revoke all on private.guest_tests,private.test_publications from public,anon,authenticated;

-- Anonymous Auth sessions have the authenticated database role. Limit the
-- existing app-wide profile lookup to the guest and visible recording contacts.
-- The response subquery runs as the caller, including the feedback unlock policy.
create function private.current_user_is_guest() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users where id=auth.uid() and is_anonymous);
$$;
revoke all on function private.current_user_is_guest() from public,anon;
grant execute on function private.current_user_is_guest() to authenticated;
create policy guest_profile_contacts on public.profiles as restrictive for select to authenticated
  using (id=(select auth.uid()) or not (select private.current_user_is_guest()) or id in (
    select r.tester_user_id from public.test_responses r
    join public.submissions s on s.id=r.submission_id where s.user_id=(select auth.uid())
  ));

create function private.protect_guest_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid()=old.id and new.ban_status is distinct from old.ban_status then
    raise exception 'Account status cannot be changed.' using errcode='42501';
  end if;
  if exists(select 1 from auth.users where id=new.id and is_anonymous) then
    new.email:=null;
  end if;
  return new;
end;
$$;
create trigger protect_guest_profile before update on public.profiles
  for each row execute function private.protect_guest_profile();

create function private.finish_guest_conversion() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.is_anonymous and not new.is_anonymous and new.email_confirmed_at is not null then
    if exists(select 1 from private.guest_tests where guest_id=new.id and merged_at is not null) then
      raise exception 'This test has already been claimed.';
    end if;
    update public.profiles set email=new.email,
      display_name=case when display_name='Guest' then split_part(new.email,'@',1) else display_name end
      where id=new.id;
  end if;
  return new;
end;
$$;
create trigger finish_guest_conversion after update of is_anonymous,email_confirmed_at on auth.users
  for each row execute function private.finish_guest_conversion();

-- Only the transactional publishing endpoint can create a guest submission.
-- The owner lock and unique guest slot also protect races with direct table writes.
create function private.reserve_guest_test() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from auth.users where id=new.user_id and is_anonymous) then return new; end if;
  if tg_op='INSERT' then
    if current_setting('test4test.publishing_guest',true) is distinct from new.user_id::text then
      raise exception 'Use the test creator to publish a guest test.' using errcode='42501';
    end if;
    insert into private.guest_tests(guest_id,submission_id) values(new.user_id,new.id);
  elsif new.user_id is distinct from old.user_id or (new.public_share_slug is distinct from old.public_share_slug and
    (old.public_share_slug is not null or current_setting('test4test.publishing_guest',true) is distinct from new.user_id::text)) then
    raise exception 'The guest test link cannot be changed.';
  end if;
  if not new.requires_recording or new.reward_type<>'credit' or new.promoted or new.needs_google_play_closed_testers then
    raise exception 'Guest tests must be standard recording tests.';
  end if;
  return new;
end;
$$;
-- Reserve after the new row exists and before experiment enrollment (alphabetical order).
create trigger assign_guest_test after insert or update on public.submissions
  for each row execute function private.reserve_guest_test();
revoke all on function private.protect_guest_profile(), private.finish_guest_conversion(),
  private.reserve_guest_test() from public,anon,authenticated;

create or replace function private.enroll_earn_submission_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'live' and new.is_open_for_more_tests
     and not exists(select 1 from private.guest_tests where submission_id=new.id) then
    perform private.enroll_earn_experiment(new.user_id);
  end if;
  return new;
end;
$$;

create or replace function private.earn_listing_locked(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from private.guest_tests g join public.submissions s on s.id=g.submission_id
      where s.user_id=p_user_id and s.status='live' and s.is_open_for_more_tests
  ) and exists (
    select 1 from private.earn_experiment_assignments a
    join private.earn_experiments e on e.key = a.experiment_key
    where a.user_id = p_user_id and a.variant = 'B'
      and e.status in ('running', 'paused') and a.first_completed_at is null
      and not public.user_has_completed_credited_test(p_user_id)
  );
$$;


create function private.publish_recording_test(
  p_request_id uuid,p_product_name text,p_description text,p_instruction_steps text[],
  p_access_links jsonb,p_expected_owner uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  guest boolean;
  test_id uuid;
  slug text;
begin
  select u.is_anonymous into guest from auth.users u join public.profiles p on p.id=u.id
    where p.id=actor and p.account_type='founder' and p.ban_status='clear'
      and (u.banned_until is null or u.banned_until<=now())
      and (u.is_anonymous or u.email_confirmed_at is not null) for update of p;
  if not found or (actor is distinct from p_expected_owner and not (guest and p_expected_owner is null)) then
    raise exception 'Your sign-in changed. Refresh before publishing.' using errcode='42501';
  end if;
  select s.id,s.public_share_slug into test_id,slug from private.test_publications r
    join public.submissions s on s.id=r.submission_id and s.user_id=actor
    where r.user_id=actor and r.request_id=p_request_id;
  if found then return jsonb_build_object('id',test_id,'slug',slug); end if;
  if guest and exists(select 1 from private.guest_tests where guest_id=actor) then
    raise exception 'Claim your test with email before creating another.';
  end if;
  if length(p_product_name)>120 or length(p_description)>2000 or
    exists(select from unnest(p_instruction_steps) t where length(t)>2000) then
    raise exception 'Shorten the app name, description or instructions.';
  end if;
  if exists(select 1 from jsonb_each(p_access_links) e
    cross join lateral (select case when e.key='other' then e.value->>'url' else e.value#>>'{}' end as url) link
    where coalesce(link.url,'') !~* '^https?://([[:alnum:]]([[:alnum:]-]*[[:alnum:]])?\.)+[a-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
      or link.url ~* '^https?://[^/?#]+\.(local|localhost|internal|onion)([:/?#]|$)') then
    raise exception 'Use public HTTP or HTTPS links.';
  end if;
  if guest then perform set_config('test4test.publishing_guest',actor::text,true); end if;
  test_id:=public.create_recording_submission(p_product_name,p_description,p_instruction_steps,p_access_links);
  slug:=public.upsert_submission_share_link(test_id,null)->>'slug';
  if nullif(slug,'') is null then raise exception 'Could not reserve your link.'; end if;
  perform set_config('test4test.publishing_guest','',true);
  insert into private.test_publications(user_id,request_id,submission_id) values(actor,p_request_id,test_id);
  return jsonb_build_object('id',test_id,'slug',slug);
end;
$$;

create function public.publish_recording_test(
  p_request_id uuid,p_product_name text,p_description text,p_instruction_steps text[],
  p_access_links jsonb,p_expected_owner uuid
) returns jsonb language sql security invoker set search_path='' as $$
  select private.publish_recording_test($1,$2,$3,$4,$5,$6);
$$;
revoke all on function private.publish_recording_test(uuid,text,text,text[],jsonb,uuid),
  public.publish_recording_test(uuid,text,text,text[],jsonb,uuid) from public,anon;
grant execute on function private.publish_recording_test(uuid,text,text,text[],jsonb,uuid),
  public.publish_recording_test(uuid,text,text,text[],jsonb,uuid) to authenticated;

-- Do not disclose URL parameters, accounts, recordings, or any authority to claim.
create function private.search_unclaimed_tests(p_query text)
returns table(name text,domain text,slug text) language plpgsql stable security definer set search_path='' as $$
declare term text:=lower(trim(left(p_query,250)));
begin
  term:=regexp_replace(regexp_replace(term,'^(https?://)?(www\.)?',''),'[?#].*$','');
  term:=rtrim(term,'/');
  if coalesce(length(term),0)<2 or not public.current_user_has_app_access() then return; end if;
  return query
    select s.product_name,split_part(dest.host_path,'/',1),s.public_share_slug
    from private.guest_tests g join auth.users u on u.id=g.guest_id and u.is_anonymous
    join public.submissions s on s.id=g.submission_id and s.user_id=g.guest_id
    cross join lateral (select regexp_replace(regexp_replace(lower(s.access_url),'^https?://(www\.)?',''),'[?#].*$','') host_path) dest
    where g.merged_at is null and s.status='live' and s.public_share_slug is not null
      and public.profile_is_clear(s.user_id)
      and (strpos(lower(s.product_name),term)>0 or strpos(dest.host_path,term)>0)
    order by s.created_at desc,s.id limit 20;
end;
$$;
create function public.search_unclaimed_tests(p_query text)
returns table(name text,domain text,slug text) language sql stable security invoker set search_path='' as $$
  select * from private.search_unclaimed_tests(p_query);
$$;
revoke all on function private.search_unclaimed_tests(text),public.search_unclaimed_tests(text) from public;
grant usage on schema private to anon,authenticated,service_role;
grant execute on function private.search_unclaimed_tests(text),public.search_unclaimed_tests(text) to anon,authenticated;

-- Suppress mail at event time, including the scheduled retry path after a claim.
alter table public.test_responses add column owner_email_suppressed boolean not null default false;
create function private.suppress_guest_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.owner_email_suppressed:=exists(select 1 from public.submissions s
    join auth.users u on u.id=s.user_id where s.id=new.submission_id and u.is_anonymous);
  return new;
end;
$$;
revoke all on function private.suppress_guest_email() from public,anon,authenticated;
create trigger suppress_guest_email before insert on public.test_responses
  for each row execute function private.suppress_guest_email();
create or replace function public.enqueue_new_feedback_notification()
returns trigger
language plpgsql
security definer
set search_path = public, vault, net
as $$
declare
  v_project_url text;
  v_reminder_secret text;
begin
  if new.owner_email_suppressed or new.status <> 'approved'
     or (
       not coalesce(new.credit_awarded, false)
       and nullif(trim(coalesce(new.public_tester_key, '')), '') is null
     )
     or new.owner_notified_at is not null then
    return new;
  end if;

  select decrypted_secret
  into v_project_url
  from vault.decrypted_secrets
  where name = 'project_url'
  order by created_at desc
  limit 1;

  select decrypted_secret
  into v_reminder_secret
  from vault.decrypted_secrets
  where name = 'test_back_reminder_cron_secret'
  order by created_at desc
  limit 1;

  if coalesce(v_project_url, '') = '' or coalesce(v_reminder_secret, '') = '' then
    raise notice 'Skipping new feedback notification because Vault secrets project_url or test_back_reminder_cron_secret are missing.';
    return new;
  end if;

  perform net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/send-test-results-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-reminder-secret', v_reminder_secret
    ),
    body := jsonb_build_object(
      'responseId', new.id,
      'source', 'database_trigger'
    ),
    timeout_milliseconds := 10000
  );

  return new;
end;
$$;
revoke all on function public.enqueue_new_feedback_notification() from public,anon,authenticated;
-- The hosted schema may have an older notification trigger or none at all.
drop trigger if exists enqueue_new_feedback_notification_on_response on public.test_responses;
create trigger enqueue_new_feedback_notification_on_response
  after insert or update of status,credit_awarded on public.test_responses
  for each row execute function public.enqueue_new_feedback_notification();

create function private.skip_guest_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from auth.users where id=(to_jsonb(new)->>tg_argv[0])::uuid and is_anonymous)
    then return null; end if;
  return new;
end;
$$;
revoke all on function private.skip_guest_delivery() from public,anon,authenticated;
create trigger skip_guest_chat_email before insert on public.chat_notification_outbox
  for each row execute function private.skip_guest_delivery('recipient_user_id');
create trigger skip_guest_test_back before insert on public.test_back_reminder_sequences
  for each row execute function private.skip_guest_delivery('owner_user_id');

-- Existing ownership changes invalidate transcripts. Preserve them only for a
-- verified transfer recorded in the private table by this transaction.
create or replace function private.sync_transcript_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.user_id is distinct from old.user_id then
    if exists(select 1 from private.guest_tests where guest_id=old.user_id
      and submission_id=new.id and merged_to=new.user_id) then
      update public.recording_transcripts t set owner_user_id=new.user_id from public.test_responses r
        where t.response_id=r.id and r.submission_id=new.id and t.owner_user_id=old.user_id;
    else
      delete from public.recording_transcripts t using public.test_responses r
        where t.response_id=r.id and r.submission_id=new.id;
    end if;
  end if;
  return new;
end;
$$;

-- Both identities have already been authenticated independently by the Edge
-- Function. Recheck their live Auth sessions and lock both balances in ID order.
create function private.merge_guest_test(p_guest uuid,p_owner uuid,p_guest_session uuid,p_owner_session uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  slot private.guest_tests%rowtype;
  balance integer;
  unlocks integer;
begin
  if p_guest=p_owner or not exists(select 1 from auth.sessions where id=p_guest_session and user_id=p_guest)
    or not exists(select 1 from auth.sessions where id=p_owner_session and user_id=p_owner) then
    raise exception 'Verify both accounts.' using errcode='42501';
  end if;
  perform 1 from auth.users where id in(p_guest,p_owner) order by id for update;
  perform 1 from public.profiles where id in(p_guest,p_owner) order by id for update;
  select * into slot from private.guest_tests where guest_id=p_guest for update;
  if not found then raise exception 'No guest test to claim.'; end if;
  if slot.merged_to=p_owner then return p_owner; end if;
  if slot.merged_at is not null or not exists (
    select from auth.users u join public.profiles p on p.id=u.id where p.id=p_guest
      and u.is_anonymous and p.account_type='founder' and p.ban_status='clear'
      and (u.banned_until is null or u.banned_until<=now())
  ) or not exists (
    select from auth.users u join public.profiles p on p.id=u.id where p.id=p_owner
      and not u.is_anonymous and u.email_confirmed_at is not null and p.account_type='founder'
      and p.ban_status='clear' and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'A verified, active founder account is required.' using errcode='42501'; end if;

  perform 1 from public.submissions where user_id in(p_guest,p_owner) order by id for update;
  if not exists(select 1 from public.submissions where id=slot.submission_id and user_id=p_guest)
    then raise exception 'Guest test unavailable.'; end if;
  -- Never turn a review into a self-review or pay twice for the same test.
  if exists(select 1 from public.test_responses r join public.submissions s on s.id=r.submission_id
    where (r.tester_user_id=p_guest and s.user_id=p_owner) or (r.tester_user_id=p_owner and s.user_id=p_guest))
    or exists(select 1 from public.test_responses a join public.test_responses b using(submission_id)
      where a.tester_user_id=p_guest and b.tester_user_id=p_owner)
    then raise exception 'Overlapping reviews' using errcode='23505'; end if;

  update private.guest_tests set merged_to=p_owner,merged_at=now() where guest_id=p_guest;
  update public.submissions set user_id=p_owner,is_open_for_more_tests=(status='live')
    where id=slot.submission_id;
  update public.test_responses set tester_user_id=p_owner where tester_user_id=p_guest;
  update public.test_response_recording_uploads set tester_user_id=p_owner
    where tester_user_id=p_guest and attached_response_id is not null;
  update private.received_feedback_views set owner_user_id=p_owner where owner_user_id=p_guest;
  update public.feedback_ratings set rated_by_user_id=p_owner where rated_by_user_id=p_guest;
  update public.recording_clips set creator_id=p_owner where creator_id=p_guest;
  update public.test_response_favorites set user_id=p_owner where user_id=p_guest;
  update public.chat_conversations set founder_user_id=p_owner where founder_user_id=p_guest;
  update public.chat_conversations set tester_user_id=p_owner where tester_user_id=p_guest;
  update public.chat_messages set sender_user_id=p_owner where sender_user_id=p_guest;
  update public.chat_read_states set user_id=p_owner where user_id=p_guest;
  update public.test_back_reminder_sequences set status='cancelled' where tester_user_id=p_guest and status='pending';

  -- Never rewrite immutable ledger history. Recreate spent entitlements with
  -- matching adjustments, so even a zero-balance guest keeps every unlock.
  select coalesce(sum(amount),0) into balance from public.credit_transactions where user_id=p_guest;
  insert into public.credit_transactions(user_id,type,amount,reason,related_test_response_id)
    select p_owner,'feedback_unlock',-1,'Previously unlocked before email claim',c.related_test_response_id
    from public.credit_transactions c join public.test_responses r on r.id=c.related_test_response_id
    where c.user_id=p_guest and c.type='feedback_unlock' and r.submission_id=slot.submission_id;
  get diagnostics unlocks = row_count;
  if unlocks>0 then
    insert into public.credit_transactions(user_id,type,amount,reason)
      values(p_owner,'adjustment',unlocks,'Carry forward guest recording access');
  end if;
  if balance<>0 then
    insert into public.credit_transactions(user_id,type,amount,reason) values
      (p_guest,'adjustment',-balance,'Transferred to verified account'),
      (p_owner,'adjustment',balance,'Transferred from guest test');
  end if;
  update public.profiles set ban_status='banned',banned_at=now() where id=p_guest;
  return p_owner;
end;
$$;
create function public.merge_guest_test(p_guest uuid,p_owner uuid,p_guest_session uuid,p_owner_session uuid)
returns uuid language sql security invoker set search_path='' as $$
  select private.merge_guest_test($1,$2,$3,$4);
$$;
revoke all on function private.merge_guest_test(uuid,uuid,uuid,uuid),
  public.merge_guest_test(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private.merge_guest_test(uuid,uuid,uuid,uuid),
  public.merge_guest_test(uuid,uuid,uuid,uuid) to service_role;

commit;
