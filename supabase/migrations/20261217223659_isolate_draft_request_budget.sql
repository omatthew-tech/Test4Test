-- Draft suggestions run before sign-in and do not depend on guest publication.
-- The Edge Function passes a hashed client address, never the page URL or IP.
create table if not exists private.draft_limits (
  key_hash text primary key,
  window_start timestamptz not null,
  requests integer not null
);
alter table private.draft_limits enable row level security;
revoke all on private.draft_limits from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on private.draft_limits to service_role;

create or replace function public.reserve_draft_request(p_key text)
returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  start_at timestamptz := date_trunc('hour', now());
  used integer;
begin
  delete from private.draft_limits where window_start < start_at;
  insert into private.draft_limits as quota (key_hash, window_start, requests)
    values (p_key, start_at, 1)
    on conflict (key_hash) do update set requests = quota.requests + 1
    returning requests into used;
  return used <= 15;
end;
$$;
revoke all on function public.reserve_draft_request(text) from public, anon, authenticated;
grant execute on function public.reserve_draft_request(text) to service_role;
