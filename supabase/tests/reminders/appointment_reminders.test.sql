-- Appointment Reminders (alert-rules.md#appointment-reminder): 20:00 the
-- evening before, and before leaving at starts_at - buffer_before - 60 min.
-- A Reminder already past when the Appointment is created or moved is
-- skipped; cancelled Appointments get none; a moved Appointment gets new
-- Reminders. The push shows only the time and opens the Appointment.
begin;
select plan(12);

-- Every push queued so far (any owner): title and url, in order.
create temporary view pushes as
select owner_id, payload ->> 'title' as title, payload ->> 'url' as url
from public.outbox
where kind = 'push'
order by created_at, id;
grant select on pushes to authenticated;

create temporary table ids (name text primary key, id uuid);
grant all on ids to authenticated;

create function pg_temp.url(name text) returns text language sql as $$
  select '/appointments/' || (select id from ids where ids.name = url.name)
$$;

create function pg_temp.clear_outbox() returns void language plpgsql as $$
begin
  reset role;
  delete from public.outbox;
  perform tests.as_owner();
end;
$$;

select tests.as_owner();

-- an Appointment gets an evening-before and a before-leaving Reminder ------------

select tests.at('2026-03-10 12:00 Asia/Jerusalem');
insert into ids
select 'visit', tests.make_appointment(starts_at => '2026-03-12 10:30 Asia/Jerusalem');
update public.appointments set buffer_before_minutes = 30
where id = (select id from ids where name = 'visit');

select tests.tick_at('2026-03-11 19:59 Asia/Jerusalem');
select is_empty('select * from pushes', 'no Reminder before 20:00 the evening before');

select tests.tick_at('2026-03-11 20:00 Asia/Jerusalem');
select tests.tick_at('2026-03-11 20:01 Asia/Jerusalem');
select tests.tick_at('2026-03-12 08:59 Asia/Jerusalem');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment tomorrow at 10:30', pg_temp.url('visit')) $$,
  'the evening-before Reminder at 20:00 shows only the time and opens the Appointment'
);

select tests.tick_at('2026-03-12 09:00 Asia/Jerusalem');
select tests.tick_at('2026-03-12 09:01 Asia/Jerusalem');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment tomorrow at 10:30', pg_temp.url('visit')),
            ('Appointment today at 10:30', pg_temp.url('visit')) $$,
  'the before-leaving Reminder at start - buffer - 60 min, once'
);

select results_eq(
  'select distinct owner_id from pushes',
  $$ values ('00000000-0000-4000-8000-00000000000a'::uuid) $$,
  'Reminders go to the Appointment''s owner'
);

select pg_temp.clear_outbox();

-- a Reminder already past when created or moved is skipped -------------------------

select tests.at('2026-04-01 21:00 Asia/Jerusalem');
insert into ids
select 'late', tests.make_appointment(starts_at => '2026-04-02 10:00 Asia/Jerusalem');
select tests.tick_at('2026-04-01 21:01 Asia/Jerusalem');
select tests.tick_at('2026-04-02 09:00 Asia/Jerusalem');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment today at 10:00', pg_temp.url('late')) $$,
  'created after 20:00 the evening before: only the before-leaving Reminder'
);
select pg_temp.clear_outbox();

select tests.at('2026-04-05 09:30 Asia/Jerusalem');
select tests.make_appointment(starts_at => '2026-04-05 10:00 Asia/Jerusalem');
select tests.tick_at('2026-04-05 09:31 Asia/Jerusalem');
select tests.tick_at('2026-04-06 20:00 Asia/Jerusalem');
select is_empty('select * from pushes', 'created inside both Reminder times: none, not sent late');

select tests.at('2026-04-08 12:00 Asia/Jerusalem');
insert into ids
select 'moved_in', tests.make_appointment(starts_at => '2026-04-12 10:00 Asia/Jerusalem');
select tests.at('2026-04-08 21:00 Asia/Jerusalem');
update public.appointments set starts_at = '2026-04-09 10:00 Asia/Jerusalem',
                               ends_at = '2026-04-09 11:00 Asia/Jerusalem'
where id = (select id from ids where name = 'moved_in');
select tests.tick_at('2026-04-08 21:01 Asia/Jerusalem');
select tests.tick_at('2026-04-09 09:00 Asia/Jerusalem');
select tests.tick_at('2026-04-11 20:00 Asia/Jerusalem');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment today at 10:00', pg_temp.url('moved_in')) $$,
  'moved inside its evening-before time: that Reminder is skipped'
);
select pg_temp.clear_outbox();

-- cancelling drops its Reminders; moving reschedules them ----------------------------

select tests.at('2026-05-01 12:00 Asia/Jerusalem');
select public.cancel_appointment(tests.make_appointment(starts_at => '2026-05-03 10:00 Asia/Jerusalem'));
select tests.tick_at('2026-05-02 20:00 Asia/Jerusalem');
select tests.tick_at('2026-05-03 09:00 Asia/Jerusalem');
select is_empty('select * from pushes', 'a cancelled Appointment gets no Reminders');

select tests.at('2026-05-10 12:00 Asia/Jerusalem');
insert into ids
select 'moved', tests.make_appointment(starts_at => '2026-05-12 10:00 Asia/Jerusalem');
select tests.tick_at('2026-05-11 20:00 Asia/Jerusalem');
select tests.at('2026-05-11 21:00 Asia/Jerusalem');
update public.appointments set starts_at = '2026-05-13 11:00 Asia/Jerusalem',
                               ends_at = '2026-05-13 12:00 Asia/Jerusalem',
                               buffer_before_minutes = 15
where id = (select id from ids where name = 'moved');
select tests.tick_at('2026-05-12 09:00 Asia/Jerusalem');
select tests.tick_at('2026-05-12 20:00 Asia/Jerusalem');
select tests.tick_at('2026-05-13 09:44 Asia/Jerusalem');
select tests.tick_at('2026-05-13 09:45 Asia/Jerusalem');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment tomorrow at 10:00', pg_temp.url('moved')),
            ('Appointment tomorrow at 11:00', pg_temp.url('moved')),
            ('Appointment today at 11:00', pg_temp.url('moved')) $$,
  'a moved Appointment gets new Reminders at its new times, and none at the old'
);
select pg_temp.clear_outbox();

-- the evening-before Reminder on the daylight-saving days ----------------------------
-- spring forward Fri 27 March 2026 02:00 -> 03:00; fall back Sun 25 October
-- 2026 02:00 -> 01:00.

select tests.at('2026-03-20 12:00 Asia/Jerusalem');
insert into ids
select 'spring', tests.make_appointment(starts_at => '2026-03-28 10:00 Asia/Jerusalem');
select tests.tick_at('2026-03-27 19:59+03');
select is_empty('select * from pushes', 'spring forward: nothing before 20:00 summer time');
select tests.tick_at('2026-03-27 20:00+03');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment tomorrow at 10:00', pg_temp.url('spring')) $$,
  'spring forward: the evening-before Reminder at 20:00 wall clock'
);
select tests.tick_at('2026-03-28 09:00 Asia/Jerusalem');
select pg_temp.clear_outbox();

select tests.at('2026-10-20 12:00 Asia/Jerusalem');
insert into ids
select 'fall', tests.make_appointment(starts_at => '2026-10-26 10:00 Asia/Jerusalem');
select tests.tick_at('2026-10-25 19:59+02');
select tests.tick_at('2026-10-25 20:00+02');
select tests.tick_at('2026-10-26 08:59+02');
select results_eq(
  'select title, url from pushes',
  $$ values ('Appointment tomorrow at 10:00', pg_temp.url('fall')) $$,
  'fall back: the evening-before Reminder at 20:00 wall clock'
);

select * from finish();
rollback;
