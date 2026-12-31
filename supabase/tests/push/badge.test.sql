-- The Home Screen badge (alert-rules.md#cross-cutting-rules): pending Doses
-- plus Alerts in the list. Every push carries it when the sender claims it,
-- and the app reads it when it opens.
begin;
select plan(5);

select tests.as_owner();
select tests.at('2026-01-04 12:00 Asia/Jerusalem');

-- Two pending Doses and one Low Stock Alert (quantity 0, threshold 0).
select tests.make_schedule(tests.make_stock_item(name => 'Medication A'), times => '{08:00}');
select tests.make_schedule(tests.make_stock_item(name => 'Medication B', quantity => 0), times => '{08:00}');
-- A Dose already taken counts for nothing.
select tests.make_schedule(tests.make_stock_item(name => 'Medication C'), times => '{07:00}');
select tests.tick_at('2026-01-05 07:00 Asia/Jerusalem');
select tests.answer((select id from public.doses), 'taken');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');

-- The stranger's own pending Dose is not the owner's badge.
select tests.as_stranger();
select tests.at('2026-01-05 07:10 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication X'), times => '{07:30}');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');

select tests.as_owner();
select is(public.badge_count(), 3, 'the badge count is pending Doses plus Alerts');

select tests.as_stranger();
select is(public.badge_count(), 1, 'each user''s badge counts only their own');

select tests.as_owner();
reset role;
set local role service_role;
select results_eq(
  $$ select (c.payload ->> 'badge')::int from public.claim_outbox() c
     where c.payload ->> 'title' = 'Medication A, Medication B due' $$,
  $$ values (3) $$,
  'a push carries the badge count when it is sent'
);

-- A day later Medication A, B and C are due again, and A's and B's first Doses
-- are still pending.
select tests.as_owner();
select tests.tick_at('2026-01-06 08:00 Asia/Jerusalem');
select is(public.badge_count(), 6, 'every pending Dose of one Stock Item counts');

select tests.as_owner_aal1();
select throws_ok('select public.badge_count()', '42501', null, 'the badge needs aal2');

select * from finish();
rollback;
