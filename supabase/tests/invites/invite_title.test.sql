-- The Title on the Work Calendar Invite (ADR 0008): invites carry the
-- Appointment's Title, renaming it updates the event, and a CANCEL carries the
-- title last sent, so it never reveals a new one.
begin;
select plan(12);

select tests.as_owner();
select tests.at('2026-03-10 09:00+02');
insert into public.settings (work_calendar_email) values ('user@example.com');

-- The invites sent since the last check, in SEQUENCE order, then forgotten.
create or replace function pg_temp.sent()
returns table (method text, sequence int, uid text, summary text, starts_at text)
language sql
as $$
  with gone as (
    delete from public.outbox where kind = 'invite' returning payload
  )
  select payload ->> 'method', (payload ->> 'sequence')::int, payload ->> 'uid',
         payload ->> 'summary', payload ->> 'starts_at'
  from gone order by (payload ->> 'sequence')::int;
$$;

-- Renaming ------------------------------------------------------------------------------

create temporary table appt on commit drop as
select tests.make_appointment('2026-03-12 10:00+02', title => 'Physiotherapy') as id;
grant all on appt to authenticated;
reset role;
delete from public.outbox;

select tests.as_owner();
update public.appointments set title = 'Dentist' where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, sequence, uid, summary, starts_at from pg_temp.sent() $$,
  $$ select 'REQUEST', 1, invite_uid, 'Dentist', '2026-03-12T08:00:00Z'
     from public.appointments $$,
  'renaming a sent Appointment sends one REQUEST with the same UID, SEQUENCE+1 and the new Title'
);

select tests.as_owner();
update public.appointments
set title = 'Eye test', starts_at = '2026-03-12 09:00+02'
where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, sequence, summary, starts_at from pg_temp.sent() $$,
  $$ values ('REQUEST', 2, 'Eye test', '2026-03-12T07:00:00Z') $$,
  'changing the Title and the time together sends one REQUEST'
);

select tests.as_owner();
update public.appointments
set title = 'Eye test', notes = 'Bring the referral', provider = 'Clinic A',
    location = 'Example Street 1', visit_summary = 'All good'
where id = (select id from appt);
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'saving the same Title with new notes, provider, location or Visit Summary sends nothing'
);

-- What the invite shows of a long or multi-line Title ---------------------------------------

select tests.as_owner();
update public.appointments set title = E'Eye test\r\nsecond visit\n' || repeat('x', 300)
where id = (select id from appt);
reset role;
select results_eq(
  $$ select summary from pg_temp.sent() $$,
  $$ values ('Eye test second visit ' || repeat('x', 178)) $$,
  'the invite title has spaces for line breaks and is cut to 200 characters'
);
select is(
  (select title from public.appointments),
  E'Eye test\r\nsecond visit\n' || repeat('x', 300),
  'the Appointment keeps its full Title'
);

select tests.as_owner();
update public.appointments set title = title || 'y' where id = (select id from appt);
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'a change past what the invite shows sends nothing'
);

-- Cancelling: the title last sent --------------------------------------------------------

select tests.as_owner();
update public.appointments set title = 'Dentist' where id = (select id from appt);
reset role;
delete from public.outbox;
select tests.as_owner();
update public.appointments set title = 'Private title', send_to_work_calendar = false
where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, summary from pg_temp.sent() $$,
  $$ values ('CANCEL', 'Dentist') $$,
  'renaming while turning the toggle off sends a CANCEL with the title last sent'
);

select tests.as_owner();
update public.appointments set title = 'Still private' where id = (select id from appt);
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'renaming an Appointment with the toggle off sends nothing'
);

select tests.as_owner();
update public.appointments set send_to_work_calendar = true, title = 'Blood test'
where id = (select id from appt);
select public.cancel_appointment((select id from appt));
update public.appointments set title = 'Renamed after' where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, summary from pg_temp.sent() $$,
  $$ values ('REQUEST', 'Blood test'), ('CANCEL', 'Blood test') $$,
  'turning it back on sends the current Title, cancelling repeats it, and renaming then sends nothing'
);

-- Sent before invites had Titles ---------------------------------------------------------

select tests.as_owner();
truncate appt;
insert into appt select tests.make_appointment('2026-03-20 10:00+02', title => 'Physiotherapy');
select tests.make_appointment('2026-03-21 10:00+02', title => 'Eye test');
reset role;
delete from public.outbox;
-- As the release left them: on the work calendar as "Personal appointment".
set local session_replication_role = replica;
update public.appointments set last_invite_title = 'Personal appointment'
where starts_at >= '2026-03-20';
set local session_replication_role = origin;

select tests.as_owner();
update public.appointments set notes = 'Bring the referral' where id = (select id from appt);
delete from public.appointments where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, summary from pg_temp.sent() $$,
  $$ values ('CANCEL', 'Personal appointment') $$,
  'one sent with the neutral title keeps it when its notes change and when it is deleted'
);

select tests.as_owner();
update public.appointments set buffer_before_minutes = 15 where starts_at = '2026-03-21 10:00+02';
select public.cancel_appointment(
  (select id from public.appointments where starts_at = '2026-03-21 10:00+02'));
reset role;
select results_eq(
  $$ select method, summary from pg_temp.sent() $$,
  $$ values ('REQUEST', 'Eye test'), ('CANCEL', 'Eye test') $$,
  'and gets its Title with its next time, Travel Buffer or Title change'
);

-- Server-owned ------------------------------------------------------------------------------

select tests.as_owner();
select throws_ok(
  $$ update public.appointments set last_invite_title = 'Anything' $$,
  '42501', null,
  'the owner''s session cannot write last_invite_title'
);
reset role;

select * from finish();
rollback;
