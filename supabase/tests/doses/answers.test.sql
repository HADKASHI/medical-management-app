-- answer_dose(): the owner's Taken or Skip for a Dose, or an As Needed log,
-- applied by the moment they tapped (docs/spec/data-model.md#answers).
begin;
select plan(49);

select tests.as_owner();
select tests.at('2026-01-05 07:00 Asia/Jerusalem');
select set_config('test.item', tests.make_stock_item(quantity => 30)::text, true);
select set_config('test.schedule',
  tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00,20:00}')::text, true);

-- Answers the 08:00 or 20:00 Dose of a day; ids are numbered so a repeat is explicit.
create function pg_temp.answer(
  n int, status public.dose_status, tapped text, due text default '2026-01-05 08:00'
) returns jsonb language sql as $$
  select public.answer_dose(
    answer_id => ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
    status => answer.status,
    tapped_at => (tapped || ' Asia/Jerusalem')::timestamptz,
    dose_schedule_id => current_setting('test.schedule')::uuid,
    due_at => (due || ' Asia/Jerusalem')::timestamptz
  );
$$;
create function pg_temp.quantity() returns numeric language sql as $$
  select quantity from public.stock_items where id = current_setting('test.item')::uuid;
$$;
create function pg_temp.dose(due text default '2026-01-05 08:00')
returns table (status text, taken text) language sql as $$
  select d.status::text, to_char(d.taken_at at time zone 'Asia/Jerusalem', 'HH24:MI')
  from public.doses d where d.due_at = (due || ' Asia/Jerusalem')::timestamptz
    and d.stock_item_id = current_setting('test.item')::uuid;
$$;

-- taken at 08:02, sent at 10:00
select tests.tick_at('2026-01-05 10:00 Asia/Jerusalem');
select is(pg_temp.answer(1, 'taken', '2026-01-05 08:02') ->> 'outcome', 'saved',
  'a Taken sent later is saved');
select results_eq('select * from pg_temp.dose()', $$ values ('taken', '08:02') $$,
  'the taken time is the tap time, not the arrival time');
select is(pg_temp.quantity(), 29::numeric, 'and stock drops by the Dose''s amount');
select is(pg_temp.answer(1, 'taken', '2026-01-05 08:02') ->> 'outcome' || pg_temp.quantity(), 'saved29',
  'sending the same Answer again changes nothing');

-- first tap wins, whichever arrives first
select tests.tick_at('2026-01-05 20:30 Asia/Jerusalem');
select is(pg_temp.answer(2, 'skipped', '2026-01-05 20:10', '2026-01-05 20:00') ->> 'outcome', 'saved',
  'another device''s Skip is saved');
select is(
  pg_temp.answer(3, 'taken', '2026-01-05 20:05', '2026-01-05 20:00'),
  jsonb_build_object('outcome', 'replaced_other', 'other_status', 'skipped',
    'other_answered_at', '2026-01-05 20:10 Asia/Jerusalem'::timestamptz),
  'an earlier Taken that arrives later replaces it, and says so');
select results_eq($$ select * from pg_temp.dose('2026-01-05 20:00') $$, $$ values ('taken', '20:05') $$,
  'the Dose is taken at the earlier tap');
select is(pg_temp.quantity(), 28::numeric, 'and stock drops');
select is(
  pg_temp.answer(4, 'skipped', '2026-01-05 20:20', '2026-01-05 20:00'),
  jsonb_build_object('outcome', 'kept_other', 'other_status', 'taken',
    'other_answered_at', '2026-01-05 20:05 Asia/Jerusalem'::timestamptz),
  'a later Skip is not saved, and says what was kept');
select is(pg_temp.quantity(), 28::numeric, 'which leaves stock alone');
select is(
  pg_temp.answer(3, 'taken', '2026-01-05 20:05', '2026-01-05 20:00') ->> 'outcome', 'replaced_other',
  'a repeated Answer returns its first result');

select is(pg_temp.answer(5, 'taken', '2026-01-05 20:15', '2026-01-05 20:00'), '{"outcome": "saved"}'::jsonb,
  'Taken on two devices is not a conflict');
select results_eq($$ select * from pg_temp.dose('2026-01-05 20:00') $$, $$ values ('taken', '20:05') $$,
  'the earlier tap time stays');
select is(pg_temp.answer(6, 'taken', '2026-01-05 20:01', '2026-01-05 20:00'), '{"outcome": "saved"}'::jsonb,
  'an even earlier Taken is saved');
select results_eq($$ select * from pg_temp.dose('2026-01-05 20:00') $$, $$ values ('taken', '20:01') $$,
  'its tap time replaces the later one');
select is(pg_temp.quantity(), 28::numeric, 'and stock has dropped once');
select is(pg_temp.answer(7, 'skipped', '2026-01-05 20:00', '2026-01-05 20:00') ->> 'outcome', 'replaced_other',
  'an earlier Skip replaces a Taken');
select is(pg_temp.quantity(), 29::numeric, 'and gives the Units back');

-- missed while the Answer waited: 6 Jan 08:00 is missed at 08:00 on 8 Jan
select tests.tick_at('2026-01-06 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-06 20:00 Asia/Jerusalem');
select tests.tick_at('2026-01-08 08:00 Asia/Jerusalem');
select is((select status from pg_temp.dose('2026-01-06 08:00')), 'missed', 'the Dose was missed meanwhile');
select is(pg_temp.answer(10, 'skipped', '2026-01-08 07:59', '2026-01-06 08:00') ->> 'outcome', 'saved',
  'a Skip tapped within the Confirmation Window is saved');
select is((select status from pg_temp.dose('2026-01-06 08:00')), 'skipped', 'and replaces missed');
select tests.tick_at('2026-01-08 20:00 Asia/Jerusalem');
select tests.tick_at('2026-01-08 21:00 Asia/Jerusalem');
select is(
  pg_temp.answer(11, 'skipped', '2026-01-08 20:00', '2026-01-06 20:00'),
  '{"outcome": "refused", "reason": "window_ended"}'::jsonb,
  'a Skip tapped after the window is refused');
select is((select status from pg_temp.dose('2026-01-06 20:00')), 'missed', 'and the Dose stays missed');
select is(pg_temp.answer(12, 'taken', '2026-01-08 20:30', '2026-01-06 20:00') ->> 'outcome', 'saved',
  'a Taken tapped after the window is a late fix');

-- a Stock Count later than the tap already includes the Dose
select tests.tick_at('2026-01-09 08:00 Asia/Jerusalem');
select tests.at('2026-01-09 09:30 Asia/Jerusalem');
select public.record_stock_count(current_setting('test.item')::uuid, 20);
select tests.at('2026-01-09 10:00 Asia/Jerusalem');
select is(
  pg_temp.answer(20, 'taken', '2026-01-09 08:05', '2026-01-09 08:00'),
  jsonb_build_object('outcome', 'saved', 'stock_counted_at', '2026-01-09 09:30 Asia/Jerusalem'::timestamptz),
  'a Dose taken before a later Stock Count says stock was not reduced');
select is(pg_temp.quantity(), 20::numeric, 'and stock stays as counted');
select is(pg_temp.answer(21, 'skipped', '2026-01-09 08:01', '2026-01-09 08:00') ->> 'outcome', 'replaced_other',
  'an earlier Skip replaces that Taken');
select is(pg_temp.quantity(), 20::numeric, 'and gives nothing back, as nothing was subtracted');

-- the device's clock and list can be off
select is(pg_temp.answer(30, 'taken', '2026-01-09 20:00', '2026-01-09 20:00'), '{"outcome": "not_due"}'::jsonb,
  'an Answer to a Dose not due yet by the server''s clock is to be sent again later');
select tests.at('2026-01-09 20:01 Asia/Jerusalem');
select is(pg_temp.answer(30, 'taken', '2026-01-09 20:30', '2026-01-09 20:00') ->> 'outcome', 'saved',
  'once due it is saved, even if the per-minute job has not made the Dose yet');
select results_eq($$ select * from pg_temp.dose('2026-01-09 20:00') $$, $$ values ('taken', '20:01') $$,
  'a tap time in the future becomes the server''s time');
select is(
  pg_temp.answer(31, 'taken', '2026-01-09 13:00', '2026-01-09 13:00'),
  '{"outcome": "refused", "reason": "no_dose"}'::jsonb,
  'an Answer to a Dose the schedule does not have is refused');
select throws_ok($$ select pg_temp.answer(32, 'missed', '2026-01-09 20:01') $$, '22023', null,
  'an Answer is taken or skipped');

-- archiving answers pending Doses as skipped at that moment
select tests.tick_at('2026-01-10 08:00 Asia/Jerusalem');
select tests.at('2026-01-10 09:00 Asia/Jerusalem');
select public.archive_stock_item(current_setting('test.item')::uuid);
select tests.at('2026-01-10 10:00 Asia/Jerusalem');
select is(pg_temp.answer(40, 'taken', '2026-01-10 09:30', '2026-01-10 08:00') ->> 'outcome', 'kept_other',
  'a Taken tapped after archiving is not saved');
select is(pg_temp.answer(41, 'taken', '2026-01-10 08:30', '2026-01-10 08:00') ->> 'outcome', 'replaced_other',
  'a Taken tapped before archiving is');

-- As Needed: 10 of Medication B, As Needed since 10 Jan
select set_config('test.b', tests.make_stock_item(name => 'Medication B', quantity => 10)::text, true);
select tests.make_schedule(current_setting('test.b')::uuid, times => '{}', pattern => 'as_needed');
create function pg_temp.log(n int, tapped text, item text default 'test.b', amount numeric default 2)
returns jsonb language sql as $$
  select public.answer_as_needed_dose(
    answer_id => ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
    stock_item_id => current_setting(item)::uuid,
    amount => log.amount,
    tapped_at => (tapped || ' Asia/Jerusalem')::timestamptz
  );
$$;
select is(pg_temp.log(50, '2026-01-10 09:45'), '{"outcome": "saved"}'::jsonb, 'an As Needed Dose is saved');
select is(pg_temp.log(50, '2026-01-10 09:45'), '{"outcome": "saved"}'::jsonb, 'sending it again gives the same result');
select results_eq(
  $$ select id, status::text, amount, taken_at, answered_at from public.doses
     where stock_item_id = current_setting('test.b')::uuid $$,
  $$ values ('00000000-0000-4000-8000-000000000050'::uuid, 'taken', 2::numeric,
             '2026-01-10 09:45+02'::timestamptz, '2026-01-10 09:45+02'::timestamptz) $$,
  'and logs one Dose, at the tap time');
select is((select quantity from public.stock_items where id = current_setting('test.b')::uuid), 8::numeric,
  'subtracted once');
select is(pg_temp.log(51, '2026-01-09 09:45') ->> 'reason', 'not_as_needed',
  'it is refused for a day the medication was not As Needed');
select throws_ok($$ select pg_temp.log(52, '2026-01-10 09:45', amount => 0) $$, '22023', null,
  'its amount is positive');
select public.record_stock_count(current_setting('test.b')::uuid, 5);
select ok(pg_temp.log(53, '2026-01-10 09:50') ? 'stock_counted_at', 'a later Stock Count covers it too');
select is((select quantity from public.stock_items where id = current_setting('test.b')::uuid), 5::numeric,
  'so stock stays as counted');
select public.archive_stock_item(current_setting('test.b')::uuid);
select tests.at('2026-01-10 11:00 Asia/Jerusalem');
select is(pg_temp.log(54, '2026-01-10 10:30') ->> 'reason', 'archived', 'it is refused once the item is Archived');
select is(pg_temp.log(55, '2026-01-10 09:55') ->> 'outcome', 'saved', 'but saved if it was tapped before that');

-- only the owner, with aal2
select tests.as_stranger();
select is(pg_temp.answer(60, 'taken', '2026-01-10 08:30', '2026-01-10 08:00') ->> 'reason', 'no_dose',
  'a stranger''s Answer finds no Dose');
select is(pg_temp.log(61, '2026-01-10 09:45') ->> 'reason', 'no_dose', 'nor a Stock Item');
select tests.as_owner_aal1();
select throws_ok($$ select pg_temp.answer(62, 'taken', '2026-01-10 08:30', '2026-01-10 08:00') $$, '42501', null,
  'an Answer needs aal2');
select throws_ok($$ select pg_temp.log(63, '2026-01-10 09:45') $$, '42501', null, 'and so does an As Needed log');

select * from finish();
rollback;
