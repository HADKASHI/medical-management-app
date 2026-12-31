-- Dose Reminders (alert-rules.md#dose-reminder): a push when a Dose is due,
-- then every 10 minutes until 3 hours after it was due while it is unanswered.
-- The owner's waiting Doses share each push. Snooze pauses one Dose for 30
-- minutes, and nothing is sent after the Confirmation Window ends.
begin;
select plan(20);

select tests.as_owner();

-- The pushes in the outbox: what the lock screen shows, and when.
create temporary view pushes as
select to_char(o.created_at at time zone 'Asia/Jerusalem', 'HH24:MI') as at,
       o.payload ->> 'title' as title, o.payload, o.created_at,
       split_part(o.payload ->> 'url', 'reminder=', 2)::uuid as reminder_id
from public.outbox o
where o.kind = 'push' and o.payload ->> 'url' like '/due-doses%'
order by o.created_at;

grant select on pushes to authenticated;

-- A Stock Item with a single Dose, due at the given time.
create function pg_temp.make_dose(
  name text, due_at timestamptz, kind public.stock_item_kind default 'medication'
) returns void
language plpgsql as $$
declare
  due_local timestamp := due_at at time zone 'Asia/Jerusalem';
begin
  perform tests.at(due_at - interval '1 day');
  perform tests.make_schedule(tests.make_stock_item(name => make_dose.name, kind => make_dose.kind),
    times => array[to_char(due_local, 'HH24:MI')],
    pattern => 'every_n_days', interval_days => 365, effective_from => due_local::date);
end;
$$;

create function pg_temp.dose_id(name text) returns uuid
language sql as $$
  select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
  where i.name = dose_id.name;
$$;

-- The per-minute job, every minute from one time to another, both included.
create function pg_temp.tick_from(first timestamptz, last timestamptz) returns void
language plpgsql as $$
declare
  minute timestamptz;
begin
  for minute in select generate_series(first, last, interval '1 minute') loop
    perform tests.tick_at(minute);
  end loop;
end;
$$;

-- Reminded when due, then every 10 minutes for 3 hours -----------------------------

select pg_temp.make_dose('Medication A', '2026-01-05 08:00+02');
select pg_temp.tick_from('2026-01-05 07:58+02', '2026-01-05 11:30+02');

select results_eq(
  'select at, title from pushes',
  $$ select t, 'Medication A due' from unnest('{08:00,
       08:10,08:20,08:30,08:40,08:50,09:00,09:10,09:20,09:30,
       09:40,09:50,10:00,10:10,10:20,10:30,10:40,10:50,11:00}'::text[]) t $$,
  'an unanswered Dose is reminded when due, then every 10 minutes until 3 hours after, and not after'
);

-- Waiting Doses share each push ------------------------------------------------------

select pg_temp.make_dose('Medication B', '2026-01-06 08:00+02');
select pg_temp.make_dose('Medication C', '2026-01-06 08:05+02');
select pg_temp.tick_from('2026-01-06 08:00+02', '2026-01-06 08:20+02');
select tests.answer(pg_temp.dose_id('Medication B'), 'taken');
select pg_temp.tick_from('2026-01-06 08:21+02', '2026-01-06 08:30+02');
select tests.answer(pg_temp.dose_id('Medication C'), 'skipped');
select pg_temp.tick_from('2026-01-06 08:31+02', '2026-01-06 09:00+02');

select results_eq(
  $$ select at, title from pushes where created_at > '2026-01-06' $$,
  $$ values ('08:00', 'Medication B due'),
            ('08:05', 'Medication B, Medication C due'),
            ('08:15', 'Medication B, Medication C due'),
            ('08:25', 'Medication C due') $$,
  'a newly due Dose joins the others and restarts the 10 minutes; a taken or skipped one is not reminded'
);

select is_empty(
  $$ select * from pushes where payload ->> 'body' is not null or title ~ '[0-9]' $$,
  'push text holds names only, no strength or amount'
);

select is_empty(
  $$ select * from pushes where payload ->> 'url' !~ '^/due-doses\?reminder=[0-9a-f-]{36}$' $$,
  'each push opens Due Doses'
);

select results_eq(
  $$ select p.at, array_agg(i.name order by i.name)
     from pushes p
     join public.dose_reminder_doses rd on rd.dose_reminder_id = p.reminder_id
     join public.doses d on d.id = rd.dose_id
     join public.stock_items i on i.id = d.stock_item_id
     where p.created_at > '2026-01-06'
     group by p.at order by p.at $$,
  $$ values ('08:00', '{Medication B}'::text[]), ('08:05', '{Medication B,Medication C}'),
            ('08:15', '{Medication B,Medication C}'), ('08:25', '{Medication C}') $$,
  'each push keeps its own Doses, so an older one still opens the ones it named'
);

select pg_temp.make_dose('Medication D', '2026-01-07 08:00+02');
select pg_temp.tick_from('2026-01-07 08:00+02', '2026-01-07 08:05+02');
select public.archive_stock_item((select id from public.stock_items where name = 'Medication D'));
select pg_temp.tick_from('2026-01-07 08:06+02', '2026-01-07 08:30+02');

select results_eq(
  $$ select at from pushes where title ~ 'Medication D' $$,
  $$ values ('08:00') $$,
  'archiving the Stock Item stops its Reminders'
);

-- Medication E's 3 hours end at 15:00, just before Medication F is due.
select pg_temp.make_dose('Medication E', '2026-01-07 12:00+02');
select pg_temp.make_dose('Medication F', '2026-01-07 15:05+02');
select pg_temp.tick_from('2026-01-07 12:00+02', '2026-01-07 15:05+02');

select results_eq(
  $$ select at, title from pushes where created_at >= '2026-01-07 14:50+02' $$,
  $$ values ('14:50', 'Medication E due'), ('15:00', 'Medication E due'), ('15:05', 'Medication F due') $$,
  'a Dose over 3 hours old is not named in a push for a newer one'
);

-- Two Doses of one Stock Item: one name, both Doses.
select tests.at('2026-01-08 07:00+02');
select tests.make_schedule(tests.make_stock_item(name => 'Medication G'), times => '{08:00,08:15}',
  pattern => 'every_n_days', interval_days => 365);
select pg_temp.tick_from('2026-01-08 08:00+02', '2026-01-08 08:15+02');

select results_eq(
  $$ select p.at, p.title,
            array_agg(to_char(d.due_at at time zone 'Asia/Jerusalem', 'HH24:MI') order by d.due_at)
     from pushes p
     join public.dose_reminder_doses rd on rd.dose_reminder_id = p.reminder_id
     join public.doses d on d.id = rd.dose_id
     where p.title ~ 'Medication G'
     group by p.at, p.title order by p.at $$,
  $$ values ('08:00', 'Medication G due', '{08:00}'::text[]), ('08:10', 'Medication G due', '{08:00}'),
            ('08:15', 'Medication G due', '{08:00,08:15}') $$,
  'two waiting Doses of one item are named once, and the push opens both'
);

-- Snooze pauses one Dose for 30 minutes ----------------------------------------------

select pg_temp.make_dose('Medication H', '2026-01-09 08:00+02');
select pg_temp.make_dose('Medication I', '2026-01-09 08:00+02');
select pg_temp.tick_from('2026-01-09 08:00+02', '2026-01-09 08:12+02');
select tests.at('2026-01-09 08:12:30+02');
select public.snooze_dose(pg_temp.dose_id('Medication H'));
select pg_temp.tick_from('2026-01-09 08:13+02', '2026-01-09 09:00+02');

select results_eq(
  $$ select at, title from pushes where created_at > '2026-01-09' $$,
  $$ values ('08:00', 'Medication H, Medication I due'),
            ('08:10', 'Medication H, Medication I due'),
            ('08:20', 'Medication I due'),
            ('08:30', 'Medication I due'),
            ('08:40', 'Medication I due'),
            ('08:42', 'Medication H, Medication I due'),
            ('08:52', 'Medication H, Medication I due') $$,
  'a snoozed Dose is left out for 30 minutes, without pausing the others, then joins the repeats'
);

select tests.answer(pg_temp.dose_id('Medication I'), 'taken');
select pg_temp.tick_from('2026-01-09 09:01+02', '2026-01-09 11:30+02');

select results_eq(
  $$ select max(at), count(*)::int from pushes where created_at > '2026-01-09 09:00+02' $$,
  $$ values ('10:52', 12) $$,
  'after a snooze the repeats still stop 3 hours after the Dose was due'
);

select tests.at('2026-01-09 12:00+02');
select public.snooze_dose(pg_temp.dose_id('Medication H'));
select pg_temp.tick_from('2026-01-09 12:01+02', '2026-01-09 13:00+02');
select public.snooze_dose(pg_temp.dose_id('Medication H'));
select pg_temp.tick_from('2026-01-09 13:01+02', '2026-01-09 14:00+02');

select results_eq(
  $$ select at from pushes where created_at > '2026-01-09 12:00+02' $$,
  $$ values ('12:30'), ('13:30') $$,
  'a snooze that ends after the 3 hours sends one push and no repeats, each time'
);

-- Nothing after the Confirmation Window: Medication H's ends on 11 January at 08:00.
select tests.at('2026-01-11 07:25+02');
select public.snooze_dose(pg_temp.dose_id('Medication H'));
select pg_temp.tick_from('2026-01-11 07:26+02', '2026-01-11 07:56+02');
select public.snooze_dose(pg_temp.dose_id('Medication H'));
select pg_temp.tick_from('2026-01-11 07:57+02', '2026-01-11 08:30+02');

select results_eq(
  $$ select at from pushes where created_at > '2026-01-11' $$,
  $$ values ('07:55') $$,
  'a snooze push goes inside the 48 hours, but not after the Confirmation Window ends'
);

-- As Needed Doses get no Reminder ----------------------------------------------------

select tests.make_schedule(tests.make_stock_item(name => 'Medication J'), times => '{}',
  pattern => 'as_needed');
select tests.log_as_needed((select id from public.stock_items where name = 'Medication J'), 1);
select pg_temp.tick_from('2026-01-11 08:31+02', '2026-01-11 08:45+02');

select is_empty(
  $$ select * from pushes where title ~ 'Medication J' $$,
  'As Needed Doses get no Reminder'
);

-- Each owner has their own pushes ----------------------------------------------------

select pg_temp.make_dose('Medication K', '2026-01-12 08:00+02');
select tests.as_stranger();
select pg_temp.make_dose('Medication X', '2026-01-12 08:05+02');
select pg_temp.tick_from('2026-01-12 08:00+02', '2026-01-12 08:16+02');

reset role;
select results_eq(
  $$ select to_char(o.created_at at time zone 'Asia/Jerusalem', 'HH24:MI'),
            o.payload ->> 'title', u.email::text
     from public.outbox o join auth.users u on u.id = o.owner_id
     where o.created_at > '2026-01-12' order by 1 $$,
  $$ values ('08:00', 'Medication K due', 'user@example.com'),
            ('08:05', 'Medication X due', 'stranger@example.com'),
            ('08:10', 'Medication K due', 'user@example.com'),
            ('08:15', 'Medication X due', 'stranger@example.com') $$,
  'each owner''s Doses are combined separately'
);
select tests.as_owner();

-- After an outage of the per-minute job ----------------------------------------------

-- The job stops after 08:00 and is back at 12:00. Medication L was already
-- reminded and is over 3 hours old, as Doses are that were waiting when the
-- repeats shipped. Medications M and N were never reminded.
select pg_temp.make_dose('Medication L', '2026-01-13 08:00+02');
select pg_temp.make_dose('Medication M', '2026-01-13 08:30+02');
select pg_temp.make_dose('Medication N', '2026-01-13 10:45+02');
select tests.tick_at('2026-01-13 08:00+02');
select pg_temp.tick_from('2026-01-13 12:00+02', '2026-01-13 12:25+02');

select results_eq(
  $$ select at, title from pushes where created_at > '2026-01-13 08:00+02' $$,
  $$ values ('12:00', 'Medication M, Medication N due'),
            ('12:10', 'Medication N due'),
            ('12:20', 'Medication N due') $$,
  'after an outage one push names every Dose never reminded, and only those within 3 hours repeat'
);

-- Supplies are reminded the same way -------------------------------------------------

select pg_temp.make_dose('Medication P', '2026-01-14 08:00+02');
select pg_temp.make_dose('Supply P', '2026-01-14 08:00+02', kind => 'supply');
select pg_temp.tick_from('2026-01-14 08:00+02', '2026-01-14 08:10+02');

select results_eq(
  $$ select at, title from pushes where created_at > '2026-01-14' $$,
  $$ values ('08:00', 'Medication P, Supply P due'), ('08:10', 'Medication P, Supply P due') $$,
  'a supply''s Dose is reminded, in one push with a medication due in the same minute'
);

-- Real minutes on the daylight-saving days -------------------------------------------

-- Spring forward, Fri 27 March 2026 02:00 -> 03:00.
select pg_temp.make_dose('Medication S', '2026-03-27 01:45+02');
select pg_temp.tick_from('2026-03-27 01:45+02', '2026-03-27 06:30+03');

select results_eq(
  $$ select p.at from pushes p where p.title = 'Medication S due' $$,
  $$ select unnest('{01:45,01:55,03:05,03:15,03:25,03:35,03:45,03:55,04:05,04:15,
                     04:25,04:35,04:45,04:55,05:05,05:15,05:25,05:35,05:45}'::text[]) $$,
  'spring forward: every 10 real minutes, for 3 real hours'
);

-- Fall back, Sun 25 October 2026 02:00 -> 01:00.
select pg_temp.make_dose('Medication T', '2026-10-25 00:30+03');
select pg_temp.tick_from('2026-10-25 00:30+03', '2026-10-25 04:00+02');

select results_eq(
  $$ select p.at from pushes p where p.title = 'Medication T due' $$,
  $$ select unnest('{00:30,00:40,00:50,01:00,01:10,01:20,01:30,01:40,01:50,
                     01:00,01:10,01:20,01:30,01:40,01:50,02:00,02:10,02:20,02:30}'::text[]) $$,
  'fall back: every 10 real minutes, for 3 real hours'
);

-- Snooze is the owner's only, and for a pending Dose only ----------------------------

select throws_ok(
  $$ select public.snooze_dose(pg_temp.dose_id('Medication B')) $$,
  '22023',
  null,
  'an answered Dose cannot be snoozed'
);

create temporary table owner_dose as select pg_temp.dose_id('Medication T') as id;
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
