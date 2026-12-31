-- Sending Dose Reminders (stack.md#push): only the owner's newest one is ever
-- sent, only while one of its Doses is still waiting, and only until its next
-- repeat. "Delivery problems" shows at most one that didn't get through, until
-- a later one does. The test plays the sender: it claims rows and reports them.
begin;
select plan(19);

select tests.as_owner();

-- A Stock Item with a single Dose, due at the given time.
create function pg_temp.make_dose(name text, due_at timestamptz) returns void
language plpgsql as $$
declare
  due_local timestamp := due_at at time zone 'Asia/Jerusalem';
begin
  perform tests.at(due_at - interval '1 day');
  perform tests.make_schedule(tests.make_stock_item(name => make_dose.name),
    times => array[to_char(due_local, 'HH24:MI')],
    pattern => 'every_n_days', interval_days => 365, effective_from => due_local::date);
end;
$$;

create function pg_temp.dose_id(name text) returns uuid
language sql as $$
  select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
  where i.name = dose_id.name;
$$;

-- The sender claims what is due at a time: the titles it would send.
create function pg_temp.claim_at(at timestamptz) returns text[]
language plpgsql as $$
declare
  titles text[];
begin
  perform tests.at(at);
  reset role;
  set local role service_role;
  select array_agg(c.payload ->> 'title' order by c.payload ->> 'title') into titles
  from public.claim_outbox() c;
  perform tests.as_owner();
  return titles;
end;
$$;

-- The sender reports the claimed row with this title. No error: delivered.
create function pg_temp.report(title text, error text default null) returns void
language plpgsql as $$
begin
  reset role;
  set local role service_role;
  perform public.record_outbox_result(o.id, error => report.error)
  from public.outbox o
  where o.status = 'sending' and o.payload ->> 'title' = report.title;
  perform tests.as_owner();
end;
$$;

create function pg_temp.problems() returns integer
language sql as $$ select count(*)::int from public.delivery_problems $$;

-- On the phone ------------------------------------------------------------------------

select pg_temp.make_dose('Medication A', '2026-01-05 08:00+02');
select tests.tick_at('2026-01-05 08:00:02+02');

select results_eq(
  $$ select payload ->> 'tag', (payload ->> 'expires_at')::timestamptz from public.outbox $$,
  $$ values ('dose-reminder', '2026-01-05 08:09+02'::timestamptz) $$,
  'a Dose Reminder has the shared tag, and expires before the next repeat'
);

-- Replaced by a newer one -------------------------------------------------------------

-- Not even claimed: the 08:00 push is still pending when Medication B is due.
select pg_temp.make_dose('Medication B', '2026-01-05 08:05+02');
select tests.tick_at('2026-01-05 08:05+02');
select public.send_test_notification();

select is(
  pg_temp.claim_at('2026-01-05 08:05+02'),
  '{"Medication A, Medication B due","Test notification"}',
  'a pending Dose Reminder is not sent once a newer one exists'
);
select is(pg_temp.problems(), 0, 'one replaced before any attempt failed is no Delivery problem');
select pg_temp.report('Medication A, Medication B due');
select pg_temp.report('Test notification');

-- In flight when the newer one is made, and only then reported.
select pg_temp.make_dose('Medication C', '2026-01-06 08:00+02');
select pg_temp.make_dose('Medication D', '2026-01-06 08:03+02');
select tests.tick_at('2026-01-06 08:00+02');
select pg_temp.claim_at('2026-01-06 08:00+02');
select tests.tick_at('2026-01-06 08:03+02');
select is(
  pg_temp.claim_at('2026-01-06 08:03+02'),
  '{"Medication C, Medication D due"}',
  'the newer Dose Reminder is sent while the older one is in flight'
);
select pg_temp.report('Medication C, Medication D due');
select pg_temp.report('Medication C due', error => 'timeout');

select is(
  pg_temp.claim_at('2026-01-06 08:08+02'),
  null,
  'a Dose Reminder that fails after a newer one was made is not retried'
);
select is(pg_temp.problems(), 0, 'nor a Delivery problem, as the newer one was delivered');

-- Never reported: it would be reclaimed after 5 minutes.
select pg_temp.make_dose('Medication E', '2026-01-07 08:00+02');
select pg_temp.make_dose('Medication F', '2026-01-07 08:03+02');
select tests.tick_at('2026-01-07 08:00+02');
select pg_temp.claim_at('2026-01-07 08:00+02');
select tests.tick_at('2026-01-07 08:03+02');
select pg_temp.claim_at('2026-01-07 08:03+02');
select pg_temp.report('Medication E, Medication F due');

select is(
  pg_temp.claim_at('2026-01-07 08:06+02'),
  null,
  'a Dose Reminder the sender never reported on is not claimed again once a newer one exists'
);

-- Delivery problems -------------------------------------------------------------------

-- Every attempt fails, from 08:00 on.
create function pg_temp.fail_from(first timestamptz, last timestamptz) returns void
language plpgsql as $$
declare
  minute timestamptz;
begin
  for minute in select generate_series(first, last, interval '1 minute') loop
    perform tests.tick_at(minute);
    perform pg_temp.claim_at(minute);
    perform pg_temp.report('Medication G due', error => 'push service returned 500');
  end loop;
end;
$$;

select pg_temp.make_dose('Medication G', '2026-01-08 08:00+02');
select pg_temp.fail_from('2026-01-08 08:00+02', '2026-01-08 08:08+02');
select is(pg_temp.problems(), 0, 'a Dose Reminder still being retried is no Delivery problem');
select pg_temp.fail_from('2026-01-08 08:09+02', '2026-01-08 08:10+02');
select is(pg_temp.problems(), 1, 'one that failed until its repeat is a Delivery problem');
select pg_temp.fail_from('2026-01-08 08:11+02', '2026-01-08 08:49+02');
select is(pg_temp.problems(), 1, 'an owner has at most one failed Dose Reminder');

select tests.tick_at('2026-01-08 08:50+02');
select pg_temp.claim_at('2026-01-08 08:50+02');
select pg_temp.report('Medication G due');
select is(pg_temp.problems(), 0, 'it is gone once a later Dose Reminder is delivered');

-- The last repeat has no newer one after it.
select pg_temp.fail_from('2026-01-08 08:51+02', '2026-01-08 11:20+02');
select is(pg_temp.problems(), 1, 'the last repeat failing is a Delivery problem too');
select public.dismiss_delivery_problems();

-- Nothing left to remind --------------------------------------------------------------

select pg_temp.make_dose('Medication H', '2026-01-09 08:00+02');
select pg_temp.make_dose('Medication I', '2026-01-09 08:00+02');
select tests.tick_at('2026-01-09 08:00+02');
select tests.answer(pg_temp.dose_id('Medication H'), 'taken');
select is(
  pg_temp.claim_at('2026-01-09 08:00+02'),
  '{"Medication H, Medication I due"}',
  'a Dose Reminder is sent while one of its Doses is waiting'
);
select pg_temp.report('Medication H, Medication I due', error => 'timeout');
select public.snooze_dose(pg_temp.dose_id('Medication I'));
select is(
  pg_temp.claim_at('2026-01-09 08:01+02'),
  null,
  'it is not retried once every Dose is answered or snoozed'
);

select tests.answer(pg_temp.dose_id('Medication I'), 'taken');

select pg_temp.make_dose('Medication J', '2026-01-10 08:00+02');
select tests.tick_at('2026-01-10 08:00+02');
select tests.answer(pg_temp.dose_id('Medication J'), 'taken');
select is(
  pg_temp.claim_at('2026-01-10 08:00+02'),
  null,
  'a Dose answered before the sender comes is not reminded'
);

select pg_temp.make_dose('Medication K', '2026-01-11 08:00+02');
select tests.tick_at('2026-01-11 08:00+02');
select public.archive_stock_item((select id from public.stock_items where name = 'Medication K'));
select is(
  pg_temp.claim_at('2026-01-11 08:00+02'),
  null,
  'a Dose of an archived Stock Item is not reminded'
);
select is(pg_temp.problems(), 0, 'dropping a Dose Reminder nobody needs is no Delivery problem');

-- Expired -----------------------------------------------------------------------------

select pg_temp.make_dose('Medication L', '2026-01-12 08:00+02');
select tests.tick_at('2026-01-12 08:00+02');
select is(
  pg_temp.claim_at('2026-01-12 08:09+02'),
  null,
  'an expired Dose Reminder is not sent'
);

-- Each owner on their own -------------------------------------------------------------

select pg_temp.make_dose('Medication M', '2026-01-13 08:00+02');
select tests.as_stranger();
select pg_temp.make_dose('Medication X', '2026-01-13 08:01+02');
select tests.tick_at('2026-01-13 08:00+02');
select tests.tick_at('2026-01-13 08:01+02');
select is(
  pg_temp.claim_at('2026-01-13 08:01+02'),
  '{"Medication M due","Medication X due"}',
  'another owner''s newer Dose Reminder replaces nothing'
);

select * from finish();
rollback;
