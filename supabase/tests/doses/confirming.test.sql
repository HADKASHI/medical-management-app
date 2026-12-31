-- Confirming Doses as they come due: answer_dose() and answer_as_needed_dose()
-- change a Dose's status and the Stock Item's quantity together. Answers that
-- arrive late, twice or from two devices are in answers.test.sql.
begin;
select plan(24);

select tests.as_owner();
select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select set_config('test.item', tests.make_stock_item(quantity => 10)::text, true);
select tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00,20:00}');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select set_config('test.morning',
  (select id from public.doses where due_at = '2026-01-05 08:00+02')::text, true);

create temporary view item_quantity as
select quantity from public.stock_items where id = current_setting('test.item')::uuid;

-- an Answer is taken or skipped: nothing reopens a Dose or marks it missed
select throws_ok(
  $$ select tests.answer(current_setting('test.morning')::uuid, 'missed') $$,
  '22023', null, 'only the Confirmation Window marks a Dose missed');
select throws_ok(
  $$ select tests.answer(current_setting('test.morning')::uuid, 'pending') $$,
  '22023', null, 'an Answer cannot set a Dose to pending');

-- taking a Dose reduces quantity by its amount
select tests.at('2026-01-05 08:05 Asia/Jerusalem');
select is(
  tests.answer(current_setting('test.morning')::uuid, 'taken', '2026-01-05 08:03 Asia/Jerusalem') ->> 'outcome',
  'saved', 'a pending Dose can be taken');
select results_eq(
  $$ select status::text, taken_at, status_changed_at from public.doses
     where id = current_setting('test.morning')::uuid $$,
  $$ values ('taken', '2026-01-05 08:03+02'::timestamptz, '2026-01-05 08:05+02'::timestamptz) $$,
  'a taken Dose records when it was taken, and when the server heard of it'
);
select results_eq(
  'select quantity from item_quantity',
  $$ values (9::numeric) $$,
  'taking a Dose reduces quantity by its amount'
);
select throws_ok(
  $$ select tests.answer(current_setting('test.morning')::uuid, 'pending') $$,
  '22023', null, 'a taken Dose cannot be reopened');

-- skipping a Dose leaves quantity unchanged
select tests.tick_at('2026-01-05 20:00 Asia/Jerusalem');
select set_config('test.evening',
  (select id from public.doses where due_at = '2026-01-05 20:00+02')::text, true);
select is(tests.answer(current_setting('test.evening')::uuid, 'skipped') ->> 'outcome', 'saved',
  'a pending Dose can be skipped');
select results_eq(
  $$ select status::text, taken_at from public.doses where id = current_setting('test.evening')::uuid $$,
  $$ values ('skipped', null::timestamptz) $$,
  'a skipped Dose is recorded as skipped'
);
select results_eq(
  'select quantity from item_quantity',
  $$ values (9::numeric) $$,
  'skipping a Dose leaves quantity unchanged'
);
select throws_ok(
  $$ select tests.answer(current_setting('test.evening')::uuid, 'pending') $$,
  '22023', null, 'a skipped Dose cannot be reopened');

-- All taken is one Answer per Dose, tapped at the same moment
select tests.at('2026-01-06 07:00 Asia/Jerusalem');
select set_config('test.other', tests.make_stock_item(name => 'Medication B', quantity => 5)::text, true);
select tests.make_schedule(current_setting('test.other')::uuid, times => '{08:00}');
select tests.tick_at('2026-01-06 08:00 Asia/Jerusalem');
select tests.at('2026-01-06 08:10 Asia/Jerusalem');

select results_eq(
  $$ select tests.answer(id, 'taken') ->> 'outcome' from public.doses where due_at = '2026-01-06 08:00+02' $$,
  $$ values ('saved'), ('saved') $$,
  'All taken saves an Answer for every Dose'
);
select results_eq(
  $$ select s.name, s.quantity, d.status::text, d.taken_at
     from public.doses d join public.stock_items s on s.id = d.stock_item_id
     where d.due_at = '2026-01-06 08:00+02' order by s.name $$,
  $$ values ('Medication A', 8::numeric, 'taken', '2026-01-06 08:10+02'::timestamptz),
            ('Medication B', 4::numeric, 'taken', '2026-01-06 08:10+02'::timestamptz) $$,
  'All taken takes each Dose from its own Stock Item'
);

-- a missed Dose is never reopened
select tests.tick_at('2026-01-06 20:00 Asia/Jerusalem');
select tests.tick_at('2026-01-07 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-08 20:00 Asia/Jerusalem');
select set_config('test.missed',
  (select id from public.doses where due_at = '2026-01-06 20:00+02')::text, true);
select is((select status::text from public.doses where id = current_setting('test.missed')::uuid), 'missed',
  'a Dose left unanswered is missed');
select throws_ok(
  $$ select tests.answer(current_setting('test.missed')::uuid, 'pending') $$,
  '22023', null, 'a missed Dose cannot be reopened');

-- logging an As Needed Dose creates it as taken and reduces quantity
select set_config('test.as_needed', tests.make_stock_item(name => 'Medication C', quantity => 3)::text, true);
select tests.make_schedule(current_setting('test.as_needed')::uuid, times => '{}', pattern => 'as_needed');
select tests.at('2026-01-08 21:00 Asia/Jerusalem');

select is(tests.log_as_needed(current_setting('test.as_needed')::uuid, 2) ->> 'outcome', 'saved',
  'an As Needed Dose can be logged');
select results_eq(
  $$ select status::text, amount, taken_at, due_at, dose_schedule_id
     from public.doses where stock_item_id = current_setting('test.as_needed')::uuid $$,
  $$ values ('taken', 2::numeric, '2026-01-08 21:00+02'::timestamptz, null::timestamptz, null::uuid) $$,
  'logging an As Needed Dose creates it as taken'
);
select results_eq(
  $$ select quantity from public.stock_items where id = current_setting('test.as_needed')::uuid $$,
  $$ values (1::numeric) $$,
  'logging an As Needed Dose reduces quantity'
);
select is(tests.log_as_needed(current_setting('test.item')::uuid, 1) ->> 'reason', 'not_as_needed',
  'an As Needed Dose is refused for a medication with due times');

-- taking a Dose may make quantity negative
select tests.log_as_needed(current_setting('test.as_needed')::uuid, 2);
select results_eq(
  $$ select quantity from public.stock_items where id = current_setting('test.as_needed')::uuid $$,
  $$ values (-1::numeric) $$,
  'taking a Dose may make quantity negative'
);
select tests.set_quantity(current_setting('test.item')::uuid, 0);
select tests.answer(id, 'taken') from public.doses where due_at = '2026-01-07 08:00+02'
  and stock_item_id = current_setting('test.item')::uuid;
select results_eq(
  'select quantity from item_quantity',
  $$ values (-1::numeric) $$,
  'and so may a scheduled one'
);

-- a supply's stock goes down the same way
select tests.at('2026-01-10 07:00 Asia/Jerusalem');
select set_config('test.supply',
  tests.make_stock_item(name => 'Supply A', kind => 'supply', quantity => 10)::text, true);
select tests.make_schedule(current_setting('test.supply')::uuid, times => '{08:00}');
select tests.tick_at('2026-01-10 08:00 Asia/Jerusalem');
select tests.answer(id, 'taken') from public.doses where stock_item_id = current_setting('test.supply')::uuid;
select results_eq(
  $$ select quantity from public.stock_items where id = current_setting('test.supply')::uuid $$,
  $$ values (9::numeric) $$,
  'taking a supply''s Dose reduces its stock'
);

select tests.make_schedule(current_setting('test.supply')::uuid, times => '{}', pattern => 'as_needed');
select tests.log_as_needed(current_setting('test.supply')::uuid, 2);
select results_eq(
  $$ select i.quantity, d.status::text, d.amount
     from public.stock_items i join public.doses d on d.stock_item_id = i.id
     where i.id = current_setting('test.supply')::uuid and d.due_at is null $$,
  $$ values (7::numeric, 'taken', 2::numeric) $$,
  'an As Needed use of a supply is logged and reduces its stock'
);

-- the old functions are gone
select hasnt_function('public', 'set_dose_status', 'set_dose_status() is gone');
select is_empty(
  $$ select 1 from pg_proc where proname in ('take_doses', 'log_as_needed_dose') $$,
  'and so are take_doses() and log_as_needed_dose()');

select * from finish();
rollback;
