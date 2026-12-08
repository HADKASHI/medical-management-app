-- Work Calendar Invites for Appointments made before the work address was set
-- (data-model.md#appointments): setting the address sends a REQUEST for every
-- future Appointment that wants to be on the work calendar and is not yet;
-- past ones are never sent retroactively. Editing such an Appointment while
-- an address is set sends it too.
begin;
select plan(10);

select tests.as_owner();
select tests.at('2026-03-10 09:00+02');

-- The invites sent since the last check, oldest first, then forgotten.
create or replace function pg_temp.sent()
returns table (method text, sequence int, uid text, starts_at text)
language sql
as $$
  with gone as (
    delete from public.outbox where kind = 'invite' returning payload
  )
  select payload ->> 'method', (payload ->> 'sequence')::int, payload ->> 'uid',
         payload ->> 'starts_at'
  from gone order by payload ->> 'starts_at';
$$;

-- No address yet: a future one, a past one, one opted out, one cancelled.
select tests.make_appointment('2026-03-12 10:00+02');
select tests.make_appointment('2026-03-01 10:00+02');
insert into public.appointments (title, starts_at, ends_at, send_to_work_calendar)
values ('Dentist', '2026-03-14 10:00+02', '2026-03-14 11:00+02', false);
select public.cancel_appointment(tests.make_appointment('2026-03-15 10:00+02'));

reset role;
select is_empty($$ select * from pg_temp.sent() $$, 'nothing is sent without a work address');

-- Setting the address ------------------------------------------------------------------

select tests.as_owner();
insert into public.settings (work_calendar_email) values ('user@example.com');

reset role;
select results_eq(
  $$ select method, sequence, uid, starts_at from pg_temp.sent() $$,
  $$ select 'REQUEST', 1, invite_uid, '2026-03-12T08:00:00Z'
     from public.appointments where starts_at = '2026-03-12 10:00+02' $$,
  'setting the address sends a REQUEST (SEQUENCE+1) for the future Appointment only: '
  'not the past, opted-out or cancelled ones'
);
select results_eq(
  $$ select starts_at::date, on_work_calendar, invite_sequence
     from public.appointments order by starts_at $$,
  $$ values ('2026-03-01'::date, false, 0), ('2026-03-12', true, 1),
            ('2026-03-14', false, 0), ('2026-03-15', false, 0) $$,
  'only the sent Appointment is on the work calendar with its sequence bumped'
);

-- Changing it to another address does not resend.
select tests.as_owner();
update public.settings set work_calendar_email = 'user2@example.com';
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'changing the address does not resend what is already on the work calendar'
);

-- Clearing and setting it again sends nothing new for what is already on it.
select tests.as_owner();
update public.settings set work_calendar_email = null;
update public.settings set work_calendar_email = 'user@example.com';
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'setting the address again sends no duplicate for an Appointment already on the calendar'
);

-- Editing an Appointment not yet sent ---------------------------------------------------

select tests.as_owner();
update public.settings set work_calendar_email = null;
select tests.make_appointment('2026-03-20 10:00+02');
update public.settings set work_calendar_email = 'user@example.com';
reset role;
delete from public.outbox where kind = 'invite';
-- Simulate one left off the work calendar (e.g. made before invites existed):
-- take it off by hand, bypassing the triggers.
set local session_replication_role = replica;
update public.appointments set on_work_calendar = false
where starts_at = '2026-03-20 10:00+02';
set local session_replication_role = origin;

select tests.as_owner();
update public.appointments set notes = 'Bring the referral'
where starts_at = '2026-03-20 10:00+02';
reset role;
select results_eq(
  $$ select method, sequence, starts_at from pg_temp.sent() $$,
  $$ values ('REQUEST', 2, '2026-03-20T08:00:00Z') $$,
  'any edit to a future Appointment not on the work calendar sends the REQUEST'
);
select is(
  (select on_work_calendar from public.appointments where starts_at = '2026-03-20 10:00+02'),
  true,
  'and puts it on the work calendar'
);

select tests.as_owner();
update public.appointments set notes = 'Old notes'
where starts_at = '2026-03-01 10:00+02';
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'editing a past Appointment never sends it retroactively'
);

select tests.as_owner();
update public.appointments set notes = 'Still opted out'
where starts_at = '2026-03-14 10:00+02';
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'editing an Appointment with send to work calendar off sends nothing'
);

-- Another owner's address does not send this owner's Appointments.
select tests.as_stranger();
insert into public.settings (work_calendar_email) values ('stranger@example.com');
reset role;
select is_empty(
  $$ select * from pg_temp.sent() $$,
  'another owner setting an address sends nothing for this owner'
);

select * from finish();
rollback;
