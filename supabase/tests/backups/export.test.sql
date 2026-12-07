-- Data Export: export_all_data() returns one versioned JSON document with one
-- array per domain table, rows as stored, Archived items and history
-- included, and no infrastructure table. It runs as the caller, so RLS and the
-- aal2 rule decide what it can read.
begin;
select plan(10);

select tests.as_owner();
select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select set_config('test.item', tests.make_stock_item(quantity => 10)::text, true);
select set_config('test.archived', tests.make_stock_item(name => 'Medication B')::text, true);
select public.archive_stock_item(current_setting('test.archived')::uuid);
select tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00}');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select public.record_restock(stock_item_id => current_setting('test.item')::uuid, quantity => 5);
select public.record_stock_count(stock_item_id => current_setting('test.item')::uuid, counted_quantity => 15);
select set_config('test.auth', tests.make_authorization()::text, true);
select public.archive_authorization(current_setting('test.auth')::uuid);
select tests.make_appointment();
insert into public.settings (authorization_lead_days) values ('{14,3,0}');

select tests.at('2026-01-05 09:00 Asia/Jerusalem');
create temporary table export_doc on commit drop as select public.export_all_data() as doc;
grant select on export_doc to authenticated;

select results_eq(
  $$ select k from export_doc, jsonb_object_keys(doc) k order by k $$,
  $$ values ('appointments'), ('authorizations'), ('dose_schedules'), ('dose_times'), ('doses'),
            ('exported_at'), ('format_version'), ('restocks'), ('settings'), ('stock_counts'),
            ('stock_items') $$,
  'export_all_data() returns every domain table and no infrastructure table'
);

select is(
  (select doc -> 'format_version' from export_doc),
  '1'::jsonb,
  'the export is format_version 1'
);

select is(
  (select (doc ->> 'exported_at')::timestamptz from export_doc),
  '2026-01-05 09:00 Asia/Jerusalem'::timestamptz,
  'exported_at is the time of the export'
);

select results_eq(
  $$ select t, jsonb_array_length(doc -> t)
     from export_doc,
          unnest(array['stock_items', 'dose_schedules', 'dose_times', 'doses', 'restocks',
                       'stock_counts', 'authorizations', 'appointments', 'settings']) t
     order by t $$,
  $$ values ('appointments', 1), ('authorizations', 1), ('dose_schedules', 1), ('dose_times', 1),
            ('doses', 1), ('restocks', 1), ('settings', 1), ('stock_counts', 1),
            ('stock_items', 2) $$,
  'each array holds the owner''s rows'
);

select ok(
  (select exists (
     select 1 from export_doc, jsonb_array_elements(doc -> 'stock_items') r
     where r ->> 'id' = current_setting('test.archived') and r ->> 'archived_at' is not null)),
  'Archived Stock Items are included, as stored'
);

select ok(
  (select exists (
     select 1 from export_doc, jsonb_array_elements(doc -> 'authorizations') r
     where r ->> 'id' = current_setting('test.auth') and r ->> 'archived_at' is not null)),
  'Archived Authorizations are included'
);

select is(
  (select r -> 'quantity' from export_doc, jsonb_array_elements(doc -> 'stock_items') r
   where r ->> 'id' = current_setting('test.item')),
  '15'::jsonb,
  'rows are as stored'
);

-- Guard: a domain table added later must be added to the export (or, if it is
-- infrastructure, to this list).
reset role;
select is_empty(
  $$ select c.relname::text
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
       and c.relname not in ('push_subscriptions', 'outbox', 'dose_reminders', 'dose_reminder_doses')
       and not exists (select 1 from export_doc where doc ? c.relname) $$,
  'every table in public is in the export'
);

select tests.as_owner_aal1();
select is(
  (select array_agg(distinct jsonb_array_length(v))
   from jsonb_each(public.export_all_data()) e(k, v)
   where jsonb_typeof(v) = 'array'),
  '{0}'::int[],
  'export_all_data() returns nothing without aal2'
);

select tests.as_stranger();
select is(
  (select array_agg(distinct jsonb_array_length(v))
   from jsonb_each(public.export_all_data()) e(k, v)
   where jsonb_typeof(v) = 'array'),
  '{0}'::int[],
  'export_all_data() returns none of the owner''s rows to a stranger'
);

select * from finish();
rollback;
