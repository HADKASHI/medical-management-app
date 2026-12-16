-- Editing a Stock Item. Its Dose Schedule is edited on its own, except when a
-- supply becomes a medication: then the first version comes with the edit.
begin;
select plan(14);

select tests.as_owner();
select tests.at('2026-03-10 12:00+02');

select set_config('test.medication', tests.make_stock_item(name => 'Medication A')::text, true);
select tests.make_schedule(current_setting('test.medication')::uuid, times => '{08:00}');
select set_config('test.supply',
  tests.make_stock_item(name => 'Supply A', kind => 'supply', quantity => 50)::text, true);

-- an ordinary edit
select results_eq(
  $$ select name, strength, unit, low_stock_threshold, pack_size, quantity
     from public.update_stock_item(
       stock_item_id => current_setting('test.medication')::uuid,
       name => 'Medication B', kind => 'medication', strength => '25 mg', unit => 'pill',
       low_stock_threshold => 5, pack_size => 28) $$,
  $$ values ('Medication B'::text, '25 mg'::text, 'pill'::text, 5::numeric, 28::numeric, 30::numeric) $$,
  'the owner can edit a Stock Item; its quantity is untouched'
);

select results_eq(
  $$ select count(*)::int from public.dose_schedules
     where stock_item_id = current_setting('test.medication')::uuid $$,
  $$ values (1) $$,
  'an ordinary edit leaves the Dose Schedule untouched'
);

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.medication')::uuid,
       name => 'Medication B', kind => 'medication', unit => 'pill',
       pattern => 'as_needed') $$,
  '22023',
  'A Dose Schedule comes with an edit only when a supply becomes a medication',
  'schedule fields without a supply becoming a medication are rejected'
);

-- a supply becoming a medication
select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.supply')::uuid,
       name => 'Supply A', kind => 'medication', unit => 'pill') $$,
  '22023',
  'A medication needs a Dose Schedule',
  'a supply cannot become a medication without a Dose Schedule'
);

select results_eq(
  $$ select kind from public.stock_items where id = current_setting('test.supply')::uuid $$,
  $$ values ('supply'::public.stock_item_kind) $$,
  'the rejected item is still a supply'
);

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.supply')::uuid,
       name => 'Medication S', kind => 'medication', unit => 'pill',
       pattern => 'daily', times => '[{"time_of_day": "08:00", "amount": 1}]',
       effective_from => '2026-03-09') $$,
  '22023',
  'A schedule cannot start in the past',
  'an invalid Dose Schedule rejects the Kind change'
);

select results_eq(
  $$ select name, kind from public.stock_items where id = current_setting('test.supply')::uuid $$,
  $$ values ('Supply A'::text, 'supply'::public.stock_item_kind) $$,
  'an invalid Dose Schedule leaves the supply as it was'
);

select lives_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.supply')::uuid,
       name => 'Medication S', kind => 'medication', strength => '10 mg', unit => 'pill',
       pattern => 'daily', times => '[{"time_of_day": "09:00", "amount": 2}]') $$,
  'a supply becomes a medication with its Dose Schedule'
);

select results_eq(
  $$ select s.kind, d.pattern, t.time_of_day, t.amount
     from public.stock_items s
     join public.dose_schedules d on d.stock_item_id = s.id and d.effective_to is null
     join public.dose_times t on t.dose_schedule_id = d.id
     where s.id = current_setting('test.supply')::uuid $$,
  $$ values ('medication'::public.stock_item_kind, 'daily'::public.dose_schedule_pattern,
             '09:00'::time, 2::numeric) $$,
  'the new medication has its first Dose Schedule version'
);

-- a medication becoming a supply stops being dosed
select tests.at('2026-03-10 07:00+02');
select set_config('test.dosed', tests.make_stock_item(name => 'Medication D')::text, true);
select tests.make_schedule(current_setting('test.dosed')::uuid, times => '{08:00,20:00}');
select tests.make_schedule(current_setting('test.dosed')::uuid, times => '{09:00}', effective_from => '2026-03-20');
select tests.tick_at('2026-03-10 08:00+02');
select tests.at('2026-03-10 12:00+02');

select lives_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.dosed')::uuid,
       name => 'Supply D', kind => 'supply', unit => 'pill') $$,
  'a medication can become a supply'
);

select is_empty(
  $$ select 1 from public.dose_schedules
     where stock_item_id = current_setting('test.dosed')::uuid
       and (effective_to is null or (effective_to > '2026-03-10' and effective_to > effective_from)) $$,
  'no Dose Schedule version is in force from today, the future one included'
);

select results_eq(
  $$ select status from public.doses where stock_item_id = current_setting('test.dosed')::uuid $$,
  $$ values ('skipped'::public.dose_status) $$,
  'its pending Dose is skipped'
);

select tests.tick_at('2026-03-10 20:00+02');
select tests.tick_at('2026-03-21 09:00+02');

select results_eq(
  $$ select count(*)::int from public.doses where stock_item_id = current_setting('test.dosed')::uuid $$,
  $$ values (1) $$,
  'no Dose is generated for it afterwards'
);

-- only the owner
select tests.as_stranger();

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.medication')::uuid,
       name => 'Medication X', kind => 'medication', unit => 'pill') $$,
  'P0002',
  'Stock Item not found',
  'a stranger cannot edit the owner''s Stock Item'
);

select * from finish();
rollback;
