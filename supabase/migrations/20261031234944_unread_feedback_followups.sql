-- Only new, confirmed new_feedback deliveries enter this sequence. Historical
-- emails are not backfilled because their owners' earlier views were not recorded.
create table private.received_feedback_views (
  response_id uuid not null references public.test_responses(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default clock_timestamp(),
  primary key(response_id, owner_user_id)
);
create index received_feedback_views_owner_idx on private.received_feedback_views(owner_user_id);
create table private.unread_feedback_followups (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null references public.test_responses(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  initial_sent_at timestamptz not null,
  stage smallint not null check(stage in (1,2)),
  due_at timestamptz not null,
  next_attempt_at timestamptz not null,
  status text not null default 'pending' check(status in
    ('pending','claimed','sending','sent','cancelled','failed','review')),
  attempt_count integer not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  provider_message_id text,
  sent_at timestamptz,
  unique(response_id, owner_user_id, stage)
);
create index unread_feedback_followups_owner_idx on private.unread_feedback_followups(owner_user_id);
create index unread_feedback_followups_due_idx on private.unread_feedback_followups(next_attempt_at)
  where status='pending';
create index unread_feedback_followups_lease_idx on private.unread_feedback_followups(lease_until)
  where status in ('claimed','sending');
alter table private.received_feedback_views enable row level security;
alter table private.unread_feedback_followups enable row level security;
revoke all on private.received_feedback_views, private.unread_feedback_followups
  from public, anon, authenticated, service_role;

-- Keep the existing access/credit operation intact. Email, Analytics, direct URLs,
-- and next/previous recording navigation all call this public operation.
create function private.open_and_track_received_feedback(p_response_id uuid, p_version_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_result jsonb; v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'Sign in to view feedback.' using errcode='42501'; end if;
  v_result := private.open_received_feedback(p_response_id,p_version_id);
  if v_result->>'status' in ('free','unlocked') then
    insert into private.received_feedback_views(response_id,owner_user_id)
      values(p_response_id,v_owner) on conflict do nothing;
    update private.unread_feedback_followups set status='cancelled'
      where response_id=p_response_id and owner_user_id=v_owner
        and status in ('pending','claimed','failed');
  end if;
  return v_result;
end; $$;
revoke all on function private.open_and_track_received_feedback(uuid,uuid) from public,anon,authenticated;
grant execute on function private.open_and_track_received_feedback(uuid,uuid) to authenticated;
create or replace function public.open_received_feedback(p_response_id uuid, p_version_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.open_and_track_received_feedback(p_response_id,p_version_id);
$$;
revoke all on function public.open_received_feedback(uuid,uuid) from public,anon;
grant execute on function public.open_received_feedback(uuid,uuid) to authenticated;

create function private.enqueue_unread_feedback_followups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.template_key <> 'new_feedback' or new.status <> 'sent' then return new; end if;
  insert into private.unread_feedback_followups(response_id,owner_user_id,initial_sent_at,stage,due_at,next_attempt_at)
    select r.id,s.user_id,new.created_at,stage,
      new.created_at + case stage when 1 then interval '24 hours' else interval '72 hours' end,
      new.created_at + case stage when 1 then interval '24 hours' else interval '72 hours' end
    from public.test_responses r join public.submissions s on s.id=r.submission_id
    cross join generate_series(1,2) stage
    where r.id=new.related_response_id and s.user_id=new.recipient_user_id
      and not exists(select 1 from private.received_feedback_views v
        where v.response_id=r.id and v.owner_user_id=s.user_id)
    on conflict(response_id,owner_user_id,stage) do nothing;
  return new;
end; $$;
revoke all on function private.enqueue_unread_feedback_followups() from public,anon,authenticated;
create trigger enqueue_unread_feedback_followups after insert on public.email_delivery_logs
  for each row execute function private.enqueue_unread_feedback_followups();

create function private.unread_feedback_followup_context(p_job_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ownerId',q.owner_user_id,'email',p.email,
    'productName',s.product_name,'submissionId',s.id,'responseId',r.id)
  from private.unread_feedback_followups q
  join public.test_responses r on r.id=q.response_id
  join public.submissions s on s.id=r.submission_id and s.user_id=q.owner_user_id
  join public.profiles p on p.id=q.owner_user_id
  where q.id=p_job_id and p.ban_status='clear' and nullif(trim(p.email),'') is not null
    and r.status='approved' and r.recording_deleted_at is null
    and r.recording_bucket is not null and r.recording_path is not null
    and (r.credit_awarded or r.public_tester_key is not null)
    and not exists(select 1 from private.received_feedback_views v
      where v.response_id=q.response_id and v.owner_user_id=q.owner_user_id);
$$;
revoke all on function private.unread_feedback_followup_context(uuid) from public,anon,authenticated;

-- Service-only queue interface: browser roles cannot read, enqueue, or send mail.
create function private.unread_feedback_followup_worker(p_action text, p_job_id uuid default null,
  p_lease_id uuid default null, p_outcome text default null, p_provider_id text default null,
  p_limit integer default 25) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_job private.unread_feedback_followups; v_context jsonb; v_result jsonb; v_sent_at timestamptz;
begin
  if p_action='inspect' then
    return jsonb_build_object('due',(select count(*) from private.unread_feedback_followups q
      where status='pending' and due_at<=now() and next_attempt_at<=now()
        and private.unread_feedback_followup_context(q.id) is not null
        and (stage=1 or exists(select 1 from private.unread_feedback_followups first
          where first.response_id=q.response_id and first.owner_user_id=q.owner_user_id
            and first.stage=1 and first.status='sent' and first.sent_at<=now()-interval '48 hours'))),
      'review',(select count(*) from private.unread_feedback_followups where status='review'),
      'failed',(select count(*) from private.unread_feedback_followups where status='failed'));
  elsif p_action='claim' then
    -- An expired send may have reached the provider. Never automatically resend it.
    update private.unread_feedback_followups set status='review'
      where status='sending' and lease_until<=now();
    update private.unread_feedback_followups set
      status=case when attempt_count>=5 then 'failed' else 'pending' end,
      lease_id=null,lease_until=null where status='claimed' and lease_until<=now();
    update private.unread_feedback_followups q set status='cancelled'
      where status='pending' and private.unread_feedback_followup_context(q.id) is null;
    with candidates as (
      select q.id from private.unread_feedback_followups q
      where q.status='pending' and q.due_at<=now() and q.next_attempt_at<=now() and q.attempt_count<5
        and (q.stage=1 or exists(select 1 from private.unread_feedback_followups first
          where first.response_id=q.response_id and first.owner_user_id=q.owner_user_id
            and first.stage=1 and first.status='sent' and first.sent_at<=now()-interval '48 hours'))
      order by q.next_attempt_at,q.id limit greatest(1,least(coalesce(p_limit,25),100))
      for update of q skip locked
    ), claimed as (
      update private.unread_feedback_followups q set status='claimed',lease_id=gen_random_uuid(),
        lease_until=now()+interval '5 minutes',attempt_count=attempt_count+1
      from candidates c where c.id=q.id returning q.id,q.lease_id,q.stage
    ) select coalesce(jsonb_agg(to_jsonb(claimed)),'[]'::jsonb) into v_result from claimed;
    return v_result;
  end if;
  select * into v_job from private.unread_feedback_followups
    where id=p_job_id and lease_id=p_lease_id for update;
  if not found then return null; end if;
  if p_action in ('prepare','begin') then
    if v_job.status<>'claimed' or v_job.lease_until<=now() or v_job.due_at>now() then return null; end if;
    v_context := private.unread_feedback_followup_context(p_job_id);
    if v_context is null then
      update private.unread_feedback_followups set status='cancelled' where id=p_job_id;
      return null;
    end if;
    if p_action='begin' then
      update private.unread_feedback_followups set status='sending' where id=p_job_id;
    end if;
    return v_context;
  elsif p_action='finish' then
    if v_job.status not in ('claimed','sending','review') then return null; end if;
    if p_outcome is null or p_outcome not in ('sent','rejected','unknown','deferred') then
      raise exception 'Invalid outcome';
    end if;
    if (p_outcome='deferred') <> (v_job.status='claimed') then return null; end if;
    v_sent_at := clock_timestamp();
    update private.unread_feedback_followups set
      status=case when p_outcome='sent' then 'sent' when p_outcome='unknown' then 'review'
        when attempt_count>=5 then 'failed' else 'pending' end,
      sent_at=case when p_outcome='sent' then v_sent_at else sent_at end,
      provider_message_id=coalesce(p_provider_id,provider_message_id),
      next_attempt_at=now()+interval '5 minutes'*power(2,least(attempt_count-1,4)),
      lease_until=null where id=p_job_id;
    if p_outcome='sent' and v_job.stage=1 then
      -- Delayed workers must not send the two follow-ups together after an outage.
      update private.unread_feedback_followups set due_at=greatest(due_at,v_sent_at+interval '48 hours'),
        next_attempt_at=greatest(next_attempt_at,v_sent_at+interval '48 hours')
        where response_id=v_job.response_id and owner_user_id=v_job.owner_user_id and stage=2 and status='pending';
    end if;
    return 'true'::jsonb;
  end if;
  raise exception 'Invalid follow-up action';
end; $$;
revoke all on function private.unread_feedback_followup_worker(text,uuid,uuid,text,text,integer)
  from public,anon,authenticated;
grant execute on function private.unread_feedback_followup_worker(text,uuid,uuid,text,text,integer) to service_role;
create function public.unread_feedback_followup_worker(p_action text, p_job_id uuid default null,
  p_lease_id uuid default null, p_outcome text default null, p_provider_id text default null,
  p_limit integer default 25) returns jsonb language sql security invoker set search_path = '' as $$
  select private.unread_feedback_followup_worker(p_action,p_job_id,p_lease_id,p_outcome,p_provider_id,p_limit);
$$;
revoke all on function public.unread_feedback_followup_worker(text,uuid,uuid,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.unread_feedback_followup_worker(text,uuid,uuid,text,text,integer) to service_role;

-- Reuse the existing notification's presentation, including any owner-approved
-- inline email styles. No new visual constants or unrelated template changes.
do $$
declare v_original text; v_html text; v_copy text; v_stage integer;
begin
  select html_template into strict v_original from public.email_templates where key='new_feedback';
  for v_stage in 1..2 loop
    v_copy := case v_stage when 1 then
      'Someone tried <strong>{{ownerProductName}}</strong>. See what they had to say.' else
      'Someone tested <strong>{{ownerProductName}}</strong> and left you feedback. See what they had to say.' end;
    v_html := regexp_replace(v_original,
      '<p>Someone just tested <strong>\{\{ownerProductName\}\}</strong>\.</p>\s*<p>[^<]*</p>',
      '<p>'||v_copy||'</p>');
    if v_html=v_original then raise exception 'New feedback template needs review before cloning follow-ups'; end if;
    -- Long sign-in links and product names must wrap on narrow email viewports.
    v_html := replace(v_html,'<div style="','<div style="word-wrap: break-word; overflow-wrap: anywhere; ');
    v_html := replace(v_html,'Open Analytics','View Feedback');
    if position('Or open this link directly' in v_html)=0 then
      v_html := replace(v_html,'</div>','<p>Or open this link directly: <a href="{{feedbackUrl}}">{{feedbackUrl}}</a></p></div>');
    end if;
    insert into public.email_templates(key,description,subject_template,text_template,html_template)
      values('unread_feedback_followup_'||v_stage,
        'Unread feedback follow-up '||v_stage||'; cancelled when the owner opens this test.',
        case v_stage when 1 then 'Your feedback for {{ownerProductName}}'
          else 'One last reminder: your {{ownerProductName}} feedback' end,
        regexp_replace(v_copy,'</?strong>','','g')||E'\n\nView Feedback:\n{{feedbackUrl}}\n\nOr open this link directly: {{feedbackUrl}}',
        v_html);
  end loop;
end; $$;
