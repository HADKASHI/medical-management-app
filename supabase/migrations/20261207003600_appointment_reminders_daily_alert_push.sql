-- Appointment Reminders and the Daily Alert Time push (alert-rules.md).
--
-- Appointment Reminders: two per Appointment, 20:00 the evening before and
-- before leaving (starts_at - buffer_before_minutes - 60 min). They are kept
-- in app.appointment_reminders, rewritten by a trigger whenever an
-- Appointment is created, moved, its before-buffer changes or it is
-- cancelled; a Reminder whose time has already passed then is skipped, and a
-- cancelled Appointment keeps none. The per-minute job pushes the ones due and
-- deletes them. The push shows only the time (privacy-security.md).
--
-- The Daily Alert Time push: settings.daily_alert_time (09:00 by default,
-- Asia/Jerusalem wall clock). Once a day, at or after that time, the job
-- gathers the owner's Alert pushes due that day into one push of counts, or
-- none. The Alerts list (public.alerts) is derived and keeps no history, so
-- what was pushed is kept here:
--   * app.low_stock_trips: one row per Stock Item while its Low Stock Alert
--     holds, written by a trigger (a clear deletes it, so a new trip re-arms),
--     with the day it was last pushed: due when never pushed or 7 days on;
--   * app.authorization_tier_pushes: the tiers each Authorization has been
--     pushed at, per expires_on: due when its current tier (the smallest lead
--     time not below the days left) has not been pushed. An Authorization
--     created late so fires only its current tier; Expired has no tier.

-- Settings: the Daily Alert Time ------------------------------------------------------

alter table public.settings
  add column daily_alert_time time not null default '09:00'
    constraint daily_alert_time_whole_minute check (extract(second from daily_alert_time) = 0);

-- The Daily Alert Time in force for an owner: their saved setting, else 09:00.
create or replace function app.daily_alert_time(owner uuid)
returns time
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select s.daily_alert_time from public.settings s where s.owner_id = owner),
    time '09:00'
  );
$$;

-- Appointment Reminders --------------------------------------------------------------

create table app.appointment_reminders (
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  kind text not null check (kind in ('evening_before', 'before_leaving')),
  due_at timestamptz not null,
  primary key (appointment_id, kind)
);

create index appointment_reminders_due_at_idx on app.appointment_reminders (due_at);

revoke all on app.appointment_reminders from public, anon, authenticated;

-- Rewrite an Appointment's pending Reminders from its current times.
create or replace function app.schedule_appointment_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz constant text := app.time_zone();
begin
  delete from app.appointment_reminders r where r.appointment_id = new.id;
  if new.cancelled_at is null then
    insert into app.appointment_reminders (appointment_id, kind, due_at)
    select new.id, k.kind, k.due_at
    from (values
      ('evening_before',
       (((new.starts_at at time zone tz)::date - 1) + time '20:00') at time zone tz),
      ('before_leaving',
       new.starts_at - make_interval(mins => new.buffer_before_minutes + 60))
    ) as k (kind, due_at)
    where k.due_at >= app.now();
  end if;
  return null;
end;
$$;

create trigger schedule_reminders
after insert or update of starts_at, buffer_before_minutes, cancelled_at
on public.appointments
for each row execute function app.schedule_appointment_reminders();

-- "Appointment tomorrow at 10:30": the start's day as seen from `at`, and its
-- time, nothing else.
create or replace function app.appointment_reminder_text(starts_at timestamptz, at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select 'Appointment ' ||
    case (starts_at at time zone app.time_zone())::date - (at at time zone app.time_zone())::date
      when 0 then 'today'
      when 1 then 'tomorrow'
      else 'on ' || to_char(starts_at at time zone app.time_zone(), 'FMDD Mon')
    end ||
    ' at ' || to_char(starts_at at time zone app.time_zone(), 'HH24:MI');
$$;

-- Push the Reminders that are due, each once.
create or replace function app.send_appointment_reminders()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ constant timestamptz := app.now();
  due record;
begin
  for due in
    delete from app.appointment_reminders r
    using public.appointments a
    where a.id = r.appointment_id and r.due_at <= now_
    returning a.id, a.owner_id, a.starts_at, a.cancelled_at
  loop
    if due.cancelled_at is null then
      perform app.enqueue_push(
        due.owner_id,
        app.appointment_reminder_text(due.starts_at, now_),
        null,
        '/appointments/' || due.id
      );
    end if;
  end loop;
end;
$$;

-- Low Stock trips -----------------------------------------------------------------------

create table app.low_stock_trips (
  stock_item_id uuid primary key references public.stock_items (id) on delete cascade,
  last_pushed_on date
);

revoke all on app.low_stock_trips from public, anon, authenticated;

-- A Stock Item that is low (and not archived) has a trip row; one that is
-- not, has none. Keeps last_pushed_on while the Alert holds.
create or replace function app.track_low_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.archived_at is null and new.quantity <= new.low_stock_threshold then
    insert into app.low_stock_trips (stock_item_id) values (new.id)
    on conflict (stock_item_id) do nothing;
  else
    delete from app.low_stock_trips t where t.stock_item_id = new.id;
  end if;
  return null;
end;
$$;

create trigger track_low_stock
after insert or update of quantity, low_stock_threshold, archived_at
on public.stock_items
for each row execute function app.track_low_stock();

-- Stock Items already low when this ships trip now.
insert into app.low_stock_trips (stock_item_id)
select s.id from public.stock_items s
where s.archived_at is null and s.quantity <= s.low_stock_threshold;

-- Authorization tiers pushed ---------------------------------------------------------

create table app.authorization_tier_pushes (
  authorization_id uuid not null references public.authorizations (id) on delete cascade,
  expires_on date not null,
  lead_days int not null,
  primary key (authorization_id, expires_on, lead_days)
);

revoke all on app.authorization_tier_pushes from public, anon, authenticated;

-- The Daily Alert Time push -----------------------------------------------------------

-- The last local day each owner's Daily Alert Time push was evaluated.
create table app.daily_alert_runs (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  last_run_on date not null
);

revoke all on app.daily_alert_runs from public, anon, authenticated;

-- "2 items low, 1 Authorization expiring": counts only, never names.
create or replace function app.daily_alert_text(low integer, expiring integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select concat_ws(', ',
    case when low > 0 then
      low || case when low = 1 then ' item low' else ' items low' end
    end,
    case when expiring > 0 then
      expiring || case when expiring = 1 then ' Authorization expiring'
                       else ' Authorizations expiring' end
    end);
$$;

-- For each owner whose Daily Alert Time has come today and who has not had
-- today's run: record the run, mark the Alert pushes due today as pushed, and
-- queue one push with their counts, or nothing when none is due. A Daily Alert
-- Time skipped by spring-forward comes at the gap's end; a repeated one at
-- fall-back comes once, at the later occurrence (Postgres's own reading).
create or replace function app.send_daily_alert_push()
returns void
language plpgsql
set search_path = ''
as $$
declare
  tz constant text := app.time_zone();
  now_ constant timestamptz := app.now();
  today constant date := (now_ at time zone tz)::date;
  owner uuid;
  low integer;
  expiring integer;
begin
  for owner in
    select u.id
    from auth.users u
    where ((today + app.daily_alert_time(u.id)) at time zone tz) <= now_
      and not exists (
        select 1 from app.daily_alert_runs r where r.owner_id = u.id and r.last_run_on >= today
      )
  loop
    insert into app.daily_alert_runs (owner_id, last_run_on) values (owner, today)
    on conflict (owner_id) do update set last_run_on = excluded.last_run_on;

    with pushed as (
      update app.low_stock_trips t
      set last_pushed_on = today
      from public.stock_items s
      where s.id = t.stock_item_id
        and s.owner_id = owner
        and s.archived_at is null
        and s.quantity <= s.low_stock_threshold
        and (t.last_pushed_on is null or t.last_pushed_on <= today - 7)
      returning 1
    )
    select count(*) into low from pushed;

    with tiers as (
      select a.id, a.expires_on,
             (select min(l) from unnest(app.authorization_lead_days(a.owner_id)) l
              where l >= a.expires_on - today) as tier
      from public.authorizations a
      where a.owner_id = owner
        and a.archived_at is null
        and not public.renewed(a)
        and a.expires_on >= today
    ),
    pushed as (
      insert into app.authorization_tier_pushes (authorization_id, expires_on, lead_days)
      select t.id, t.expires_on, t.tier from tiers t where t.tier is not null
      on conflict do nothing
      returning 1
    )
    select count(*) into expiring from pushed;

    if low + expiring > 0 then
      perform app.enqueue_push(owner, app.daily_alert_text(low, expiring), null, '/alerts');
    end if;
  end loop;
end;
$$;

-- The per-minute job ----------------------------------------------------------------

create or replace function app.tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform app.generate_doses();
  perform app.mark_missed_doses();
  perform app.write_heartbeat();
  perform app.send_appointment_reminders();
  perform app.send_daily_alert_push();
  perform app.purge_outbox();
  perform app.request_send_outbox();
end;
$$;

-- Grants ------------------------------------------------------------------------------

revoke execute on function
  app.tick(),
  app.schedule_appointment_reminders(),
  app.appointment_reminder_text(timestamptz, timestamptz),
  app.send_appointment_reminders(),
  app.track_low_stock(),
  app.daily_alert_text(integer, integer),
  app.send_daily_alert_push()
from public, anon, authenticated;

grant execute on function app.daily_alert_time(uuid) to authenticated, service_role;
