-- app.daily_alert_time() is internal: only the per-minute job reads it. No
-- client role may call it; the Daily Alert Time push still uses it.
begin;
select plan(4);

select ok(
  not has_function_privilege('authenticated', 'app.daily_alert_time(uuid)', 'execute'),
  'authenticated cannot execute app.daily_alert_time'
);
select ok(
  not has_function_privilege('anon', 'app.daily_alert_time(uuid)', 'execute'),
  'anon cannot execute app.daily_alert_time'
);

select tests.as_owner();
select throws_ok(
  $$ select app.daily_alert_time('00000000-0000-4000-8000-00000000000a') $$,
  '42501', null,
  'the owner''s session cannot call it'
);

-- The Daily Alert Time push still reads the saved time.
select tests.at('2026-03-01 08:00 Asia/Jerusalem');
insert into public.settings (daily_alert_time) values ('18:30');
select tests.make_stock_item(quantity => 0);
select tests.tick_at('2026-03-01 18:29 Asia/Jerusalem');
select tests.tick_at('2026-03-01 18:30 Asia/Jerusalem');
reset role;
select results_eq(
  $$ select payload ->> 'title', created_at from public.outbox where kind = 'push' $$,
  $$ values ('1 item low', '2026-03-01 18:30 Asia/Jerusalem'::timestamptz) $$,
  'the Daily Alert Time push still fires at the owner''s saved time'
);

select * from finish();
rollback;
