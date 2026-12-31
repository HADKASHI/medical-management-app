-- The Confirmation Window is 48 hours for every Dose, and no longer ends when
-- the next Dose of the same Stock Item is due: several Doses of one item can
-- be pending at once. Doses already missed stay missed.

-- How long the Confirmation Window is: the one place that says so. An absolute
-- 48 hours, so a daylight-saving day doesn't stretch it.
create or replace function app.confirmation_window()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '48 hours';
$$;

revoke execute on function app.confirmation_window() from public, anon, authenticated;

-- The end of a Dose's Confirmation Window.
create or replace function app.window_ends_at(due_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select window_ends_at.due_at + app.confirmation_window();
$$;

revoke execute on function app.window_ends_at(timestamptz) from public, anon, authenticated;

create or replace function app.mark_missed_doses()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
begin
  update public.doses d
  set status = 'missed',
      status_changed_at = now_
  where d.status = 'pending'
    and d.due_at is not null
    and app.window_ends_at(d.due_at) <= now_;
end;
$$;

revoke execute on function app.mark_missed_doses() from public, anon, authenticated;

-- Looks back over the whole Confirmation Window, so that after an outage of the
-- per-minute job every Dose that can still be answered gets its row. It
-- starts at the local date the window reaches back to; a Dose of that date
-- whose window has already ended is made too, and marked missed right after.
create or replace function app.generate_doses()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
  first_day date := ((now_ - app.confirmation_window()) at time zone app.time_zone())::date;
  today date := (now_ at time zone app.time_zone())::date;
begin
  insert into public.doses (owner_id, stock_item_id, dose_schedule_id, due_at, amount, status, status_changed_at)
  select s.owner_id, s.stock_item_id, s.dose_schedule_id, s.due_at, s.amount, 'pending', now_
  from app.scheduled_doses(first_day, today) s
  where s.due_at <= now_
  on conflict (dose_schedule_id, due_at) do nothing;
end;
$$;

revoke execute on function app.generate_doses() from public, anon, authenticated;

-- As before, with the new window for a Skip.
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
  conflict boolean;
  outcome text := 'saved';
  result jsonb;
begin
  if answer_dose.status is null or answer_dose.status not in ('taken', 'skipped') then
    raise exception 'An Answer is taken or skipped' using errcode = '22023';
  elsif answer_dose.answer_id is null or answer_dose.tapped_at is null then
    raise exception 'An Answer needs an id and a tap time' using errcode = '22023';
  end if;

  -- Stock Item first, then the Dose: the same order as take_doses(). Answers
  -- about one item, repeats included, are handled one after the other.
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
    conflict := before.status in ('taken', 'skipped') and before.status <> answer_dose.status;
    if before.status in ('taken', 'skipped') and before.answered_at <= tapped then
      outcome := case when conflict then 'kept_other' else 'saved' end;
      dose := before;
    elsif answer_dose.status = 'skipped' and tapped >= app.window_ends_at(before.due_at) then
      outcome := 'refused';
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
      'reason', case when outcome = 'refused' then 'window_ended' end,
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

-- As before, with the new window. It no longer looks past the 7 days for the
-- next Dose.
create or replace function public.due_doses()
returns table (
  dose_id uuid,
  dose_schedule_id uuid,
  due_at timestamptz,
  window_ends_at timestamptz,
  amount numeric,
  stock_item_id uuid,
  name text,
  strength text,
  unit text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  now_ timestamptz := app.now();
  today date := (now_ at time zone app.time_zone())::date;
begin
  return query
  with listed as (
    select d.id, d.dose_schedule_id, d.due_at, d.amount, d.stock_item_id
    from public.doses d
    where d.owner_id = owner and d.status = 'pending' and d.due_at is not null
    union all
    -- a daylight-saving day can put the end of the 7 days on the 8th date
    select null, s.dose_schedule_id, s.due_at, s.amount, s.stock_item_id
    from app.scheduled_doses(today, today + 8) s
    where s.owner_id = owner and s.due_at > now_ and s.due_at <= now_ + interval '7 days'
  )
  select l.id, l.dose_schedule_id, l.due_at, app.window_ends_at(l.due_at), l.amount,
         i.id, i.name, i.strength, i.unit
  from listed l
  join public.stock_items i on i.id = l.stock_item_id
  order by l.due_at, i.name, l.dose_schedule_id;
end;
$$;

revoke execute on function public.due_doses() from public, anon;
grant execute on function public.due_doses() to authenticated;
