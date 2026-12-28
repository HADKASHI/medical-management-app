-- A Stock Item's Kind is chosen once, at creation. Editing no longer takes a
-- Kind, nor the Dose Schedule that came with a supply becoming a medication:
-- a medication's schedule changes only through save_dose_schedule().
drop function public.update_stock_item(
  uuid, text, public.stock_item_kind, text, text, numeric, numeric,
  public.dose_schedule_pattern, jsonb, smallint[], int, date
);

-- Edit a Stock Item's fields. Kind is fixed; quantity changes only through a
-- taken Dose, a Restock or a Stock Count.
create function public.update_stock_item(
  stock_item_id uuid,
  name text,
  unit text,
  strength text default null,
  low_stock_threshold numeric default 0,
  pack_size numeric default null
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
  update public.stock_items s
  set name = update_stock_item.name,
      strength = update_stock_item.strength,
      unit = update_stock_item.unit,
      low_stock_threshold = update_stock_item.low_stock_threshold,
      pack_size = update_stock_item.pack_size
  where s.id = update_stock_item.stock_item_id
    and s.owner_id = owner
  returning * into item;

  if not found then
    raise exception 'Stock Item not found' using errcode = 'P0002';
  end if;

  return item;
end;
$$;

revoke execute on function public.update_stock_item(uuid, text, text, text, numeric, numeric)
  from public, anon;
grant execute on function public.update_stock_item(uuid, text, text, text, numeric, numeric)
  to authenticated;

-- Only medications are dosed. Before Kind was fixed, a medication could become
-- a supply and keep a Dose Schedule in force; such an item gets no Doses.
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
  select s.owner_id, s.stock_item_id, s.id, due.at, t.amount, 'pending', now_
  from public.dose_schedules s
  join public.stock_items i on i.id = s.stock_item_id
    and i.archived_at is null
    and i.kind = 'medication'
  join public.dose_times t on t.dose_schedule_id = s.id
  cross join lateral (values (today - 1), (today)) as day (d)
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
    and due.at <= now_
    and due.at >= s.created_at
  on conflict (dose_schedule_id, due_at) do nothing;
end;
$$;

revoke execute on function app.generate_doses() from public, anon, authenticated;
