-- Dose Schedules are versioned and saved through save_dose_schedule().
begin;
select plan(12);

select tests.as_owner();
select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select set_config('test.item', tests.make_stock_item()::text, true);
select set_config('test.v1', tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00,20:00}')::text, true);
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');

-- editing a schedule ends the old version, and existing Doses keep pointing at it
select tests.at('2026-01-05 12:00 Asia/Jerusalem');
select set_config('test.v2', tests.make_schedule(current_setting('test.item')::uuid, times => '{21:00}')::text, true);
select tests.tick_at('2026-01-05 21:00 Asia/Jerusalem');

select results_eq(
  $$ select id, effective_from, effective_to from public.dose_schedules order by effective_to nulls last $$,
  $$ values (current_setting('test.v1')::uuid, '2026-01-05'::date, '2026-01-05'::date),
            (current_setting('test.v2')::uuid, '2026-01-05'::date, null::date) $$,
  'editing a schedule ends the old version and starts a new one'
);

select results_eq(
  $$ select dose_schedule_id, due_at from public.doses order by due_at $$,
  $$ values (current_setting('test.v1')::uuid, '2026-01-05 08:00+02'::timestamptz),
            (current_setting('test.v2')::uuid, '2026-01-05 21:00+02'::timestamptz) $$,
  'editing a schedule ends the old version, and existing Doses keep pointing at it'
);

-- a new version generates no Dose due before it was saved
select tests.at('2026-01-06 10:00 Asia/Jerusalem');
select tests.make_schedule(current_setting('test.item')::uuid, times => '{09:00,22:00}');
select tests.tick_at('2026-01-06 22:00 Asia/Jerusalem');

select results_eq(
  $$ select due_at from public.doses where due_at >= '2026-01-06' order by due_at $$,
  $$ values ('2026-01-06 22:00+02'::timestamptz) $$,
  'a new version generates no Dose due before it was saved'
);

-- a version starting later keeps the old one in force until then
select tests.at('2026-01-07 07:00 Asia/Jerusalem');
select tests.make_schedule(current_setting('test.item')::uuid, times => '{07:30}', effective_from => '2026-01-09');
select tests.tick_at((d::date + t) at time zone 'Asia/Jerusalem')
from generate_series('2026-01-07'::date, '2026-01-09', '1 day') d, (values (time '07:30'), (time '22:00')) v (t);

select results_eq(
  $$ select (due_at at time zone 'Asia/Jerusalem')::text from public.doses
     where due_at >= '2026-01-07' order by due_at $$,
  $$ values ('2026-01-07 09:00:00'), ('2026-01-07 22:00:00'),
            ('2026-01-08 09:00:00'), ('2026-01-08 22:00:00'),
            ('2026-01-09 07:30:00') $$,
  'a version starting later keeps the old one in force until then'
);

-- a version saved from today replaces every one still to run: the one in force
-- and one already saved for a later date
select tests.at('2026-02-01 07:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => name), times => '{08:00}')
from unnest('{Medication D,Medication E,Medication F}'::text[]) name;
select tests.at('2026-02-03 07:00 Asia/Jerusalem');
select tests.make_schedule(id, times => '{09:00}', effective_from => '2026-02-10')
from public.stock_items where name in ('Medication D', 'Medication E', 'Medication F');
select tests.make_schedule(id, times => '{10:00}') from public.stock_items where name = 'Medication D';
select tests.make_schedule(id, times => '{}', pattern => 'as_needed')
from public.stock_items where name = 'Medication E';
-- and one starting between the two keeps the one in force until then
select tests.make_schedule(id, times => '{11:00}', effective_from => '2026-02-05')
from public.stock_items where name = 'Medication F';

select results_eq(
  $$ select i.name, coalesce(min(t.time_of_day)::text, 'as needed'), v.effective_from, v.effective_to
     from public.dose_schedules v
     join public.stock_items i on i.id = v.stock_item_id
     left join public.dose_times t on t.dose_schedule_id = v.id
     where i.name in ('Medication D', 'Medication E', 'Medication F')
       and v.effective_to is distinct from v.effective_from
     group by i.name, v.id order by i.name, v.effective_from $$,
  $$ values ('Medication D', '08:00:00', '2026-02-01'::date, '2026-02-03'::date),
            ('Medication D', '10:00:00', '2026-02-03', null),
            ('Medication E', '08:00:00', '2026-02-01', '2026-02-03'),
            ('Medication E', 'as needed', '2026-02-03', null),
            ('Medication F', '08:00:00', '2026-02-01', '2026-02-05'),
            ('Medication F', '11:00:00', '2026-02-05', null) $$,
  'saving a version ends every other from its first day on, one saved for later included'
);

select tests.tick_at((d::date + time '12:00') at time zone 'Asia/Jerusalem')
from generate_series('2026-02-03'::date, '2026-02-10', '1 day') d;

select results_eq(
  $$ select i.name, (d.due_at at time zone 'Asia/Jerusalem')::time::text, count(*)::int
     from public.doses d join public.stock_items i on i.id = d.stock_item_id
     where i.name in ('Medication D', 'Medication E', 'Medication F') and d.due_at >= '2026-02-03'
     group by 1, 2 order by 1, 2 $$,
  $$ values ('Medication D', '10:00:00', 8), ('Medication F', '08:00:00', 2), ('Medication F', '11:00:00', 6) $$,
  'so no Dose comes from a replaced version'
);

-- a version that has already ended keeps its dates
select tests.make_schedule(id, times => '{12:00}') from public.stock_items where name = 'Medication F';

select results_eq(
  $$ select v.effective_from, v.effective_to from public.dose_schedules v
     join public.stock_items i on i.id = v.stock_item_id
     where i.name = 'Medication F' order by v.effective_from, v.effective_to nulls last $$,
  $$ values ('2026-02-01'::date, '2026-02-05'::date), ('2026-02-05', '2026-02-10'),
            ('2026-02-10', '2026-02-10'), ('2026-02-10', null) $$,
  'saving a version leaves those already ended as they were'
);

-- a supply's Dose Schedule can be changed
select tests.at('2026-02-11 07:00 Asia/Jerusalem');
select set_config('test.supply', tests.make_stock_item(name => 'Supply A', kind => 'supply')::text, true);
select tests.make_schedule(current_setting('test.supply')::uuid, times => '{08:00}');
select tests.make_schedule(current_setting('test.supply')::uuid, times => '{}', pattern => 'as_needed');

select results_eq(
  $$ select pattern::text, effective_from, effective_to from public.dose_schedules
     where stock_item_id = current_setting('test.supply')::uuid order by effective_to nulls last $$,
  $$ values ('daily', '2026-02-11'::date, '2026-02-11'::date), ('as_needed', '2026-02-11', null) $$,
  'a supply''s Dose Schedule can be changed'
);

-- As Needed has no Dose Times; the other patterns need at least one
select throws_ok(
  $$ select tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00}', pattern => 'as_needed') $$,
  '22023',
  'An As Needed schedule has no Dose Times',
  'an As Needed schedule takes no Dose Times'
);

select throws_ok(
  $$ select tests.make_schedule(current_setting('test.item')::uuid, times => '{}') $$,
  '22023',
  'A schedule needs at least one Dose Time',
  'a daily schedule needs at least one Dose Time'
);

select throws_ok(
  $$ select tests.make_schedule(current_setting('test.item')::uuid, effective_from => '2026-01-06') $$,
  '22023',
  'A schedule cannot start in the past',
  'a schedule cannot start in the past'
);

-- a stranger cannot save a schedule for the owner's Stock Item
select tests.as_stranger();

select throws_ok(
  $$ select tests.make_schedule(current_setting('test.item')::uuid) $$,
  'P0002',
  'Stock Item not found',
  'a stranger cannot save a schedule for the owner''s Stock Item'
);

select * from finish();
rollback;
