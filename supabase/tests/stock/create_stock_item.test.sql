-- Creating a Stock Item, a medication or a supply: it comes with its first Dose
-- Schedule version, saved together or not at all.
begin;
select plan(13);

select tests.as_owner();
select tests.at('2026-03-10 12:00+02');

-- a medication with a daily schedule
select lives_ok(
  $$ select public.create_stock_item(
       name => 'Medication A', kind => 'medication', strength => '50 mg', unit => 'pill',
       quantity => 30, low_stock_threshold => 10, pack_size => 30,
       pattern => 'daily',
       times => '[{"time_of_day": "08:00", "amount": 1}, {"time_of_day": "20:00", "amount": 2}]') $$,
  'the owner can create a medication with its Dose Schedule'
);

select results_eq(
  $$ select name, kind, strength, unit, quantity, low_stock_threshold, pack_size, owner_id
     from public.stock_items where name = 'Medication A' $$,
  $$ values ('Medication A'::text, 'medication'::public.stock_item_kind, '50 mg'::text, 'pill'::text,
             30::numeric, 10::numeric, 30::numeric, '00000000-0000-4000-8000-00000000000a'::uuid) $$,
  'the Stock Item is saved with the fields given, for the signed-in owner'
);

select results_eq(
  $$ select d.pattern, d.effective_from, d.effective_to
     from public.dose_schedules d
     join public.stock_items s on s.id = d.stock_item_id
     where s.name = 'Medication A' $$,
  $$ values ('daily'::public.dose_schedule_pattern, '2026-03-10'::date, null::date) $$,
  'its first Dose Schedule version is current from today'
);

select results_eq(
  $$ select t.time_of_day, t.amount
     from public.dose_times t
     join public.dose_schedules d on d.id = t.dose_schedule_id
     join public.stock_items s on s.id = d.stock_item_id
     where s.name = 'Medication A'
     order by t.time_of_day $$,
  $$ values ('08:00'::time, 1::numeric), ('20:00'::time, 2::numeric) $$,
  'its Dose Times are saved with their amounts'
);

-- an As Needed medication
select public.create_stock_item(
  name => 'Medication B', kind => 'medication', unit => 'pill', quantity => 10,
  pattern => 'as_needed');

select results_eq(
  $$ select d.pattern, (select count(*)::int from public.dose_times t where t.dose_schedule_id = d.id)
     from public.dose_schedules d
     join public.stock_items s on s.id = d.stock_item_id
     where s.name = 'Medication B' $$,
  $$ values ('as_needed'::public.dose_schedule_pattern, 0) $$,
  'an As Needed medication gets an As Needed version with no Dose Times'
);

-- a medication without a schedule
select throws_ok(
  $$ select public.create_stock_item(name => 'Medication C', kind => 'medication', unit => 'pill') $$,
  '22023',
  'A Stock Item needs a Dose Schedule',
  'a medication without a Dose Schedule is rejected'
);

-- supplies
select lives_ok(
  $$ select public.create_stock_item(
       name => 'Supply A', kind => 'supply', unit => 'strip', quantity => 50,
       pattern => 'daily', times => '[{"time_of_day": "08:00", "amount": 2}]') $$,
  'the owner can create a supply with its Dose Schedule'
);

select results_eq(
  $$ select s.kind, d.pattern, d.effective_from, d.effective_to, t.time_of_day, t.amount
     from public.dose_schedules d
     join public.stock_items s on s.id = d.stock_item_id
     join public.dose_times t on t.dose_schedule_id = d.id
     where s.name = 'Supply A' $$,
  $$ values ('supply'::public.stock_item_kind, 'daily'::public.dose_schedule_pattern, '2026-03-10'::date,
             null::date, '08:00'::time, 2::numeric) $$,
  'its Dose Schedule is saved with it'
);

select throws_ok(
  $$ select public.create_stock_item(name => 'Supply B', kind => 'supply', unit => 'strip') $$,
  '22023',
  'A Stock Item needs a Dose Schedule',
  'a supply without a Dose Schedule is rejected'
);

-- an invalid schedule leaves nothing behind
select throws_ok(
  $$ select public.create_stock_item(
       name => 'Medication D', kind => 'medication', unit => 'pill',
       pattern => 'daily', times => '[{"time_of_day": "08:00", "amount": 1}]',
       effective_from => '2026-03-09') $$,
  '22023',
  'A schedule cannot start in the past',
  'a schedule starting in the past is rejected'
);

select throws_ok(
  $$ select public.create_stock_item(
       name => 'Medication D', kind => 'medication', unit => 'pill',
       pattern => 'weekdays', times => '[{"time_of_day": "08:00", "amount": 1}]', weekdays => '{}') $$,
  '23514',
  null,
  'a Weekdays schedule with no days is rejected'
);

select is_empty(
  $$ select 1 from public.stock_items where name = 'Medication D' $$,
  'a rejected schedule leaves no Stock Item behind'
);

-- only the owner, signed in with their authenticator
select tests.as_owner_aal1();

select throws_ok(
  $$ select public.create_stock_item(name => 'Supply C', kind => 'supply', unit => 'strip', pattern => 'as_needed') $$,
  '42501',
  null,
  'a session without the authenticator step cannot create a Stock Item'
);

select * from finish();
rollback;
