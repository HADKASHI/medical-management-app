-- Offline Dose logging (ADR 0006): the device queues each Answer (Taken, Skip
-- or an As Needed log) with the moment the owner tapped, and answer_dose()
-- applies it here by that moment, whenever it arrives. due_doses() gives the
-- device the pending Doses and those due in the next 7 days, so it can list
-- them while it is offline.

-- When the Answer in force was given: the tap time, which decides between
-- devices. Null while a Dose is pending or missed.
alter table public.doses add column answered_at timestamptz;

update public.doses
set answered_at = coalesce(taken_at, status_changed_at)
where status in ('taken', 'skipped');

-- answer_dose() sets answered_at itself. Anything else that answers a Dose
-- (archiving its Stock Item, or an app version from before the queue) does so
-- at the server's time.
create or replace function app.set_answered_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('pending', 'missed') then
    new.answered_at := null;
  elsif new.answered_at is null or (
    tg_op = 'UPDATE'
    and new.status <> old.status
    and new.answered_at is not distinct from old.answered_at
  ) then
    new.answered_at := app.now();
  end if;
  return new;
end;
$$;

revoke execute on function app.set_answered_at() from public, anon, authenticated;

create trigger doses_set_answered_at
  before insert or update on public.doses
  for each row execute function app.set_answered_at();

-- Every Dose the schedules in force call for on the local dates from first_day
-- to last_day, whether or not its row exists yet. The one place that walks a
-- Dose Schedule: Dose generation and the device's list both read it.
create or replace function app.scheduled_doses(first_day date, last_day date)
returns table (
  owner_id uuid, stock_item_id uuid, dose_schedule_id uuid, due_at timestamptz, amount numeric
)
language sql
stable
set search_path = ''
as $$
  -- two Dose Times can fall on one instant on a daylight-saving day: the first
  -- one's amount counts
  select distinct on (s.id, due.at) s.owner_id, s.stock_item_id, s.id, due.at, t.amount
  from public.dose_schedules s
  join public.stock_items i on i.id = s.stock_item_id
    and i.archived_at is null
    and i.kind = 'medication'
  join public.dose_times t on t.dose_schedule_id = s.id
  cross join lateral (
    select scheduled_doses.first_day + n as d
    from generate_series(0, scheduled_doses.last_day - scheduled_doses.first_day) n
  ) day
  -- Postgres's own reading of a local time handles daylight-saving days.
  cross join lateral (select (day.d + t.time_of_day) at time zone app.time_zone() as at) due
  where day.d >= s.effective_from
    and (s.effective_to is null or day.d < s.effective_to)
    and case s.pattern
      when 'daily' then true
      when 'weekdays' then extract(dow from day.d)::smallint = any (s.weekdays)
      when 'every_n_days' then (day.d - s.effective_from) % s.interval_days = 0
      else false
    end
    and due.at >= s.created_at
  order by s.id, due.at, t.time_of_day
$$;

revoke execute on function app.scheduled_doses(date, date) from public, anon, authenticated;

create or replace function app.generate_doses()
returns void
language plpgsql
set search_path = ''
as $$
declare
  now_ timestamptz := app.now();
  today date := (now_ at time zone app.time_zone())::date;
begin
  insert into public.doses (owner_id, stock_item_id, dose_schedule_id, due_at, amount, status, status_changed_at)
  select s.owner_id, s.stock_item_id, s.dose_schedule_id, s.due_at, s.amount, 'pending', now_
  from app.scheduled_doses(today - 1, today) s
  where s.due_at <= now_
  on conflict (dose_schedule_id, due_at) do nothing;
end;
$$;

revoke execute on function app.generate_doses() from public, anon, authenticated;

-- The result of every Answer already handled, so sending one again (the
-- device never heard back) changes nothing and returns the same result.
-- Infrastructure, like the heartbeat: not in public, so not reachable by the
-- client and not in the Data Export.
create table app.dose_answers (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  result jsonb not null,
  received_at timestamptz not null default app.now()
);

create index dose_answers_owner_id_idx on app.dose_answers (owner_id);

revoke all on app.dose_answers from public, anon, authenticated;

-- The first Stock Count of an item after taken_at, if any: it already includes
-- a Dose taken then, so that Dose doesn't lower the quantity.
create or replace function app.counted_after(stock_item_id uuid, taken_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select min(c.counted_at)
  from public.stock_counts c
  where c.stock_item_id = counted_after.stock_item_id
    and c.counted_at > counted_after.taken_at;
$$;

revoke execute on function app.counted_after(uuid, timestamptz) from public, anon, authenticated;

-- The Units a Dose takes off its Stock Item's quantity.
create or replace function app.units_subtracted(dose public.doses)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case
    when (dose).status = 'taken' and app.counted_after((dose).stock_item_id, (dose).taken_at) is null
      then (dose).amount
    else 0
  end;
$$;

revoke execute on function app.units_subtracted(public.doses) from public, anon, authenticated;

-- Taken or Skip for a scheduled Dose, tapped at tapped_at. Returns
-- {"outcome": ...}:
--   saved           applied, or the Dose already had the same status
--   replaced_other  applied over a different Answer tapped later
--   kept_other      not applied: a different Answer was tapped first
--   refused         not applied; "reason" is no_dose or window_ended
--   not_due         not applied, not remembered: the device's clock is ahead,
--                   so it sends this Answer again later
-- with other_status and other_answered_at for the Answer it met, and
-- stock_counted_at when a later Stock Count kept stock unchanged.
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
  window_ends_at timestamptz;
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
    -- the Confirmation Window, as in app.mark_missed_doses()
    select least(before.due_at + interval '24 hours', min(next_.due_at)) into window_ends_at
    from public.doses next_
    where next_.stock_item_id = before.stock_item_id and next_.due_at > before.due_at;

    conflict := before.status in ('taken', 'skipped') and before.status <> answer_dose.status;
    if before.status in ('taken', 'skipped') and before.answered_at <= tapped then
      outcome := case when conflict then 'kept_other' else 'saved' end;
      dose := before;
    elsif answer_dose.status = 'skipped' and tapped >= window_ends_at then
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

-- An As Needed Dose, taken at tapped_at. It takes the Answer's id. Returns
-- like answer_dose(): saved, or refused with the reason no_dose (no such
-- medication), archived or not_as_needed, all as of tapped_at.
create or replace function public.answer_as_needed_dose(
  answer_id uuid,
  stock_item_id uuid,
  amount numeric,
  tapped_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  now_ timestamptz := app.now();
  tapped timestamptz := least(answer_as_needed_dose.tapped_at, now_);
  tapped_on date := (tapped at time zone app.time_zone())::date;
  item public.stock_items;
  dose public.doses;
  refusal text;
  result jsonb;
begin
  if answer_as_needed_dose.answer_id is null or answer_as_needed_dose.tapped_at is null then
    raise exception 'An Answer needs an id and a tap time' using errcode = '22023';
  elsif answer_as_needed_dose.amount is null or answer_as_needed_dose.amount <= 0 then
    raise exception 'A Dose must be a positive number of Units' using errcode = '22023';
  end if;

  select * into item
  from public.stock_items s
  where s.id = answer_as_needed_dose.stock_item_id
    and s.owner_id = owner
    and s.kind = 'medication'
  for update;

  select a.result into result
  from app.dose_answers a
  where a.id = answer_as_needed_dose.answer_id and a.owner_id = owner;
  if found then
    return result;
  end if;

  if item.id is null then
    refusal := 'no_dose';
  elsif item.archived_at <= tapped then
    refusal := 'archived';
  elsif not exists (
    select 1 from public.dose_schedules v
    where v.stock_item_id = item.id
      and v.owner_id = owner
      and v.pattern = 'as_needed'
      and v.effective_from <= tapped_on
      and (v.effective_to is null or tapped_on < v.effective_to)
  ) then
    refusal := 'not_as_needed';
  end if;

  if refusal is not null then
    result := jsonb_build_object('outcome', 'refused', 'reason', refusal);
  else
    insert into public.doses (id, owner_id, stock_item_id, amount, status, taken_at, answered_at, status_changed_at)
    values (answer_as_needed_dose.answer_id, owner, item.id, answer_as_needed_dose.amount, 'taken', tapped, tapped, now_)
    returning * into dose;

    update public.stock_items s
    set quantity = s.quantity - app.units_subtracted(dose)
    where s.id = item.id;

    result := jsonb_strip_nulls(jsonb_build_object(
      'outcome', 'saved',
      'stock_counted_at', app.counted_after(item.id, tapped)
    ));
  end if;

  insert into app.dose_answers (id, owner_id, result) values (answer_as_needed_dose.answer_id, owner, result);
  return result;
end;
$$;

revoke execute on function public.answer_as_needed_dose(uuid, uuid, numeric, timestamptz) from public, anon;
grant execute on function public.answer_as_needed_dose(uuid, uuid, numeric, timestamptz) to authenticated;

-- The owner's pending Doses (dose_id set) and those due in the next 7 days
-- (no row yet, so dose_id null), each with the end of its Confirmation Window.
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
    -- two days past the last one listed, to know when its window ends
    select null, s.dose_schedule_id, s.due_at, s.amount, s.stock_item_id
    from app.scheduled_doses(today, today + 9) s
    where s.owner_id = owner and s.due_at > now_
  ), windowed as (
    -- as in app.mark_missed_doses()
    select l.*, least(
      l.due_at + interval '24 hours',
      min(l.due_at) over (
        partition by l.stock_item_id order by l.due_at
        range between interval '1 microsecond' following and unbounded following
      )
    ) as ends_at
    from listed l
  )
  select w.id, w.dose_schedule_id, w.due_at, w.ends_at, w.amount, i.id, i.name, i.strength, i.unit
  from windowed w
  join public.stock_items i on i.id = w.stock_item_id
  where w.due_at <= now_ + interval '7 days'
  order by w.due_at, i.name, w.dose_schedule_id;
end;
$$;

revoke execute on function public.due_doses() from public, anon;
grant execute on function public.due_doses() to authenticated;
