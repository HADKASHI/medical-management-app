-- Automatically Taken: app.tick() marks a supply's unanswered Dose taken once
-- its Confirmation Window ends, as of its due time (ADR 0009). An Answer tapped
-- within the window still wins, whenever it arrives.
begin;
select plan(40);

select tests.as_owner();

create function pg_temp.supply(name text, times text[], quantity numeric default 10)
returns void language sql as $$
  select tests.make_schedule(
    tests.make_stock_item(name => supply.name, kind => 'supply', quantity => supply.quantity,
      low_stock_threshold => 5),
    times => supply.times);
$$;
create function pg_temp.quantity(item text) returns numeric language sql as $$
  select s.quantity from public.stock_items s where s.name = item;
$$;
-- "taken 08:00 automatic", "skipped", ... for the item's Doses, by due time
create function pg_temp.doses(item text) returns text language sql as $$
  select string_agg(concat_ws(' ', d.status,
      to_char(d.taken_at at time zone 'Asia/Jerusalem', 'DD HH24:MI'),
      case when app.automatically_taken(d) then 'automatic' end), ', ' order by d.due_at)
  from public.doses d join public.stock_items s on s.id = d.stock_item_id
  where s.name = item;
$$;
create function pg_temp.answer(item text, status public.dose_status, tapped text)
returns jsonb language sql as $$
  select tests.answer(d.id, answer.status, (tapped || ' Asia/Jerusalem')::timestamptz)
  from public.doses d join public.stock_items s on s.id = d.stock_item_id
  where s.name = item order by d.due_at limit 1;
$$;

-- When the window ends --------------------------------------------------------------

select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select pg_temp.supply('Supply A', '{08:00}', 6);
select tests.make_schedule(tests.make_stock_item(name => 'Medication A', quantity => 6), times => '{08:00}');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-07 07:59 Asia/Jerusalem');
select is(pg_temp.doses('Supply A'), 'pending, pending', 'a supply''s Dose is still pending just under 48 h');

select tests.tick_at('2026-01-07 08:00 Asia/Jerusalem');
select results_eq(
  $$ select d.status::text, d.taken_at, d.answered_at, d.status_changed_at
     from public.doses d join public.stock_items s on s.id = d.stock_item_id
     where s.name = 'Supply A' and d.due_at = '2026-01-05 08:00+02' $$,
  $$ values ('taken', '2026-01-05 08:00+02'::timestamptz, null::timestamptz, '2026-01-07 08:00+02'::timestamptz) $$,
  'at 48 h it is taken as of its due time, without an Answer');
select is(pg_temp.doses('Medication A'), 'missed, pending, pending', 'a medication''s is missed');
select is(pg_temp.quantity('Supply A'), 5::numeric, 'the supply''s stock drops by the Dose''s amount');
select is(pg_temp.quantity('Medication A'), 6::numeric, 'the medication''s does not');
select results_eq($$ select message from public.alerts $$, $$ values ('Supply A: 5 pills left') $$,
  'which can trip its Low Stock Alert');

select tests.tick_at('2026-01-07 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-07 08:01 Asia/Jerusalem');
select is(pg_temp.quantity('Supply A'), 5::numeric, 'running the job again changes nothing');

-- three Doses of one supply, made and ended by the first tick after an outage
select tests.at('2026-01-12 07:00 Asia/Jerusalem');
select pg_temp.supply('Supply B', '{08:00,09:00,10:00}', 2);
select tests.tick_at('2026-01-14 10:00 Asia/Jerusalem');
select is(pg_temp.doses('Supply B'),
  'taken 12 08:00 automatic, taken 12 09:00 automatic, taken 12 10:00 automatic, pending, pending, pending, pending, pending, pending',
  'after an outage of the job, Doses whose window has ended are Automatically Taken');
select is(pg_temp.quantity('Supply B'), -1::numeric,
  'several Doses ending together reduce stock by their sum, below zero if need be');

-- counted after the first Dose was due, before the second
select tests.at('2026-01-19 07:00 Asia/Jerusalem');
select pg_temp.supply('Supply C', '{08:00,12:00}');
select tests.tick_at('2026-01-19 08:00 Asia/Jerusalem');
select tests.at('2026-01-19 10:00 Asia/Jerusalem');
select public.record_stock_count((select id from public.stock_items where name = 'Supply C'), 20);
select tests.tick_at('2026-01-21 08:00 Asia/Jerusalem');
select is(pg_temp.quantity('Supply C'), 20::numeric, 'a Stock Count after the due time already includes the Dose');
select tests.tick_at('2026-01-21 12:00 Asia/Jerusalem');
select is(pg_temp.quantity('Supply C'), 19::numeric, 'but not one due after it');

-- Answers that arrive after it was marked ---------------------------------------------

-- One Dose each, due on 2 Feb at 08:00, so its window ends on 4 Feb at 08:00.
-- The quantity starts at 10, and every Stock Count finds 20.
create function pg_temp.single_dose(name text) returns void language sql as $$
  select tests.make_schedule(
    tests.make_stock_item(name => single_dose.name, kind => 'supply', quantity => 10),
    pattern => 'every_n_days', interval_days => 300);
$$;
create function pg_temp.record_count_at(item text, at text) returns void language sql as $$
  select tests.at((record_count_at.at || ' Asia/Jerusalem')::timestamptz);
  select public.record_stock_count((select id from public.stock_items where name = item), 20);
$$;

select tests.at('2026-02-02 07:00 Asia/Jerusalem');
select pg_temp.single_dose('Skip'), pg_temp.single_dose('Taken'), pg_temp.single_dose('Too late'),
       pg_temp.single_dose('Count, Skip'), pg_temp.single_dose('Count, Taken'),
       pg_temp.single_dose('Taken, count'), pg_temp.single_dose('Marked, count'),
       pg_temp.single_dose('Archived');
select tests.tick_at('2026-02-02 08:00 Asia/Jerusalem');
select pg_temp.record_count_at('Count, Skip', '2026-02-02 09:00');
select pg_temp.record_count_at('Count, Taken', '2026-02-02 09:00');
-- 10:00: the taps
select pg_temp.record_count_at('Taken, count', '2026-02-02 11:00');
select tests.tick_at('2026-02-04 08:00 Asia/Jerusalem');
select pg_temp.record_count_at('Marked, count', '2026-02-04 09:00');
select tests.at('2026-02-04 10:00 Asia/Jerusalem');
select public.archive_stock_item(id) from public.stock_items where name = 'Archived';

select is(pg_temp.answer('Skip', 'skipped', '2026-02-02 10:00'), '{"outcome": "saved"}'::jsonb,
  'a Skip tapped within the window is saved, and is no conflict');
select is(pg_temp.doses('Skip'), 'skipped', 'it replaces the automatic Taken');
select is(pg_temp.quantity('Skip'), 10::numeric, 'and gives the stock back');
select is(pg_temp.answer('Skip', 'taken', '2026-02-02 10:05') ->> 'outcome', 'kept_other',
  'after that, the first tap wins as usual: a later Taken is not saved');
select is(pg_temp.answer('Skip', 'taken', '2026-02-02 09:55') ->> 'outcome', 'replaced_other',
  'and an earlier one is');
select is(pg_temp.quantity('Skip'), 9::numeric, 'which lowers stock');

select is(pg_temp.answer('Taken', 'taken', '2026-02-02 10:00'), '{"outcome": "saved"}'::jsonb,
  'a Taken tapped within the window is saved');
select is(pg_temp.doses('Taken'), 'taken 02 10:00', 'its tap time replaces the due time');
select is(pg_temp.quantity('Taken'), 9::numeric, 'and stock has dropped once');

select is(pg_temp.answer('Too late', 'skipped', '2026-02-04 08:00'),
  '{"outcome": "refused", "reason": "already_taken"}'::jsonb,
  'a Skip tapped after the window is refused, saying the Dose was taken');
select is(pg_temp.answer('Too late', 'taken', '2026-02-04 09:00'), '{"outcome": "saved"}'::jsonb,
  'a Taken tapped after the window is no error');
select is(pg_temp.doses('Too late'), 'taken 02 08:00 automatic', 'and neither changes the Dose');
select is(pg_temp.quantity('Too late'), 9::numeric, 'nor its stock');

select pg_temp.answer('Count, Skip', 'skipped', '2026-02-02 10:00');
select is(pg_temp.quantity('Count, Skip'), 20::numeric,
  'a Skip gives nothing back if a Stock Count already covered the automatic Taken');
select is(pg_temp.answer('Count, Taken', 'taken', '2026-02-02 10:00'), '{"outcome": "saved"}'::jsonb,
  'a Taken tapped after a Stock Count is not covered by it');
select is(pg_temp.quantity('Count, Taken'), 19::numeric, 'so stock drops now');
select is(pg_temp.answer('Taken, count', 'taken', '2026-02-02 10:00'),
  jsonb_build_object('outcome', 'saved', 'stock_counted_at', '2026-02-02 11:00 Asia/Jerusalem'::timestamptz),
  'a Taken tapped before a Stock Count is, and says so');
select is(pg_temp.quantity('Taken, count'), 20::numeric, 'so stock stays as counted');
select pg_temp.answer('Marked, count', 'skipped', '2026-02-02 10:00');
select is(pg_temp.quantity('Marked, count'), 20::numeric,
  'a Skip gives nothing back after a Stock Count made since the Dose was marked');

select pg_temp.answer('Archived', 'skipped', '2026-02-02 10:00');
select is(pg_temp.doses('Archived') || pg_temp.quantity('Archived'), 'skipped10',
  'an Archived supply''s late Skip counts too');

-- the job is late: the Answer gets the same result as after it
select tests.at('2026-02-05 07:00 Asia/Jerusalem');
select pg_temp.single_dose('Job late, Skip'), pg_temp.single_dose('Job late, too late'),
       pg_temp.single_dose('Job late, Taken');
select tests.tick_at('2026-02-05 08:00 Asia/Jerusalem');
select tests.at('2026-02-07 09:00 Asia/Jerusalem');
select is(pg_temp.answer('Job late, too late', 'skipped', '2026-02-07 08:30') ->> 'reason', 'already_taken',
  'a Skip tapped after the window is refused the same way before the job has run');
select is(pg_temp.answer('Job late, Taken', 'taken', '2026-02-07 08:30'), '{"outcome": "saved"}'::jsonb,
  'and a Taken is no error');
select is(pg_temp.doses('Job late, Taken'), 'taken 05 08:00 automatic', 'the Dose counts as of its due time');
select is(pg_temp.answer('Job late, Skip', 'skipped', '2026-02-07 07:59') ->> 'outcome', 'saved',
  'a Skip tapped within the window is saved');
select tests.tick_at('2026-02-07 09:01 Asia/Jerusalem');
select is(pg_temp.doses('Job late, Skip') || pg_temp.quantity('Job late, Skip'), 'skipped10',
  'and the job then leaves it alone');
select is(pg_temp.quantity('Job late, Taken'), 9::numeric, 'and subtracts nothing twice');

-- archived while the job is late
select tests.at('2026-02-10 07:00 Asia/Jerusalem');
select pg_temp.supply('Job late, archived', '{08:00}');
select tests.tick_at('2026-02-10 08:00 Asia/Jerusalem');
select tests.tick_at('2026-02-11 08:00 Asia/Jerusalem');
select tests.at('2026-02-12 08:30 Asia/Jerusalem');
select is((select quantity from public.archive_stock_item(
    (select id from public.stock_items where name = 'Job late, archived'))), 9::numeric,
  'archiving first settles a Dose whose window has ended');
select is(pg_temp.doses('Job late, archived'), 'taken 10 08:00 automatic, skipped', 'and skips the rest');

-- As Needed Doses always have an Answer
reset role;
select throws_ok(
  $$ insert into public.doses (owner_id, stock_item_id, amount, status, taken_at)
     select owner_id, id, 1, 'taken', app.now() from public.stock_items where name = 'Taken' $$,
  '23514', null, 'only a Dose taken at its due time can be without an Answer');

select * from finish();
rollback;
