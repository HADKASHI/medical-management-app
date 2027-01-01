-- Automatically Taken (#82, ADR 0009): when a supply's Dose gets no Answer
-- within its Confirmation Window, it becomes taken as of its due time and
-- lowers stock. A medication's still becomes missed.

-- answered_at says whether the owner answered ---------------------------------------

-- A taken Dose without answered_at is an automatic one, so nothing may fill it
-- in behind the scenes any more. Of what the trigger covered, only archiving
-- is left; it now sets answered_at itself.
drop trigger doses_set_answered_at on public.doses;
drop function app.set_answered_at();

-- Every Dose already taken or skipped has answered_at, from its backfill or
-- from the trigger.
alter table public.doses add constraint doses_answered_at_check check (
  case status
    when 'skipped' then answered_at is not null
    when 'taken' then answered_at is not null or coalesce(taken_at = due_at, false)
    else answered_at is null
  end
);

-- Whether nobody answered this taken Dose: app.end_confirmation_windows() marked it.
create or replace function app.automatically_taken(d public.doses)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select d.status = 'taken' and d.answered_at is null;
$$;

revoke execute on function app.automatically_taken(public.doses) from public, anon;
-- month_doses() runs as the signed-in user
grant execute on function app.automatically_taken(public.doses) to authenticated;

-- When the Confirmation Window ends ---------------------------------------------------

-- Ends the window of every pending Dose that is past it, or only those of one
-- Stock Item.
create or replace function app.end_confirmation_windows(stock_item_id uuid default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
  items uuid[];
begin
  -- Stock Items first, then their Doses: the same order as answer_dose(). An
  -- Answer being saved right now is waited for, and then seen below.
  items := array(
    select s.id
    from public.stock_items s
    where s.id = coalesce(end_confirmation_windows.stock_item_id, s.id)
      and exists (
        select 1 from public.doses d
        where d.stock_item_id = s.id
          and d.status = 'pending'
          and app.window_ends_at(d.due_at) <= now_
      )
    order by s.id
    for update
  );

  with ended as (
    update public.doses d
    set status = case i.kind when 'supply' then 'taken' else 'missed' end::public.dose_status,
        taken_at = case i.kind when 'supply' then d.due_at end,
        status_changed_at = now_
    from public.stock_items i
    where i.id = d.stock_item_id
      and i.id = any (items)
      and d.status = 'pending'
      and app.window_ends_at(d.due_at) <= now_
    returning d as dose
  ), used as (
    select (e.dose).stock_item_id, sum(app.units_subtracted(e.dose)) as units
    from ended e
    group by (e.dose).stock_item_id
  )
  update public.stock_items s
  set quantity = s.quantity - u.units
  from used u
  where s.id = u.stock_item_id
    and u.units > 0;
end;
$$;

revoke execute on function app.end_confirmation_windows(uuid) from public, anon, authenticated;

create or replace function app.tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform app.generate_doses();
  perform app.end_confirmation_windows();
  perform app.write_heartbeat();
  perform app.enqueue_dose_reminders();
  perform app.send_appointment_reminders();
  perform app.send_daily_alert_push();
  perform app.purge_outbox();
  perform app.request_send_outbox();
end;
$$;

revoke execute on function app.tick() from public, anon, authenticated;

drop function app.mark_missed_doses();

-- Archiving --------------------------------------------------------------------------------

-- As before, but Doses whose Confirmation Window has ended are settled first, in
-- case the per-minute job is late. The Skip each other pending Dose gets is an
-- Answer.
create or replace function public.archive_stock_item(stock_item_id uuid)
returns public.stock_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  now_ timestamptz := app.now();
  item public.stock_items;
begin
  update public.stock_items s
  set archived_at = coalesce(s.archived_at, now_)
  where s.id = archive_stock_item.stock_item_id
    and s.owner_id = owner
  returning * into item;

  if not found then
    raise exception 'Stock Item not found' using errcode = 'P0002';
  end if;

  perform app.end_confirmation_windows(item.id);

  update public.doses d
  set status = 'skipped',
      answered_at = now_,
      status_changed_at = now_
  where d.stock_item_id = item.id
    and d.owner_id = owner
    and d.status = 'pending';

  select * into item from public.stock_items s where s.id = item.id; -- its stock may have changed
  return item;
end;
$$;

revoke execute on function public.archive_stock_item(uuid) from public, anon;
grant execute on function public.archive_stock_item(uuid) to authenticated;

-- Late Answers ---------------------------------------------------------------------------

-- As before, and for a supply's Dose:
--   * an Answer tapped within the window replaces an automatic Taken. That is
--     no conflict: it is the only Answer.
--   * tapped after the window, a Skip is refused with the reason already_taken
--     and a Taken changes nothing.
create or replace function public.answer_dose(
  answer_id uuid,
  status public.dose_status,
  tapped_at timestamptz,
  dose_schedule_id uuid,
  due_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  now_ timestamptz := app.now();
  tapped timestamptz := least(answer_dose.tapped_at, now_);
  due_day date := (answer_dose.due_at at time zone app.time_zone())::date;
  before public.doses;
  dose public.doses;
  automatic boolean;
  too_late boolean;
  conflict boolean;
  outcome text := 'saved';
  result jsonb;
begin
  if answer_dose.status is null or answer_dose.status not in ('taken', 'skipped') then
    raise exception 'An Answer is taken or skipped' using errcode = '22023';
  elsif answer_dose.answer_id is null or answer_dose.tapped_at is null then
    raise exception 'An Answer needs an id and a tap time' using errcode = '22023';
  end if;

  -- Stock Item first, then the Dose: the same order as
  -- app.end_confirmation_windows(). Answers about one item, repeats included,
  -- are handled one after the other.
  perform 1
  from public.stock_items s
  where s.id = (
    select v.stock_item_id from public.dose_schedules v
    where v.id = answer_dose.dose_schedule_id and v.owner_id = owner
  )
  for update;

  select a.result into result
  from app.dose_answers a
  where a.id = answer_dose.answer_id and a.owner_id = owner;
  if found then
    return result;
  end if;

  if answer_dose.due_at > now_ then
    return jsonb_build_object('outcome', 'not_due');
  end if;

  -- The per-minute job may not have made it yet.
  insert into public.doses (owner_id, stock_item_id, dose_schedule_id, due_at, amount, status, status_changed_at)
  select s.owner_id, s.stock_item_id, s.dose_schedule_id, s.due_at, s.amount, 'pending', now_
  from app.scheduled_doses(due_day - 1, due_day) s
  where s.owner_id = owner
    and s.dose_schedule_id = answer_dose.dose_schedule_id
    and s.due_at = answer_dose.due_at
  on conflict on constraint doses_dose_schedule_id_due_at_key do nothing;

  select * into before
  from public.doses d
  where d.dose_schedule_id = answer_dose.dose_schedule_id
    and d.due_at = answer_dose.due_at
    and d.owner_id = owner
  for update;

  if not found then
    result := jsonb_build_object('outcome', 'refused', 'reason', 'no_dose');
  else
    -- The per-minute job may be late: the result never depends on that.
    if before.status = 'pending' and app.window_ends_at(before.due_at) <= now_ then
      perform app.end_confirmation_windows(before.stock_item_id);
      select * into before from public.doses d where d.id = before.id;
    end if;

    automatic := app.automatically_taken(before);
    too_late := tapped >= app.window_ends_at(before.due_at);
    conflict := before.answered_at is not null and before.status <> answer_dose.status;
    if before.answered_at <= tapped then
      outcome := case when conflict then 'kept_other' else 'saved' end;
      dose := before;
    elsif answer_dose.status = 'skipped' and too_late then
      outcome := 'refused';
    elsif automatic and too_late then
      null; -- it stays Automatically Taken
    else
      outcome := case when conflict then 'replaced_other' else 'saved' end;
      update public.doses d
      set status = answer_dose.status,
          taken_at = case when answer_dose.status = 'taken' then tapped end,
          answered_at = tapped,
          status_changed_at = now_
      where d.id = before.id
      returning * into dose;

      update public.stock_items s
      set quantity = s.quantity + app.units_subtracted(before) - app.units_subtracted(dose)
      where s.id = dose.stock_item_id;
    end if;

    result := jsonb_strip_nulls(jsonb_build_object(
      'outcome', outcome,
      'reason', case
        when outcome <> 'refused' then null
        when automatic then 'already_taken'
        else 'window_ended'
      end,
      'other_status', case when conflict and outcome <> 'refused' then before.status end,
      'other_answered_at', case when conflict and outcome <> 'refused' then before.answered_at end,
      'stock_counted_at', case
        when answer_dose.status = 'taken' and dose.status = 'taken'
          then app.counted_after(dose.stock_item_id, dose.taken_at)
      end
    ));
  end if;

  insert into app.dose_answers (id, owner_id, result) values (answer_dose.answer_id, owner, result);
  return result;
end;
$$;

revoke execute on function public.answer_dose(uuid, public.dose_status, timestamptz, uuid, timestamptz)
  from public, anon;
grant execute on function public.answer_dose(uuid, public.dose_status, timestamptz, uuid, timestamptz)
  to authenticated;

-- The month report -----------------------------------------------------------------------

-- As before, with a new column, automatically_taken, which needs a new function.
drop function public.month_doses(date);

create function public.month_doses(month date)
returns table (
  id uuid,
  stock_item_id uuid,
  dose_schedule_id uuid,
  due_at timestamptz,
  taken_at timestamptz,
  status public.dose_status,
  automatically_taken boolean,
  amount numeric,
  local_date date,
  local_time time
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.stock_item_id, d.dose_schedule_id, d.due_at, d.taken_at, d.status,
         app.automatically_taken(d), d.amount,
         local.at::date, local.at::time
  from public.doses d
  cross join lateral (
    select coalesce(d.due_at, d.taken_at) at time zone app.time_zone() as at
  ) local
  where local.at >= date_trunc('month', month_doses.month)
    and local.at < date_trunc('month', month_doses.month) + interval '1 month'
  order by local.at, d.id;
$$;

revoke execute on function public.month_doses(date) from public, anon;
grant execute on function public.month_doses(date) to authenticated;
