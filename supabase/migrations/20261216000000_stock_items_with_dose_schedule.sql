-- A medication is created together with its first Dose Schedule version, and a
-- supply becomes a medication only with one (#59). A medication that becomes a
-- supply stops being dosed, as an Archived one does. Both go through these
-- functions so the item and its schedule are saved together or not at all;
-- the schedule rules stay in save_dose_schedule(). The client no longer
-- inserts or updates stock_items directly.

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
  if create_stock_item.kind = 'medication' and create_stock_item.pattern is null then
    raise exception 'A medication needs a Dose Schedule' using errcode = '22023';
  elsif create_stock_item.kind <> 'medication' and (
    create_stock_item.pattern is not null
    or jsonb_array_length(create_stock_item.times) > 0
    or create_stock_item.weekdays is not null
    or create_stock_item.interval_days is not null
    or create_stock_item.effective_from is not null
  ) then
    raise exception 'Only medications have Dose Schedules' using errcode = '22023';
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

  if create_stock_item.pattern is not null then
    perform public.save_dose_schedule(
      stock_item_id => item.id,
      pattern => create_stock_item.pattern,
      times => create_stock_item.times,
      weekdays => create_stock_item.weekdays,
      interval_days => create_stock_item.interval_days,
      effective_from => create_stock_item.effective_from
    );
  end if;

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

-- Edit a Stock Item's fields. Quantity changes only through a taken Dose, a
-- Restock or a Stock Count. Schedule fields are given only when a supply
-- becomes a medication; any other schedule change goes through
-- save_dose_schedule(). When a medication becomes a supply, its Dose Schedule
-- versions end today (a future one included) and its pending Doses are
-- skipped, so no Dose is due for a supply.
create or replace function public.update_stock_item(
  stock_item_id uuid,
  name text,
  kind public.stock_item_kind,
  unit text,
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
  now_ timestamptz := app.now();
  today date := (now_ at time zone app.time_zone())::date;
  item public.stock_items;
  becomes_medication boolean;
  becomes_supply boolean;
begin
  select * into item
  from public.stock_items s
  where s.id = update_stock_item.stock_item_id
    and s.owner_id = owner
  for update;

  if not found then
    raise exception 'Stock Item not found' using errcode = 'P0002';
  end if;

  becomes_medication := item.kind = 'supply' and update_stock_item.kind = 'medication';
  becomes_supply := item.kind = 'medication' and update_stock_item.kind = 'supply';

  if becomes_medication and update_stock_item.pattern is null then
    raise exception 'A medication needs a Dose Schedule' using errcode = '22023';
  elsif not becomes_medication and (
    update_stock_item.pattern is not null
    or jsonb_array_length(update_stock_item.times) > 0
    or update_stock_item.weekdays is not null
    or update_stock_item.interval_days is not null
    or update_stock_item.effective_from is not null
  ) then
    raise exception 'A Dose Schedule comes with an edit only when a supply becomes a medication'
      using errcode = '22023';
  end if;

  update public.stock_items s
  set name = update_stock_item.name,
      kind = update_stock_item.kind,
      strength = update_stock_item.strength,
      unit = update_stock_item.unit,
      low_stock_threshold = update_stock_item.low_stock_threshold,
      pack_size = update_stock_item.pack_size
  where s.id = item.id
  returning * into item;

  if becomes_medication then
    perform public.save_dose_schedule(
      stock_item_id => item.id,
      pattern => update_stock_item.pattern,
      times => update_stock_item.times,
      weekdays => update_stock_item.weekdays,
      interval_days => update_stock_item.interval_days,
      effective_from => update_stock_item.effective_from
    );
  elsif becomes_supply then
    update public.dose_schedules d
    set effective_to = greatest(d.effective_from, today)
    where d.stock_item_id = item.id
      and d.owner_id = owner
      and (d.effective_to is null or d.effective_to > today);

    update public.doses d
    set status = 'skipped',
        status_changed_at = now_
    where d.stock_item_id = item.id
      and d.owner_id = owner
      and d.status = 'pending';
  end if;

  return item;
end;
$$;

revoke execute on function public.update_stock_item(
  uuid, text, public.stock_item_kind, text, text, numeric, numeric,
  public.dose_schedule_pattern, jsonb, smallint[], int, date
) from public, anon;
grant execute on function public.update_stock_item(
  uuid, text, public.stock_item_kind, text, text, numeric, numeric,
  public.dose_schedule_pattern, jsonb, smallint[], int, date
) to authenticated;

-- Writes to stock_items now go only through database functions.
revoke insert, update on public.stock_items from authenticated;
