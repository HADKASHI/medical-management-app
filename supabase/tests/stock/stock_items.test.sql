-- Stock Items: create, edit, archive, owner-only. Creating and editing go
-- through create_stock_item() / update_stock_item(); their Dose Schedule rules
-- are in create_stock_item.test.sql and update_stock_item.test.sql.
begin;
select plan(12);

-- a Stock Item can be created and edited by the owner only
select tests.as_owner();

select lives_ok(
  $$ select public.create_stock_item(
       name => 'Medication A', kind => 'medication', strength => '50 mg', unit => 'pill',
       quantity => 30, low_stock_threshold => 10, pack_size => 30, pattern => 'as_needed') $$,
  'the owner can create a Stock Item'
);

select set_config('test.medication_id', (select id::text from public.stock_items), true);

select results_eq(
  $$ select name, low_stock_threshold from public.update_stock_item(
       stock_item_id => current_setting('test.medication_id')::uuid,
       name => 'Medication B', strength => '50 mg', unit => 'pill',
       low_stock_threshold => 5, pack_size => 30) $$,
  $$ values ('Medication B'::text, 5::numeric) $$,
  'the owner can edit a Stock Item'
);

select tests.as_stranger();

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => current_setting('test.medication_id')::uuid,
       name => 'Medication C', unit => 'pill') $$,
  'P0002',
  'Stock Item not found',
  'a stranger cannot edit the owner''s Stock Item'
);

select results_eq(
  $$ select owner_id from public.create_stock_item(
       name => 'Supply S', kind => 'supply', unit => 'strip', pattern => 'as_needed') $$,
  $$ values ('00000000-0000-4000-8000-00000000000b'::uuid) $$,
  'a Stock Item is always created for the signed-in user, never for the owner'
);

select throws_ok(
  $$ select public.archive_stock_item(current_setting('test.medication_id')::uuid) $$,
  'P0002',
  null,
  'a stranger cannot archive the owner''s Stock Item'
);

-- strength is rejected on a supply
select tests.as_owner();

select throws_ok(
  $$ select public.create_stock_item(
       name => 'Supply A', kind => 'supply', strength => '50 mg', unit => 'strip',
       quantity => 50, low_stock_threshold => 10,
       pattern => 'as_needed') $$,
  '23514',
  null,
  'strength is rejected on a supply'
);

select lives_ok(
  $$ select public.create_stock_item(
       name => 'Supply A', kind => 'supply', unit => 'strip', quantity => 50, low_stock_threshold => 10,
       pattern => 'as_needed') $$,
  'a supply without strength is accepted'
);

select throws_ok(
  $$ select public.update_stock_item(
       stock_item_id => (select id from public.stock_items where name = 'Supply A'),
       name => 'Supply A', strength => '5 mg', unit => 'strip') $$,
  '23514',
  null,
  'strength cannot be added to an existing supply'
);

-- an Archived item keeps its row and has archived_at set
select tests.at('2026-03-10 09:00+02');

select results_eq(
  $$ select archived_at from public.archive_stock_item(
       (select id from public.stock_items where name = 'Supply A')) $$,
  $$ values ('2026-03-10 09:00+02'::timestamptz) $$,
  'archiving returns the item with archived_at set to now'
);

select results_eq(
  $$ select name, archived_at from public.stock_items where name = 'Supply A' $$,
  $$ values ('Supply A'::text, '2026-03-10 09:00+02'::timestamptz) $$,
  'an Archived item keeps its row and has archived_at set'
);

select tests.at('2026-03-11 09:00+02');

select results_eq(
  $$ select archived_at from public.archive_stock_item(
       (select id from public.stock_items where name = 'Supply A')) $$,
  $$ values ('2026-03-10 09:00+02'::timestamptz) $$,
  'archiving an Archived item keeps the first archived_at'
);

-- quantity may be negative
select results_eq(
  $$ select quantity from public.create_stock_item(
       name => 'Medication N', kind => 'medication', unit => 'pill', quantity => -2.5,
       pattern => 'as_needed') $$,
  $$ values (-2.5::numeric) $$,
  'quantity may be negative'
);

select * from finish();
rollback;
