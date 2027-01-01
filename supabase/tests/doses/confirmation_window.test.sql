-- The Confirmation Window: app.tick() marks a medication's pending Dose missed 48
-- hours after its due_at, whatever else is due meanwhile. A supply's is in
-- automatically_taken.test.sql.
begin;
select plan(12);

select tests.as_owner();

-- a Dose pending 48 h becomes missed (every third day: one Dose only)
select tests.at('2026-01-04 12:00 Asia/Jerusalem');
select set_config('test.item', tests.make_stock_item(name => 'Medication A', quantity => 10)::text, true);
select tests.make_schedule(current_setting('test.item')::uuid, times => '{08:00}',
  pattern => 'every_n_days', interval_days => 3, effective_from => '2026-01-05');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-07 07:59 Asia/Jerusalem');

select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.item')::uuid $$,
  $$ values ('pending') $$,
  'a Dose is still pending just under 48 h after it was due'
);

select tests.tick_at('2026-01-07 08:00 Asia/Jerusalem');

select results_eq(
  $$ select status::text, status_changed_at from public.doses
     where stock_item_id = current_setting('test.item')::uuid $$,
  $$ values ('missed', '2026-01-07 08:00+02'::timestamptz) $$,
  'a Dose pending 48 h becomes missed'
);

-- becoming missed does not change quantity
select results_eq(
  $$ select quantity from public.stock_items where id = current_setting('test.item')::uuid $$,
  $$ values (10::numeric) $$,
  'becoming missed does not change quantity'
);

-- the next Dose of the same item doesn't end the window: each has its own
select tests.at('2026-01-04 12:00 Asia/Jerusalem');
select set_config('test.twice', tests.make_stock_item(name => 'Medication B')::text, true);
select tests.make_schedule(current_setting('test.twice')::uuid, times => '{08:00,20:00}',
  effective_from => '2026-01-05');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-05 20:00 Asia/Jerusalem');
select tests.tick_at('2026-01-06 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-06 20:00 Asia/Jerusalem');
select tests.tick_at('2026-01-07 07:59 Asia/Jerusalem');

select results_eq(
  $$ select status::text from public.doses
     where stock_item_id = current_setting('test.twice')::uuid order by due_at $$,
  $$ values ('pending'), ('pending'), ('pending'), ('pending') $$,
  'the next Dose of the same item coming due does not end the window'
);

select tests.tick_at('2026-01-07 08:00 Asia/Jerusalem');

select results_eq(
  $$ select due_at, status::text from public.doses
     where stock_item_id = current_setting('test.twice')::uuid order by due_at $$,
  $$ values ('2026-01-05 08:00+02'::timestamptz, 'missed'),
            ('2026-01-05 20:00+02'::timestamptz, 'pending'),
            ('2026-01-06 08:00+02'::timestamptz, 'pending'),
            ('2026-01-06 20:00+02'::timestamptz, 'pending'),
            ('2026-01-07 08:00+02'::timestamptz, 'pending') $$,
  'each of them becomes missed 48 h after its own due time'
);

-- a missed Dose changed to taken reduces quantity
select tests.at('2026-01-07 09:00 Asia/Jerusalem');
select tests.answer(id, 'taken') from public.doses where stock_item_id = current_setting('test.item')::uuid;
select results_eq(
  $$ select status::text, taken_at from public.doses
     where stock_item_id = current_setting('test.item')::uuid $$,
  $$ values ('taken', '2026-01-07 09:00+02'::timestamptz) $$,
  'a missed Dose can still be changed to taken'
);
select results_eq(
  $$ select quantity from public.stock_items where id = current_setting('test.item')::uuid $$,
  $$ values (9::numeric) $$,
  'a missed Dose changed to taken reduces quantity'
);

-- a Dose the earlier, shorter window already marked missed stays missed
select tests.at('2026-01-04 12:00 Asia/Jerusalem');
select set_config('test.earlier', tests.make_stock_item(name => 'Medication C')::text, true);
select tests.make_schedule(current_setting('test.earlier')::uuid, times => '{08:00}',
  pattern => 'every_n_days', interval_days => 3, effective_from => '2026-01-05');
select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
reset role;
update public.doses set status = 'missed' where stock_item_id = current_setting('test.earlier')::uuid;
select tests.as_owner();
select tests.tick_at('2026-01-06 09:00 Asia/Jerusalem');
select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.earlier')::uuid $$,
  $$ values ('missed') $$,
  'a Dose already missed stays missed, even inside its 48 hours'
);

-- Daylight-saving days in Asia/Jerusalem (2026): spring forward Fri 27 March
-- 02:00 -> 03:00 (a 23-hour day), fall back Sun 25 October 02:00 -> 01:00
-- (a 25-hour day). The 48 hours are real hours, not two calendar days.

-- spring forward: 48 h after 12:00 is 13:00 summer time two days later
select tests.at('2026-03-25 12:00 Asia/Jerusalem');
select set_config('test.spring', tests.make_stock_item(name => 'Medication S')::text, true);
select tests.make_schedule(current_setting('test.spring')::uuid, times => '{12:00}',
  pattern => 'every_n_days', interval_days => 3, effective_from => '2026-03-26');
select tests.tick_at('2026-03-26 12:00+02');
select tests.tick_at('2026-03-28 12:59+03');

select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.spring')::uuid $$,
  $$ values ('pending') $$,
  'spring forward: a Dose is still pending 47 h 59 min after it was due'
);

select tests.tick_at('2026-03-28 13:00+03');

select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.spring')::uuid $$,
  $$ values ('missed') $$,
  'spring forward: a Dose becomes missed 48 h after it was due'
);

-- fall back: 48 h after 08:00 is 07:00 winter time two days later
select tests.at('2026-10-23 12:00 Asia/Jerusalem');
select set_config('test.fall', tests.make_stock_item(name => 'Medication F')::text, true);
select tests.make_schedule(current_setting('test.fall')::uuid, times => '{08:00}',
  pattern => 'every_n_days', interval_days => 3, effective_from => '2026-10-24');
select tests.tick_at('2026-10-24 08:00+03');
select tests.tick_at('2026-10-26 06:59+02');

select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.fall')::uuid $$,
  $$ values ('pending') $$,
  'fall back: a Dose is still pending 47 h 59 min after it was due'
);

select tests.tick_at('2026-10-26 07:00+02');

select results_eq(
  $$ select status::text from public.doses where stock_item_id = current_setting('test.fall')::uuid $$,
  $$ values ('missed') $$,
  'fall back: a Dose becomes missed 48 h after it was due'
);

select * from finish();
rollback;
