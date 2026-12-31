-- Dose Reminders (alert-rules.md#dose-reminder): one push per minute of due
-- Doses, one re-send 30 minutes later while any is still pending, a 30-minute
-- repeatable Snooze that replaces the re-send, and nothing after the
-- Confirmation Window ends.
begin;
select plan(16);

select tests.as_owner();

-- The pushes in the outbox, oldest first: what the lock screen shows.
create temporary view pushes as
select o.payload ->> 'title' as title, o.payload ->> 'body' as body, o.created_at
from public.outbox o
where o.kind = 'push'
order by o.created_at, o.payload ->> 'title';

grant select on pushes to authenticated;

-- Doses due in the same minute share one push -----------------------------------

select tests.at('2026-01-04 12:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication B'), times => '{08:00}',
  pattern => 'weekdays', weekdays => '{1}');  -- Mondays
select tests.make_schedule(tests.make_stock_item(name => 'Medication A'), times => '{08:00}',
  pattern => 'weekdays', weekdays => '{1}');  -- Mondays
select tests.make_schedule(tests.make_stock_item(name => 'Medication C'), times => '{08:01}',
  pattern => 'weekdays', weekdays => '{1}');  -- Mondays

select tests.tick_at('2026-01-05 07:59 Asia/Jerusalem');
select is_empty('select * from pushes', 'no push before the Doses are due');

select tests.tick_at('2026-01-05 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-05 08:01 Asia/Jerusalem');
select tests.tick_at('2026-01-05 08:02 Asia/Jerusalem');

select results_eq(
  'select title from pushes',
  $$ values ('Medication A, Medication B due'), ('Medication C due') $$,
  'Doses due in the same minute share one push'
);

-- Push text holds names only, no strength or amount -----------------------------

select is_empty(
  $$ select * from pushes where body is not null or title ~ '[0-9]' $$,
  'push text holds names only, no strength or amount'
);

-- The push opens Due Doses for that push ---------------------------------------

select results_eq(
  $$ select count(*)::int from public.outbox o
     where o.payload ->> 'url' ~ '^/due-doses\?reminder=[0-9a-f-]{36}$' $$,
  $$ values (2) $$,
  'each push opens Due Doses for its own Doses'
);

select results_eq(
  $$ select array_agg(i.name order by i.name)
     from public.dose_reminder_doses rd
     join public.doses d on d.id = rd.dose_id
     join public.stock_items i on i.id = d.stock_item_id
     where 'reminder=' || rd.dose_reminder_id =
       (select split_part(o.payload ->> 'url', '?', 2) from public.outbox o
        where o.payload ->> 'title' = 'Medication A, Medication B due') $$,
  $$ values (array['Medication A', 'Medication B']) $$,
  'the push records which Doses it is about'
);

-- A Dose still pending 30 min later gets exactly one re-send --------------------

select tests.answer(
  (select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
   where i.name = 'Medication B'),
  'taken'
);

select tests.tick_at('2026-01-05 08:29 Asia/Jerusalem');
select is((select count(*)::int from pushes), 2, 'no re-send before 30 minutes');

select tests.tick_at('2026-01-05 08:30 Asia/Jerusalem');
select tests.tick_at('2026-01-05 08:31 Asia/Jerusalem');
select tests.tick_at('2026-01-05 09:30 Asia/Jerusalem');

select results_eq(
  $$ select title from pushes where created_at > '2026-01-05 08:02 Asia/Jerusalem' $$,
  $$ values ('Medication A due'), ('Medication C due') $$,
  'a Dose still pending 30 min later gets exactly one re-send, naming only the pending Doses'
);

-- Snooze replaces the re-send with a push 30 min after the snooze ---------------

select tests.at('2026-01-05 12:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication D'), times => '{14:00}',
  pattern => 'weekdays', weekdays => '{1}');
select tests.tick_at('2026-01-05 14:00 Asia/Jerusalem');
select tests.at('2026-01-05 14:10:30 Asia/Jerusalem');
select public.snooze_dose(
  (select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
   where i.name = 'Medication D')
);

select tests.tick_at('2026-01-05 14:30 Asia/Jerusalem');
select tests.tick_at('2026-01-05 14:39 Asia/Jerusalem');
select is(
  (select count(*)::int from pushes where title = 'Medication D due'),
  1,
  'Snooze replaces the re-send'
);

select tests.tick_at('2026-01-05 14:40 Asia/Jerusalem');
select is(
  (select count(*)::int from pushes where title = 'Medication D due'),
  2,
  'Snooze sends a push 30 min after the snooze'
);

-- Snooze is repeatable
select tests.at('2026-01-05 14:45 Asia/Jerusalem');
select public.snooze_dose(
  (select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
   where i.name = 'Medication D')
);
select tests.tick_at('2026-01-05 15:15 Asia/Jerusalem');
select tests.tick_at('2026-01-05 16:30 Asia/Jerusalem');
select is(
  (select count(*)::int from pushes where title = 'Medication D due'),
  3,
  'Snooze is repeatable, with no re-send after a snooze push'
);

-- Each pending Dose of one item gets its own Reminder ---------------------------

select tests.at('2026-01-06 07:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication E'), times => '{08:00,08:15}',
  pattern => 'weekdays', weekdays => '{2}');  -- Tuesdays
select tests.tick_at('2026-01-06 08:00 Asia/Jerusalem');
select tests.tick_at('2026-01-06 08:15 Asia/Jerusalem');
select tests.tick_at('2026-01-06 08:30 Asia/Jerusalem');
select tests.tick_at('2026-01-06 08:45 Asia/Jerusalem');
select tests.tick_at('2026-01-06 09:15 Asia/Jerusalem');

select results_eq(
  $$ select to_char(p.sent_at at time zone 'Asia/Jerusalem', 'HH24:MI'),
            to_char(d.due_at at time zone 'Asia/Jerusalem', 'HH24:MI')
     from public.dose_reminders p
     join public.dose_reminder_doses rd on rd.dose_reminder_id = p.id
     join public.doses d on d.id = rd.dose_id
     join public.stock_items i on i.id = d.stock_item_id
     where i.name = 'Medication E'
     order by p.sent_at $$,
  $$ values ('08:00', '08:00'), ('08:15', '08:15'), ('08:30', '08:00'), ('08:45', '08:15') $$,
  'each pending Dose of one item gets its first Reminder when due, and its own re-send'
);

-- No snooze push after the Confirmation Window ends -----------------------------

-- Medication F is snoozed just before its window's 48 hours end.
select tests.at('2026-01-06 09:30 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication F'), times => '{10:00}',
  pattern => 'weekdays', weekdays => '{2}');
select tests.tick_at('2026-01-06 10:00 Asia/Jerusalem');
select tests.tick_at('2026-01-06 10:30 Asia/Jerusalem');
select tests.at('2026-01-08 09:25 Asia/Jerusalem');
select public.snooze_dose(
  (select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
   where i.name = 'Medication F')
);
select tests.tick_at('2026-01-08 09:55 Asia/Jerusalem');
select tests.at('2026-01-08 09:56 Asia/Jerusalem');
select public.snooze_dose(
  (select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
   where i.name = 'Medication F')
);
select tests.tick_at('2026-01-08 10:00 Asia/Jerusalem');
select tests.tick_at('2026-01-08 10:26 Asia/Jerusalem');

select results_eq(
  $$ select created_at from pushes where title = 'Medication F due' $$,
  $$ values ('2026-01-06 10:00+02'::timestamptz), ('2026-01-06 10:30+02'), ('2026-01-08 09:55+02') $$,
  'a snooze push goes inside the 48 hours, but not after the Confirmation Window ends'
);

-- As Needed Doses get no Reminder -----------------------------------------------

select tests.at('2026-01-08 11:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication G'), times => '{}',
  pattern => 'as_needed');
select tests.log_as_needed((select id from public.stock_items where name = 'Medication G'), 1);
select tests.tick_at('2026-01-08 11:00 Asia/Jerusalem');
select tests.tick_at('2026-01-08 11:30 Asia/Jerusalem');
select is_empty(
  $$ select * from pushes where title ~ 'Medication G' $$,
  'As Needed Doses get no Reminder'
);

-- Reminders on the daylight-saving days ----------------------------------------

-- Spring forward, Fri 27 March 2026 02:00 -> 03:00: the re-send is 30 real
-- minutes after the 01:45 push.
select tests.at('2026-03-26 12:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication S'), times => '{01:45}',
  pattern => 'weekdays', weekdays => '{5}');
select tests.tick_at('2026-03-27 01:45+02');
select tests.tick_at('2026-03-27 03:14+03');
select tests.tick_at('2026-03-27 03:15+03');
select tests.tick_at('2026-03-27 03:45+03');

select results_eq(
  $$ select created_at from pushes where title = 'Medication S due' $$,
  $$ values ('2026-03-27 01:45+02'::timestamptz), ('2026-03-27 03:15+03') $$,
  'spring forward: Reminder at 01:45 and its re-send 30 minutes later, at 03:15'
);

-- Fall back, Sun 25 October 2026 02:00 -> 01:00: one Reminder for the
-- repeated 01:30, at the later occurrence, and its re-send 30 minutes later.
select tests.at('2026-10-24 12:00 Asia/Jerusalem');
select tests.make_schedule(tests.make_stock_item(name => 'Medication W'), times => '{01:30}',
  pattern => 'weekdays', weekdays => '{0}');
select tests.tick_at('2026-10-25 01:30+03');
select tests.tick_at('2026-10-25 02:00+03');
select tests.tick_at('2026-10-25 01:30+02');
select tests.tick_at('2026-10-25 02:00+02');
select tests.tick_at('2026-10-25 02:30+02');

select results_eq(
  $$ select created_at from pushes where title = 'Medication W due' $$,
  $$ values ('2026-10-25 01:30+02'::timestamptz), ('2026-10-25 02:00+02') $$,
  'fall back: one Reminder at the later 01:30, and its re-send at 02:00'
);

-- Snooze is the owner's only ---------------------------------------------------

create temporary table owner_dose as
select d.id from public.doses d where d.status = 'pending' limit 1;
grant select on owner_dose to authenticated;

select tests.as_stranger();
select throws_ok(
  $$ select public.snooze_dose((select id from owner_dose)) $$,
  'P0002',
  null,
  'a stranger cannot snooze the owner''s Dose'
);

select * from finish();
rollback;
