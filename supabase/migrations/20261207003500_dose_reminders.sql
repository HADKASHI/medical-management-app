-- Dose Reminders (alert-rules.md#dose-reminder) and the Home Screen badge.
--
-- Each minute app.tick() sends one push per minute of due Doses ("Medication
-- A, Medication B due": Stock Item names only, privacy-security.md). A Dose
-- still pending 30 minutes after its first push gets one re-send. Snooze
-- replaces the pending re-send with a push 30 minutes from the snooze, and is
-- repeatable. Nothing is sent once the Confirmation Window has ended: tick
-- marks those Doses missed first, and only pending Doses are reminded.
--
-- A push is a Dose Reminder row; tapping it opens Due Doses listing that
-- push's still-pending Doses (/due-doses?reminder=<id>).

-- When a Dose was last pushed (null: not yet), and when its next push is due:
-- the re-send after the first push, or a snooze. Null: none.
alter table public.doses
  add column reminded_at timestamptz,
  add column next_reminder_at timestamptz,
  add constraint doses_owner_id_id_key unique (owner_id, id);

-- Doses that existed before Reminders don't all get a push at once.
update public.doses set reminded_at = app.now() where due_at is not null;

create index doses_reminder_due_idx on public.doses (next_reminder_at)
  where status = 'pending';

-- One Dose Reminder push, and the Doses it was about.
create table public.dose_reminders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sent_at timestamptz not null default app.now(),
  constraint dose_reminders_owner_id_id_key unique (owner_id, id)
);

select app.protect_owned_table('public.dose_reminders');

create table public.dose_reminder_doses (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dose_reminder_id uuid not null,
  dose_id uuid not null,
  primary key (dose_reminder_id, dose_id),
  constraint dose_reminder_doses_reminder_fkey foreign key (owner_id, dose_reminder_id)
    references public.dose_reminders (owner_id, id) on delete cascade,
  constraint dose_reminder_doses_dose_fkey foreign key (owner_id, dose_id)
    references public.doses (owner_id, id)
);

create index dose_reminder_doses_dose_id_idx on public.dose_reminder_doses (dose_id);

select app.protect_owned_table('public.dose_reminder_doses');
revoke insert, update, delete on public.dose_reminders, public.dose_reminder_doses
  from authenticated;

-- Enqueue every Dose push due now, one per owner and minute. A push due in an
-- earlier minute (a missed tick) still goes, as its own push.
create or replace function app.enqueue_dose_reminders()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
  push record;
  reminder_id uuid;
begin
  for push in
    with due as (
      select d.id, d.owner_id, d.stock_item_id,
             date_trunc('minute', case when d.reminded_at is null then d.due_at
                                       else d.next_reminder_at end) as at
      from public.doses d
      where d.status = 'pending'
        and d.due_at is not null -- As Needed Doses get no Reminder
        and (
          (d.reminded_at is null and d.due_at <= now_)
          or d.next_reminder_at <= now_
        )
    )
    select due.owner_id, due.at, array_agg(due.id) as dose_ids,
           string_agg(distinct i.name, ', ' order by i.name) as names
    from due
    join public.stock_items i on i.id = due.stock_item_id
    group by due.owner_id, due.at
    order by due.at
  loop
    insert into public.dose_reminders (owner_id, sent_at)
    values (push.owner_id, now_)
    returning id into reminder_id;

    insert into public.dose_reminder_doses (owner_id, dose_reminder_id, dose_id)
    select push.owner_id, reminder_id, unnest(push.dose_ids);

    perform app.enqueue_push(
      push.owner_id,
      push.names || ' due',
      null,
      '/due-doses?reminder=' || reminder_id
    );

    -- A first push schedules the one re-send; a re-send or snooze push
    -- schedules nothing more.
    update public.doses d
    set next_reminder_at = case
          when d.reminded_at is null then push.at + interval '30 minutes'
        end,
        reminded_at = now_
    where d.id = any (push.dose_ids);
  end loop;
end;
$$;

-- Snooze: the Dose's next push goes 30 minutes from now, replacing a pending
-- re-send or an earlier snooze. Only a pending Dose can be snoozed.
create or replace function public.snooze_dose(dose_id uuid)
returns public.doses
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  now_ timestamptz := app.now();
  dose public.doses;
begin
  update public.doses d
  set next_reminder_at = date_trunc('minute', now_) + interval '30 minutes',
      reminded_at = coalesce(d.reminded_at, now_)
  where d.id = snooze_dose.dose_id
    and d.owner_id = owner
    and d.status = 'pending'
    and d.due_at is not null
  returning * into dose;

  if found then
    return dose;
  elsif exists (select 1 from public.doses d where d.id = snooze_dose.dose_id and d.owner_id = owner) then
    raise exception 'Only a pending scheduled Dose can be snoozed' using errcode = '22023';
  else
    raise exception 'Dose not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Badge ------------------------------------------------------------------------------

-- The Home Screen badge: the owner's pending Doses plus Alerts in the list.
create or replace function app.badge_count(owner uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select (
    (select count(*) from public.doses d
     where d.owner_id = badge_count.owner and d.status = 'pending')
    +
    (select count(*) from public.alerts a
     left join public.stock_items s on a.authorization_id is null and s.id = a.stock_item_id
     left join public.authorizations z on z.id = a.authorization_id
     where coalesce(z.owner_id, s.owner_id) = badge_count.owner)
  )::integer;
$$;

-- The badge when the app opens.
create or replace function public.badge_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return app.badge_count(app.signed_in_owner());
end;
$$;

-- The sender claims push rows with the badge as it is at sending time.
create or replace function public.claim_outbox(max_rows integer default 20)
returns table (
  id uuid,
  kind public.outbox_kind,
  payload jsonb,
  attempts integer,
  subscriptions jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select o.id
    from public.outbox o
    where app.outbox_due(o)
    order by o.next_attempt_at
    limit claim_outbox.max_rows
    for update skip locked
  ),
  claimed as (
    update public.outbox o
    set status = 'sending', attempts = o.attempts + 1, claimed_at = app.now()
    from due
    where o.id = due.id
    returning o.*
  )
  select c.id, c.kind,
         case when c.kind = 'push'
           then c.payload || jsonb_build_object('badge', app.badge_count(c.owner_id))
           else c.payload
         end,
         c.attempts,
         case when c.kind = 'push' then coalesce(
           (select jsonb_agg(jsonb_build_object(
                     'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh,
                     'auth', s.auth, 'app_origin', s.app_origin) order by s.created_at)
            from public.push_subscriptions s
            where s.owner_id = c.owner_id),
           '[]'::jsonb)
         end
  from claimed c;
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
  perform app.enqueue_dose_reminders();
  perform app.purge_outbox();
  perform app.request_send_outbox();
end;
$$;

-- Grants ----------------------------------------------------------------------------

revoke execute on function
  app.tick(),
  app.enqueue_dose_reminders(),
  app.badge_count(uuid),
  public.snooze_dose(uuid),
  public.badge_count(),
  public.claim_outbox(integer)
from public, anon, authenticated;

grant execute on function
  public.snooze_dose(uuid),
  public.badge_count()
to authenticated;

grant execute on function public.claim_outbox(integer) to service_role;
