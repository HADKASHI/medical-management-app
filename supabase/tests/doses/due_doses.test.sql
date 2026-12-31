-- due_doses(): the pending Doses and those due in the next 7 days, each with
-- the end of its Confirmation Window, for the device to list while offline.
begin;
select plan(9);

select tests.as_owner();
select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select set_config('test.a', tests.make_stock_item()::text, true);
select tests.make_schedule(current_setting('test.a')::uuid, times => '{08:00,20:00}');
select set_config('test.b', tests.make_stock_item(name => 'Medication B')::text, true);
select tests.make_schedule(current_setting('test.b')::uuid, times => '{08:00}',
  pattern => 'every_n_days', interval_days => 3);
select tests.make_schedule(tests.make_stock_item(name => 'Medication C'), times => '{}', pattern => 'as_needed');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');

create temporary view listed as
select name, to_char(due_at at time zone 'Asia/Jerusalem', 'DD HH24:MI') as due,
       to_char(window_ends_at at time zone 'Asia/Jerusalem', 'DD HH24:MI') as ends,
       dose_id is not null as made
from public.due_doses();

select results_eq(
  $$ select due, ends, made from listed where name = 'Medication B' order by due $$,
  $$ values ('05 08:00', '07 08:00', true), ('08 08:00', '10 08:00', false), ('11 08:00', '13 08:00', false) $$,
  'pending and upcoming Doses, each open for 48 hours');
select results_eq(
  $$ select due, ends from listed where name = 'Medication A' order by due limit 2 $$,
  $$ values ('05 08:00', '07 08:00'), ('05 20:00', '07 20:00') $$,
  'whenever the next Dose of the same Stock Item is due');
select results_eq(
  $$ select count(*)::int, max(due), max(ends) from listed where name = 'Medication A' $$,
  $$ values (15, '12 08:00', '14 08:00') $$,
  'for 7 days, the last one with its window too');
select is((select count(*)::int from listed where name = 'Medication C'), 0, 'As Needed medications have none');

select tests.answer((select dose_id from public.due_doses() where name = 'Medication B' and dose_id is not null), 'taken');
select is((select min(due) from listed where name = 'Medication B'), '08 08:00', 'an answered Dose leaves the list');

select public.archive_stock_item(current_setting('test.a')::uuid);
select is((select count(*)::int from listed where name = 'Medication A'), 0, 'so do an Archived item''s Doses');

-- spring forward: at 23:30 on 26 March, 7 days on is 00:30 on 3 April
select tests.at('2026-03-26 23:30+02');
select tests.make_schedule(tests.make_stock_item(name => 'Medication D'), times => '{00:15}');
select results_eq(
  $$ select max(due_at), max(window_ends_at) from public.due_doses() where name = 'Medication D' $$,
  $$ values ('2026-04-03 00:15+03'::timestamptz, '2026-04-05 00:15+03'::timestamptz) $$,
  'the 7 days are real days across a daylight-saving day');

select tests.as_stranger();
select is_empty('select * from listed', 'a stranger sees no Doses');
select tests.as_owner_aal1();
select throws_ok('select * from public.due_doses()', '42501', null, 'the list needs aal2');

select * from finish();
rollback;
