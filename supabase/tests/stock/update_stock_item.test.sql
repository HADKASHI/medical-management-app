-- Editing a Stock Item. Its Kind is chosen once, at creation, and its Dose
-- Schedule is edited on its own.
begin;
select plan(6);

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
       name => 'Medication B', strength => '25 mg', unit => 'pill',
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

-- Kind is chosen at creation
select results_eq(
  $$ select kind from public.update_stock_item(
       stock_item_id => current_setting('test.supply')::uuid,
       name => 'Supply B', unit => 'strip') $$,
  $$ values ('supply'::public.stock_item_kind) $$,
  'an edit keeps the Kind'
);

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.supply')::uuid,
       name => 'Supply B', kind => 'medication', unit => 'strip') $$,
  '42883',
  null,
  'an edit takes no Kind'
);

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.medication')::uuid,
       name => 'Medication B', unit => 'pill', pattern => 'as_needed') $$,
  '42883',
  null,
  'an edit takes no Dose Schedule'
);

-- only the owner
select tests.as_stranger();

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.medication')::uuid,
       name => 'Medication X', unit => 'pill') $$,
  'P0002',
  'Stock Item not found',
  'a stranger cannot edit the owner''s Stock Item'
);

select * from finish();
rollback;
