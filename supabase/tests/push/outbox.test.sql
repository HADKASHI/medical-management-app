-- The outbox (ADR 0004): rows are enqueued in SQL, claimed by the sender Edge
-- Function, and their results recorded. A row that keeps failing becomes
-- permanently failed and shows in Delivery problems; sent rows are deleted 30
-- days after sending (privacy-security.md#outbox-and-logs).
begin;
select plan(23);

select tests.as_owner();
select tests.at('2026-01-05 08:00 Asia/Jerusalem');
select public.save_push_subscription(
  endpoint => 'https://push.example.com/device-a',
  p256dh => 'p256dh-a', auth => 'auth-a',
  app_origin => 'https://app.example.com', label => 'iPhone'
);

-- Send test notification ---------------------------------------------------------

select lives_ok(
  'select public.send_test_notification()',
  'the owner can send a test notification'
);

reset role;
select results_eq(
  $$ select kind::text, status::text, payload ->> 'title', payload ->> 'url' from public.outbox $$,
  $$ values ('push', 'pending', 'Test notification', '/settings') $$,
  'a test notification is a pending push row in the outbox'
);

-- Claiming -------------------------------------------------------------------------

select app.enqueue_push(
  '00000000-0000-4000-8000-00000000000a', 'Medication A due', null, '/due-doses'
);

set local role service_role;
select results_eq(
  $$ select count(*)::int, min(attempts), bool_and(jsonb_array_length(subscriptions) = 1)
     from public.claim_outbox() $$,
  $$ values (2, 1, true) $$,
  'claiming returns every pending row, counts the attempt and carries the owner''s subscriptions'
);

select is_empty(
  'select id from public.claim_outbox()',
  'claiming outbox rows is exclusive: claimed rows are not claimed again'
);

reset role;
select is(
  (select count(*)::int from public.outbox where status = 'sending'),
  2,
  'claimed rows are marked sending'
);

-- A claim the sender never reported on is claimable again after 5 minutes.
select tests.at('2026-01-05 08:06 Asia/Jerusalem');
set local role service_role;
select is(
  (select count(*)::int from public.claim_outbox()),
  2,
  'rows left sending for 5 minutes are claimed again'
);

-- Recording ------------------------------------------------------------------------

select public.record_outbox_result(
  outbox_id => (select id from public.outbox where payload ->> 'title' = 'Test notification'),
  delivered_subscription_ids => array[(select id from public.push_subscriptions)]
);
reset role;
select results_eq(
  $$ select status::text, sent_at, last_error from public.outbox
     where payload ->> 'title' = 'Test notification' $$,
  $$ values ('sent', '2026-01-05 08:06 Asia/Jerusalem'::timestamptz, null::text) $$,
  'a successful send marks the row sent'
);
select is(
  (select last_success_at from public.push_subscriptions),
  '2026-01-05 08:06 Asia/Jerusalem'::timestamptz,
  'a delivered subscription records its last success'
);

-- The other row fails every time.
set local role service_role;
select public.record_outbox_result(
  outbox_id => (select id from public.outbox where payload ->> 'title' = 'Medication A due'),
  error => 'push service returned 500'
);
reset role;
select results_eq(
  $$ select status::text, attempts, last_error, next_attempt_at from public.outbox
     where payload ->> 'title' = 'Medication A due' $$,
  $$ values ('pending', 2, 'push service returned 500',
             '2026-01-05 08:08 Asia/Jerusalem'::timestamptz) $$,
  'a failed attempt is retried later, with the error recorded'
);

set local role service_role;
select is_empty(
  'select id from public.claim_outbox()',
  'a row waiting to retry is not claimed before its next attempt'
);

select tests.at('2026-01-05 08:08 Asia/Jerusalem');
select public.record_outbox_result(c.id, error => 'timeout') from public.claim_outbox() c;
select tests.at('2026-01-05 08:12 Asia/Jerusalem');
select public.record_outbox_result(c.id, error => 'timeout') from public.claim_outbox() c;
select tests.at('2026-01-05 08:20 Asia/Jerusalem');
select public.record_outbox_result(c.id, error => 'timeout') from public.claim_outbox() c;
reset role;
select is(
  (select status::text from public.outbox where payload ->> 'title' = 'Medication A due'),
  'failed',
  'a failed row past its attempts is permanently failed'
);

set local role service_role;
select tests.at('2026-01-05 09:00 Asia/Jerusalem');
select is_empty('select id from public.claim_outbox()', 'a failed row is not claimed again');

select tests.as_owner();
select results_eq(
  'select count(*)::int, min(last_error) from public.delivery_problems',
  $$ values (1, 'timeout') $$,
  'a permanently failed row shows in Delivery problems'
);

select tests.as_stranger();
select is_empty('select * from public.delivery_problems', 'a stranger sees no Delivery problems');

select tests.as_owner();
select public.dismiss_delivery_problems();
reset role;
select results_eq(
  'select status::text from public.outbox',
  $$ values ('sent') $$,
  'dismissing Delivery problems deletes the failed rows'
);

-- 404/410: the subscription is gone ------------------------------------------------

select app.enqueue_push('00000000-0000-4000-8000-00000000000a', 'Medication B due', null, '/');
set local role service_role;
select public.record_outbox_result(c.id, gone_subscription_ids => array(
  select (s ->> 'id')::uuid from jsonb_array_elements(c.subscriptions) s
)) from public.claim_outbox() c;
reset role;
select is_empty('select id from public.push_subscriptions', 'a gone subscription is deleted');

-- Retention ------------------------------------------------------------------------

select tests.at('2026-02-04 08:05 Asia/Jerusalem');
select app.tick();
select is(
  (select count(*)::int from public.outbox where status = 'sent'),
  2,
  'sent rows are kept for 30 days'
);

select tests.at('2026-02-04 08:07 Asia/Jerusalem');
select app.tick();
select results_eq(
  'select payload ->> ''title'' from public.outbox',
  $$ values ('Medication B due') $$,
  'sent rows older than 30 days are deleted'
);

-- Only the sender may claim or record --------------------------------------------

select tests.as_owner();
select throws_ok(
  'select public.claim_outbox()', '42501', null, 'the owner cannot claim outbox rows'
);
select throws_ok(
  $$ select public.record_outbox_result(gen_random_uuid()) $$,
  '42501', null, 'the owner cannot record results'
);
select throws_ok(
  $$ insert into public.outbox (kind, payload) values ('push', '{}') $$,
  '42501', null, 'the owner cannot write the outbox directly'
);
select throws_ok(
  $$ delete from public.outbox $$,
  '42501', null, 'the owner cannot delete outbox rows directly'
);

select tests.as_owner_aal1();
select throws_ok(
  'select public.send_test_notification()', '42501', null,
  'a session without TOTP cannot send a test notification'
);

select * from finish();
rollback;
