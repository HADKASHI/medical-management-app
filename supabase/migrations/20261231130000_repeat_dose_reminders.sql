-- An unanswered Dose is reminded again every 10 minutes until 3 hours after it
-- was due (alert-rules.md#dose-reminder), instead of once after 30 minutes. All
-- the owner's waiting Doses share each push. Snooze still pauses one Dose for
-- 30 minutes, after which it joins the repeats again.

-- A Dose is snoozed until this time; null: not snoozed. Repeats need no column
-- of their own: they follow from reminded_at, when a push last named the Dose.
alter table public.doses rename column next_reminder_at to snoozed_until;

-- The column also held the old re-send, 30 minutes after the first push. That
-- is no snooze: such a Dose joins the repeats, or gets nothing more when it is
-- over 3 hours old.
update public.doses
set snoozed_until = null
where snoozed_until <= date_trunc('minute', reminded_at) + interval '30 minutes';

drop index public.doses_reminder_due_idx;

-- Whether a push may name the Dose now: due, still pending and not snoozed.
create or replace function app.dose_remindable(d public.doses)
returns boolean
language sql
stable
set search_path = ''
as $$
  select d.status = 'pending'
     and d.due_at <= app.now() -- As Needed Doses have no due time: no Reminder
     and (d.snoozed_until is null or d.snoozed_until <= app.now());
$$;

-- A push: lock-screen title and body (keep them minimal, privacy-security.md)
-- and the app path the tap opens. With a tag it replaces the previous push
-- with that tag on the phone and alerts again. It is not sent or shown after expires_at.
-- dose_reminder_id marks a Dose Reminder (app.settle_dose_reminders()), which
-- is sent once one device accepted it.
drop function app.enqueue_push(uuid, text, text, text);
create function app.enqueue_push(
  owner uuid,
  title text,
  body text,
  url text,
  tag text default null,
  expires_at timestamptz default null,
  dose_reminder_id uuid default null
)
returns uuid
language sql
set search_path = ''
as $$
  select app.enqueue(
    enqueue_push.owner,
    'push',
    jsonb_strip_nulls(jsonb_build_object(
      'title', title, 'body', body, 'url', url,
      'tag', tag, 'expires_at', expires_at, 'dose_reminder_id', dose_reminder_id
    ))
  );
$$;

-- What a Dose Reminder says: its Doses that may still be reminded. Null: none.
create or replace function app.dose_reminder_title(dose_reminder_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select string_agg(distinct i.name, ', ' order by i.name) || ' due'
  from public.dose_reminder_doses rd
  join public.doses d on d.id = rd.dose_id
  join public.stock_items i on i.id = d.stock_item_id
  where rd.dose_reminder_id = dose_reminder_title.dose_reminder_id
    and app.dose_remindable(d);
$$;

-- One push per owner when any of their waiting Doses needs one, naming all of
-- them, which restarts the 10 minutes. After an outage of the per-minute job
-- that is still one push, whatever was missed, and it also names a Dose never
-- reminded before, however old.
--
-- On the phone each Dose Reminder replaces the one before it: they share a tag,
-- and an undelivered one expires a minute before the next repeat.
create or replace function app.enqueue_dose_reminders()
returns void
language plpgsql
set search_path = ''
as $$
declare
  repeat_every constant interval := interval '10 minutes';
  repeat_for constant interval := interval '3 hours'; -- after due_at
  now_ timestamptz := app.now();
  push record;
  reminder_id uuid;
begin
  for push in
    with waiting as (
      select d.id, d.owner_id, d.due_at, d.reminded_at,
             -- a push whatever its age: its first Reminder, or its snooze ended
             d.reminded_at is null or d.snoozed_until is not null as owed
      from public.doses d
      where app.dose_remindable(d)
    )
    select w.owner_id, array_agg(w.id) as dose_ids
    from waiting w
    where w.owed or date_trunc('minute', now_) <= w.due_at + repeat_for
    group by w.owner_id
    having bool_or(w.owed or date_trunc('minute', w.reminded_at) + repeat_every <= now_)
  loop
    insert into public.dose_reminders (owner_id, sent_at)
    values (push.owner_id, now_)
    returning id into reminder_id;

    insert into public.dose_reminder_doses (owner_id, dose_reminder_id, dose_id)
    select push.owner_id, reminder_id, unnest(push.dose_ids);

    perform app.enqueue_push(
      push.owner_id,
      app.dose_reminder_title(reminder_id),
      null,
      '/due-doses?reminder=' || reminder_id,
      tag => 'dose-reminder',
      expires_at => date_trunc('minute', now_) + repeat_every - interval '1 minute',
      dose_reminder_id => reminder_id
    );

    update public.doses d
    set reminded_at = now_,
        -- unless it was snoozed just now
        snoozed_until = case when d.snoozed_until > now_ then d.snoozed_until end
    where d.id = any (push.dose_ids);
  end loop;
end;
$$;

-- Dose Reminders in the outbox that must not be sent any more: the owner has a
-- newer one, it has expired, or none of its Doses may be reminded. One that was
-- tried in vain until it was replaced or expired is a Delivery problem; any
-- other is just dropped. One that may still be sent names only the Doses that
-- may still be reminded. An owner keeps one failed Dose Reminder at most, and none once a
-- later one is delivered. A row the sender is busy with is left until it is
-- reported, or can be claimed again.
create or replace function app.settle_dose_reminders()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
  unsent record;
begin
  for unsent in
    select o.id, o.attempts > 0 as tried, o.payload ->> 'title' as title,
           (o.payload ->> 'expires_at')::timestamptz <= now_
             or exists (
               select 1 from public.outbox newer
               where newer.owner_id = o.owner_id
                 and newer.payload ? 'dose_reminder_id'
                 and newer.created_at > o.created_at
             ) as too_late,
           app.dose_reminder_title((o.payload ->> 'dose_reminder_id')::uuid) as title_now
    from public.outbox o
    where o.payload ? 'dose_reminder_id'
      and (o.status = 'pending' or app.outbox_due(o))
    for update of o skip locked
  loop
    if unsent.title_now is not null and not unsent.too_late then
      update public.outbox o
      set payload = o.payload || jsonb_build_object('title', unsent.title_now)
      where o.id = unsent.id
        and unsent.title <> unsent.title_now;
    elsif unsent.title_now is not null and unsent.tried then
      update public.outbox o
      set status = 'failed', failed_at = now_, claimed_at = null,
          last_error = coalesce(o.last_error, 'the sender did not report')
      where o.id = unsent.id;
    else
      delete from public.outbox o where o.id = unsent.id;
    end if;
  end loop;

  delete from public.outbox o
  where o.status = 'failed'
    and o.payload ? 'dose_reminder_id'
    and exists (
      select 1 from public.outbox later
      where later.owner_id = o.owner_id
        and later.payload ? 'dose_reminder_id'
        and later.created_at > o.created_at
        and later.status in ('sent', 'failed')
    );
end;
$$;

-- Snooze: no push names the Dose for 30 minutes from now. Repeatable; only a
-- pending Dose can be snoozed.
create or replace function public.snooze_dose(dose_id uuid)
returns public.doses
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  dose public.doses;
begin
  update public.doses d
  set snoozed_until = date_trunc('minute', app.now()) + interval '30 minutes'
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

revoke execute on function public.snooze_dose(uuid) from public, anon;
grant execute on function public.snooze_dose(uuid) to authenticated;

-- As before, but Dose Reminders that must not be sent are settled first.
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
  perform app.settle_dose_reminders();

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

-- As before, and the result may settle this or an earlier Dose Reminder.
create or replace function public.record_outbox_result(
  outbox_id uuid,
  error text default null,
  gone_subscription_ids uuid[] default '{}',
  delivered_subscription_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_attempts constant integer := 5;
  now_ timestamptz := app.now();
begin
  delete from public.push_subscriptions s
  where s.id = any (record_outbox_result.gone_subscription_ids);

  update public.push_subscriptions s
  set last_success_at = now_
  where s.id = any (record_outbox_result.delivered_subscription_ids);

  update public.outbox o
  set status = case
        when record_outbox_result.error is null then 'sent'
        when o.attempts >= max_attempts then 'failed'
        else 'pending'
      end::public.outbox_status,
      last_error = record_outbox_result.error,
      sent_at = case when record_outbox_result.error is null then now_ end,
      failed_at = case
        when record_outbox_result.error is not null and o.attempts >= max_attempts then now_
      end,
      next_attempt_at = case
        when record_outbox_result.error is not null
          then now_ + interval '1 minute' * power(2, greatest(o.attempts - 1, 0))
        else o.next_attempt_at
      end,
      claimed_at = null
  where o.id = record_outbox_result.outbox_id
    and o.status = 'sending';

  perform app.settle_dose_reminders();
end;
$$;

-- Grants ----------------------------------------------------------------------------

revoke execute on function
  app.dose_remindable(public.doses),
  app.dose_reminder_title(uuid),
  app.enqueue_push(uuid, text, text, text, text, timestamptz, uuid),
  app.enqueue_dose_reminders(),
  app.settle_dose_reminders(),
  public.claim_outbox(integer),
  public.record_outbox_result(uuid, text, uuid[], uuid[])
from public, anon, authenticated;

grant execute on function
  public.claim_outbox(integer),
  public.record_outbox_result(uuid, text, uuid[], uuid[])
to service_role;
