-- Keepalive (ADR 0003): the per-minute job writes the heartbeat, and the daily
-- keepalive Worker reads its age with the anon key.
--
-- The heartbeat lives in the `app` schema, which PostgREST doesn't expose and
-- anon can't use, so the only way in from outside is the RPC below.

create table app.heartbeat (
  id boolean primary key default true check (id), -- at most one row
  beat_at timestamptz not null
);

revoke all on app.heartbeat from public, anon, authenticated;

create or replace function app.tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform app.generate_doses();
  perform app.mark_missed_doses();
  perform app.write_heartbeat();
end;
$$;

revoke execute on function app.tick() from public, anon, authenticated;

create or replace function app.write_heartbeat()
returns void
language sql
set search_path = ''
as $$
  insert into app.heartbeat (id, beat_at) values (true, app.now())
  on conflict (id) do update set beat_at = excluded.beat_at;
$$;

revoke execute on function app.write_heartbeat() from public, anon, authenticated;

-- Seconds since the per-minute job last ran; null if it never has. The one
-- deliberate exception to the signed-in-owner rule: anon may call it, and it
-- returns that number and nothing else. security definer so anon needs no
-- grant on app.heartbeat; running a real query also counts as activity for the
-- free project's pause timer.
create or replace function public.heartbeat_age_seconds()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select floor(extract(epoch from app.now() - h.beat_at))::integer
  from app.heartbeat h;
$$;

revoke execute on function public.heartbeat_age_seconds() from public;
grant execute on function public.heartbeat_age_seconds() to anon, authenticated;
