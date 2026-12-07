-- Backups and Data Export (docs/spec/backups-export.md).
--
-- The daily backup job in the private backups repo ends each successful run
-- by calling record_backup() over its `postgres` connection. Settings reads
-- the time back for "Last backup", and the app shows "Backup overdue" when it
-- is more than 3 days old.
--
-- Like the heartbeat, the backup status is infrastructure: it lives in the
-- `app` schema, which PostgREST doesn't expose, and has no owner.

create table app.backup_status (
  id boolean primary key default true check (id), -- at most one row
  last_backup_at timestamptz not null
);

revoke all on app.backup_status from public, anon, authenticated;

-- Called by the backup job only (the `postgres` role), never by the app.
create or replace function public.record_backup()
returns void
language sql
set search_path = ''
as $$
  insert into app.backup_status (id, last_backup_at) values (true, app.now())
  on conflict (id) do update set last_backup_at = excluded.last_backup_at;
$$;

revoke execute on function public.record_backup() from public, anon, authenticated;

-- When the last backup ran; null if none has. For the signed-in owner (aal2).
-- security definer so the session needs no grant on app.backup_status.
create or replace function public.last_backup_at()
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.signed_in_owner();
  return (select b.last_backup_at from app.backup_status b);
end;
$$;

revoke execute on function public.last_backup_at() from public, anon;
grant execute on function public.last_backup_at() to authenticated;

-- Data Export: one versioned JSON document with one array per domain table,
-- rows as stored (Archived items and all history included). Infrastructure
-- tables are left out. security invoker, so RLS and the aal2 rule decide what
-- it reads: a session without aal2 gets empty arrays.
-- A new domain table must be added here; supabase/tests/backups/export.test.sql
-- fails until it is.
create or replace function public.export_all_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'format_version', 1,
    'exported_at', app.now(),
    'stock_items',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]') from public.stock_items t),
    'dose_schedules',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]') from public.dose_schedules t),
    'dose_times',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]') from public.dose_times t),
    'doses',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.due_at, t.id), '[]') from public.doses t),
    'restocks',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]') from public.restocks t),
    'stock_counts',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.counted_at, t.id), '[]') from public.stock_counts t),
    'authorizations',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]') from public.authorizations t),
    'appointments',
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.starts_at, t.id), '[]') from public.appointments t),
    'settings',
      (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.settings t)
  );
$$;

revoke execute on function public.export_all_data() from public, anon;
grant execute on function public.export_all_data() to authenticated;
