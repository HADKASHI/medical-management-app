-- Work Calendar Invite updates and cancellations (ADR 0001, #38): a change to
-- what the invite shows sends a REQUEST with the same UID and SEQUENCE+1;
-- cancelling, deleting or opting out of a sent Appointment sends a CANCEL.
-- Appointments that were never sent send nothing.
begin;
select plan(18);

select tests.as_owner();
select tests.at('2026-03-10 09:00+02');
insert into public.settings (work_calendar_email) values ('user@example.com');

create temporary table appt on commit drop as
select tests.make_appointment('2026-03-12 10:00+02') as id;
grant all on appt to authenticated;

-- The invites sent since the last check, oldest first, then forgotten.
create or replace function pg_temp.sent()
returns table (method text, sequence int, uid text, starts_at text, ends_at text)
language sql
as $$
  with gone as (
    delete from public.outbox where kind = 'invite' returning payload, created_at, id
  )
  select payload ->> 'method', (payload ->> 'sequence')::int, payload ->> 'uid',
         payload ->> 'starts_at', payload ->> 'ends_at'
  from gone order by (payload ->> 'sequence')::int;
$$;

reset role;
select results_eq(
  $$ select method, sequence from pg_temp.sent() $$,
  $$ values ('REQUEST', 0) $$,
  'creating it sends the first REQUEST'
);

-- Editing the time --------------------------------------------------------------------

select tests.as_owner();
update public.appointments
set starts_at = '2026-03-12 11:00+02', ends_at = '2026-03-12 12:00+02'
where id = (select id from appt);

reset role;
select results_eq(
  $$ select method, sequence, uid, starts_at, ends_at from pg_temp.sent() $$,
  $$ select 'REQUEST', 1, invite_uid, '2026-03-12T09:00:00Z', '2026-03-12T10:00:00Z'
     from public.appointments $$,
  'editing the time sends a REQUEST with the same UID, SEQUENCE+1 and the new time'
);
select is(
  (select invite_sequence from public.appointments), 1,
  'editing the time bumps invite_sequence'
);

select tests.as_owner();
update public.appointments
set buffer_before_minutes = 15
where id = (select id from appt);

reset role;
select results_eq(
  $$ select method, sequence, starts_at from pg_temp.sent() $$,
  $$ values ('REQUEST', 2, '2026-03-12T08:45:00Z') $$,
  'changing a Travel Buffer sends a REQUEST with the widened time'
);

-- Edits the invite does not show ---------------------------------------------------

select tests.as_owner();
update public.appointments
set title = 'Physiotherapy follow-up', notes = 'Bring the referral', provider = 'Clinic A',
    location = 'Example Street 1', visit_summary = 'Exercises twice a day'
where id = (select id from appt);

reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'editing the title, notes, provider, location or Visit Summary sends nothing'
);
select is(
  (select invite_sequence from public.appointments), 2,
  'and leaves invite_sequence alone'
);

-- Cancelling --------------------------------------------------------------------------

select tests.as_owner();
select public.cancel_appointment((select id from appt));

reset role;
select results_eq(
  $$ select method, sequence, uid, starts_at, ends_at from pg_temp.sent() $$,
  $$ select 'CANCEL', 3, invite_uid, '2026-03-12T08:45:00Z', '2026-03-12T10:00:00Z'
     from public.appointments $$,
  'cancelling sends a CANCEL with the same UID and SEQUENCE+1'
);

select tests.as_owner();
select public.cancel_appointment((select id from appt));
update public.appointments
set starts_at = '2026-03-13 11:00+02', ends_at = '2026-03-13 12:00+02'
where id = (select id from appt);

reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'a cancelled Appointment sends nothing more: not on cancelling again, nor on edits'
);

-- Deleting ----------------------------------------------------------------------------

select tests.as_owner();
delete from public.appointments where id = (select id from appt);
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'deleting a cancelled Appointment sends nothing'
);

select tests.as_owner();
select tests.make_appointment('2026-03-20 10:00+02');
reset role;
select results_eq(
  $$ select method, sequence from pg_temp.sent() $$,
  $$ values ('REQUEST', 0) $$,
  'a new Appointment is sent'
);
create temporary table deleted_uid on commit drop as
select invite_uid from public.appointments where starts_at = '2026-03-20 10:00+02';

select tests.as_owner();
delete from public.appointments where starts_at = '2026-03-20 10:00+02';
reset role;
select results_eq(
  $$ select method, sequence, uid from pg_temp.sent() $$,
  $$ select 'CANCEL', 1, invite_uid from deleted_uid $$,
  'deleting a sent Appointment sends a CANCEL with its UID and SEQUENCE+1'
);

-- Toggling "send to work calendar" ----------------------------------------------------

select tests.as_owner();
truncate appt;
insert into appt select tests.make_appointment('2026-03-21 10:00+02');
update public.appointments set send_to_work_calendar = false where id = (select id from appt);
reset role;
delete from public.outbox where kind = 'invite' and payload ->> 'sequence' = '0';
select results_eq(
  $$ select method, sequence, starts_at from pg_temp.sent() $$,
  $$ values ('CANCEL', 1, '2026-03-21T08:00:00Z') $$,
  'toggling send to work calendar off sends a CANCEL'
);

select tests.as_owner();
update public.appointments
set starts_at = '2026-03-21 11:00+02', ends_at = '2026-03-21 12:00+02', notes = 'Moved'
where id = (select id from appt);
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'editing the time while it is off sends nothing'
);

select tests.as_owner();
update public.appointments set send_to_work_calendar = true where id = (select id from appt);
reset role;
select results_eq(
  $$ select method, sequence, starts_at from pg_temp.sent() $$,
  $$ values ('REQUEST', 2, '2026-03-21T09:00:00Z') $$,
  'toggling it back on sends a REQUEST with a bumped SEQUENCE and the current time'
);

-- Never sent --------------------------------------------------------------------------

select tests.as_owner();
insert into public.appointments (title, starts_at, ends_at, send_to_work_calendar)
values ('Dentist', '2026-03-22 10:00+02', '2026-03-22 11:00+02', false);
update public.appointments set starts_at = '2026-03-22 09:00+02'
where starts_at = '2026-03-22 10:00+02';
select public.cancel_appointment(
  (select id from public.appointments where starts_at = '2026-03-22 09:00+02'));
delete from public.appointments where starts_at = '2026-03-22 09:00+02';
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'an Appointment opted out at creation sends nothing when edited, cancelled or deleted'
);

-- Made while there was no work address: sent once the address is set
-- (invite_on_address_set.test.sql), then updated and cancelled like any other.
select tests.as_owner();
update public.settings set work_calendar_email = null;
select tests.make_appointment('2026-03-23 10:00+02');
update public.settings set work_calendar_email = 'user@example.com';
update public.appointments set starts_at = '2026-03-23 09:00+02'
where starts_at = '2026-03-23 10:00+02';
select public.cancel_appointment(
  (select id from public.appointments where starts_at = '2026-03-23 09:00+02'));
reset role;
select results_eq(
  $$ select method, sequence, starts_at from pg_temp.sent() $$,
  $$ values ('REQUEST', 1, '2026-03-23T08:00:00Z'), ('REQUEST', 2, '2026-03-23T07:00:00Z'),
            ('CANCEL', 3, '2026-03-23T07:00:00Z') $$,
  'an Appointment made with no work address is sent once it is set, then updated and cancelled'
);
select is(
  (select invite_sequence from public.appointments where starts_at = '2026-03-23 09:00+02'),
  3,
  'and its invite_sequence follows'
);

-- Server-owned ------------------------------------------------------------------------

select tests.as_owner();
select throws_ok(
  $$ update public.appointments set on_work_calendar = true $$,
  '42501', null,
  'the owner''s session cannot write on_work_calendar directly'
);
reset role;

select * from finish();
rollback;
