-- The per-minute job calls the sender Edge Function over pg_net when the
-- outbox has rows to send, and only when the sender is configured (so local
-- stacks and tests never call out). Requests are queued in
-- net.http_request_queue and only leave after commit; this file rolls back.
begin;
select plan(5);

create temporary view sender_calls as
select url, headers ->> 'Authorization' as auth_header
from net.http_request_queue;

select tests.at('2026-01-05 08:00 Asia/Jerusalem');
select tests.as_owner();
reset role;
select app.enqueue_push('00000000-0000-4000-8000-00000000000a', 'Medication A due', null, '/');

select app.tick();
select is_empty('select * from sender_calls', 'without sender config, tick does not call out');

insert into app.sender_config (url, auth_header)
values ('https://functions.example.com/send-outbox', 'Bearer example-anon-key');

select app.tick();
select results_eq(
  'select url, auth_header from sender_calls',
  $$ values ('https://functions.example.com/send-outbox', 'Bearer example-anon-key') $$,
  'with rows pending, tick calls the sender'
);

set local role service_role;
select count(*) from public.claim_outbox();
reset role;
select app.tick();
select is(
  (select count(*)::int from sender_calls),
  1,
  'with nothing pending, tick does not call the sender'
);

select tests.as_owner();
select public.send_test_notification();
reset role;
select is(
  (select count(*)::int from sender_calls),
  2,
  'Send test notification calls the sender at once'
);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relname = 'sender_config'
     and (has_table_privilege('authenticated', c.oid, 'select')
          or has_table_privilege('anon', c.oid, 'select'))),
  0,
  'the sender config is not readable by clients'
);

select * from finish();
rollback;
