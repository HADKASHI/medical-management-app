-- Push subscriptions: one row per device, written only through RPCs. Signing
-- out removes this device's row; Sign out everywhere removes all of them
-- (privacy-security.md#sign-out).
begin;
select plan(9);

select tests.as_owner();
select tests.at('2026-01-05 08:00 Asia/Jerusalem');
select public.save_push_subscription(
  endpoint => 'https://push.example.com/device-a',
  p256dh => 'p256dh-a', auth => 'auth-a',
  app_origin => 'https://app.example.com', label => 'iPhone'
);
select public.save_push_subscription(
  endpoint => 'https://push.example.com/device-b',
  p256dh => 'p256dh-b', auth => 'auth-b',
  app_origin => 'https://app.example.com', label => 'Desktop'
);
-- Saving the same endpoint again (new keys) updates that device's row.
select public.save_push_subscription(
  endpoint => 'https://push.example.com/device-a',
  p256dh => 'p256dh-a2', auth => 'auth-a2',
  app_origin => 'https://app.example.com', label => 'iPhone'
);

select results_eq(
  'select endpoint, p256dh, label from public.push_subscriptions order by endpoint',
  $$ values ('https://push.example.com/device-a', 'p256dh-a2', 'iPhone'),
            ('https://push.example.com/device-b', 'p256dh-b', 'Desktop') $$,
  'subscribing saves one row per device'
);

select throws_ok(
  $$ select public.save_push_subscription('https://push.example.com/x', 'k', 'a',
       'javascript:alert(1)', null) $$,
  '22023', null, 'the app origin must be an http(s) origin'
);

select throws_ok(
  $$ insert into public.push_subscriptions (endpoint, p256dh, auth, app_origin)
     values ('https://push.example.com/x', 'k', 'a', 'https://app.example.com') $$,
  '42501', null, 'the owner cannot write push_subscriptions directly'
);

select tests.as_stranger();
select public.save_push_subscription(
  endpoint => 'https://push.example.com/stranger',
  p256dh => 'p256dh-s', auth => 'auth-s',
  app_origin => 'https://app.example.com', label => null
);
select public.remove_all_push_subscriptions();
select public.save_push_subscription(
  endpoint => 'https://push.example.com/stranger',
  p256dh => 'p256dh-s', auth => 'auth-s',
  app_origin => 'https://app.example.com', label => null
);
select tests.as_owner();
select is(
  (select count(*)::int from public.push_subscriptions),
  2,
  'another user''s sign-out leaves the owner''s subscriptions alone'
);

select public.remove_push_subscription('https://push.example.com/device-b');
select results_eq(
  'select endpoint from public.push_subscriptions',
  $$ values ('https://push.example.com/device-a') $$,
  'sign-out deletes this device''s push_subscriptions row'
);

select public.save_push_subscription(
  endpoint => 'https://push.example.com/device-b',
  p256dh => 'p256dh-b', auth => 'auth-b',
  app_origin => 'https://app.example.com', label => 'Desktop'
);
select public.remove_all_push_subscriptions();
select is_empty(
  'select id from public.push_subscriptions',
  'Sign out everywhere deletes all push_subscriptions rows'
);

reset role;
select is(
  (select count(*)::int from public.push_subscriptions),
  1,
  'Sign out everywhere leaves other users'' rows'
);

select tests.as_owner_aal1();
select throws_ok(
  $$ select public.remove_all_push_subscriptions() $$,
  '42501', null, 'a session without TOTP cannot change push subscriptions'
);

select tests.as_anon();
select throws_ok(
  $$ select public.send_test_notification() $$,
  '42501', null, 'anon cannot send a test notification'
);

select * from finish();
rollback;
