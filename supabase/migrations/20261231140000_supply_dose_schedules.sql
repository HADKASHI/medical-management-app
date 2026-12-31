-- Supplies are scheduled exactly like medications (#81): a Dose Schedule from
-- creation on, Doses with Reminders, and As Needed use that can be logged.

-- Existing supplies -----------------------------------------------------------------

-- Before anything below can schedule them: no Dose of a supply is waiting.
update public.doses d
set status = 'skipped',
    status_changed_at = app.now()
from public.stock_items i
where i.id = d.stock_item_id
  and i.kind = 'supply'
  and d.status = 'pending';

-- A supply may still have schedule versions from when Kind could be changed.
-- They end on the day the per-minute job looks back to, not today, so it
-- doesn't make their Doses of the last two days now. An As Needed version
-- already in force, with no end, stays.
update public.dose_schedules v
set effective_to = greatest(v.effective_from, look_back.first_day)
from public.stock_items i,
  (values (
    ((app.now() - app.confirmation_window()) at time zone app.time_zone())::date,
    (app.now() at time zone app.time_zone())::date
  )) look_back (first_day, today)
where i.id = v.stock_item_id
  and i.kind = 'supply'
  and (v.effective_to is null or v.effective_to > look_back.first_day)
  and not (
    i.archived_at is null
    and v.pattern = 'as_needed'
    and v.effective_from <= look_back.today
    and v.effective_to is null
  );

-- Every other supply in use becomes As Needed today.
insert into public.dose_schedules (owner_id, stock_item_id, pattern, effective_from)
select i.owner_id, i.id, 'as_needed', (app.now() at time zone app.time_zone())::date
from public.stock_items i
where i.kind = 'supply'
  and i.archived_at is null
  and not exists (
    select 1 from public.dose_schedules v
    where v.stock_item_id = i.id and v.effective_to is null
  );

-- The rules, for both Kinds ---------------------------------------------------------

-- Every Stock Item is created together with its first Dose Schedule version.
create or replace function public.create_stock_item(
  name text,
  kind public.stock_item_kind,
  unit text,
  quantity numeric default 0,
  strength text default null,
  low_stock_threshold numeric default 0,
  pack_size numeric default null,
  pattern public.dose_schedule_pattern default null,
  times jsonb default '[]',
  weekdays smallint[] default null,
  interval_days int default null,
  effective_from date default null
)
returns public.stock_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  item public.stock_items;
begin
  if create_stock_item.pattern is null then
    raise exception 'A Stock Item needs a Dose Schedule' using errcode = '22023';
  end if;

  insert into public.stock_items
    (owner_id, name, kind, strength, unit, quantity, low_stock_threshold, pack_size)
  values (
    owner,
    create_stock_item.name,
    create_stock_item.kind,
    create_stock_item.strength,
    create_stock_item.unit,
    create_stock_item.quantity,
    create_stock_item.low_stock_threshold,
    create_stock_item.pack_size
  )
  returning * into item;

  perform public.save_dose_schedule(
    stock_item_id => item.id,
    pattern => create_stock_item.pattern,
    times => create_stock_item.times,
    weekdays => create_stock_item.weekdays,
    interval_days => create_stock_item.interval_days,
    effective_from => create_stock_item.effective_from
  );

  return item;
end;
$$;

revoke execute on function public.create_stock_item(
  text, public.stock_item_kind, text, numeric, text, numeric, numeric,
  public.dose_schedule_pattern, jsonb, smallint[], int, date
) from public, anon;
grant execute on function public.create_stock_item(
  text, public.stock_item_kind, text, numeric, text, numeric, numeric,
  public.dose_schedule_pattern, jsonb, smallint[], int, date
) to authenticated;

-- For every Stock Item now. It also ends every version that would still run on
-- the new one's first day or later, not only the one with no end: a version
-- followed by one saved for a later date has an end, but is still in force.
create or replace function public.save_dose_schedule(
  stock_item_id uuid,
  pattern public.dose_schedule_pattern,
  times jsonb default '[]',
  weekdays smallint[] default null,
  interval_days int default null,
  effective_from date default null
)
returns public.dose_schedules
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  today date := (app.now() at time zone app.time_zone())::date;
  starts date := coalesce(save_dose_schedule.effective_from, today);
  saved public.dose_schedules;
begin
  perform 1
  from public.stock_items s
  where s.id = save_dose_schedule.stock_item_id
    and s.owner_id = owner;

  if not found then
    raise exception 'Stock Item not found' using errcode = 'P0002';
  elsif save_dose_schedule.pattern = 'as_needed' and jsonb_array_length(save_dose_schedule.times) > 0 then
    raise exception 'An As Needed schedule has no Dose Times' using errcode = '22023';
  elsif save_dose_schedule.pattern <> 'as_needed' and jsonb_array_length(save_dose_schedule.times) = 0 then
    raise exception 'A schedule needs at least one Dose Time' using errcode = '22023';
  elsif starts < today then
    raise exception 'A schedule cannot start in the past' using errcode = '22023';
  end if;

  update public.dose_schedules d
  set effective_to = greatest(d.effective_from, starts)
  where d.stock_item_id = save_dose_schedule.stock_item_id
    and d.owner_id = owner
    and (d.effective_to is null or d.effective_to > starts);

  insert into public.dose_schedules (owner_id, stock_item_id, pattern, weekdays, interval_days, effective_from)
  values (
    owner,
    save_dose_schedule.stock_item_id,
    save_dose_schedule.pattern,
    save_dose_schedule.weekdays,
    save_dose_schedule.interval_days,
    starts
  )
  returning * into saved;

  insert into public.dose_times (owner_id, dose_schedule_id, time_of_day, amount)
  select owner, saved.id, (t ->> 'time_of_day')::time, (t ->> 'amount')::numeric
  from jsonb_array_elements(save_dose_schedule.times) t;

  return saved;
end;
$$;

revoke execute on function public.save_dose_schedule(uuid, public.dose_schedule_pattern, jsonb, smallint[], int, date)
  from public, anon;
grant execute on function public.save_dose_schedule(uuid, public.dose_schedule_pattern, jsonb, smallint[], int, date)
  to authenticated;

-- As before, for every Stock Item.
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

-- As before, for every Stock Item. no_dose now means: no such Stock Item.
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
