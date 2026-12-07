-- Work Calendar Invite on create (ADR 0001, privacy-security.md): creating an
-- Appointment with "send to work calendar" on enqueues one invite to the
-- owner's work address. The row holds only the neutral title, the times
-- widened by the Travel Buffers, and what the ICS needs (UID, SEQUENCE).
begin;
select plan(10);

select tests.as_owner();
select tests.at('2026-03-10 09:00+02');

-- The work address -----------------------------------------------------------------

select throws_ok(
  $$ insert into public.settings (work_calendar_email) values ('not an address') $$,
  '23514', null,
  'the work address must be an email address'
);

select lives_ok(
  $$ insert into public.settings (work_calendar_email) values ('user@example.com') $$,
  'the owner sets the work address in Settings'
);

-- Creating an Appointment ------------------------------------------------------------

insert into public.appointments (
  title, starts_at, ends_at, provider, location, notes,
  buffer_before_minutes, buffer_after_minutes
) values (
  'Physiotherapy', '2026-03-12 10:00+02', '2026-03-12 10:45+02', 'Clinic A',
  'Example Street 1', 'Bring the referral', 20, 30
);

reset role;
select is(
  (select count(*)::int from public.outbox where kind = 'invite'),
  1,
  'creating an Appointment enqueues one invite row'
);

select results_eq(
  $$ select o.owner_id, o.status::text from public.outbox o where o.kind = 'invite' $$,
  $$ values ('00000000-0000-4000-8000-00000000000a'::uuid, 'pending') $$,
  'the invite row is the owner''s and pending'
);

select is(
  (select payload from public.outbox where kind = 'invite'),
  jsonb_build_object(
    'method', 'REQUEST',
    'to', 'user@example.com',
    'uid', (select invite_uid from public.appointments),
    'sequence', 0,
    'summary', 'Personal appointment',
    'starts_at', '2026-03-12T07:40:00Z',
    'ends_at', '2026-03-12T09:15:00Z',
    'dtstamp', '2026-03-10T07:00:00Z'
  ),
  'the invite row holds only the neutral title and the buffered times, in UTC'
);

select ok(
  (select payload::text !~* 'physiotherapy|clinic|example street|referral'
   from public.outbox where kind = 'invite'),
  'the invite row has no title, provider, location or notes'
);

-- Duplicating creates a new Appointment, so it gets its own invite.
select tests.as_owner();
select public.duplicate_appointment(
  (select id from public.appointments), '2026-03-19 10:00+02', '2026-03-19 10:45+02'
);
reset role;
select is(
  (select count(distinct payload ->> 'uid')::int from public.outbox where kind = 'invite'),
  2,
  'a duplicated Appointment enqueues its own invite'
);

-- Opting out -------------------------------------------------------------------------

delete from public.outbox;
select tests.as_owner();
insert into public.appointments (title, starts_at, ends_at, send_to_work_calendar)
values ('Physiotherapy', '2026-03-12 10:00+02', '2026-03-12 10:45+02', false);

reset role;
select is_empty(
  $$ select 1 from public.outbox where kind = 'invite' $$,
  'toggle off: no invite row'
);

select tests.as_owner();
update public.settings set work_calendar_email = null;
select tests.make_appointment();

reset role;
select is_empty(
  $$ select 1 from public.outbox where kind = 'invite' $$,
  'no work address: no invite row'
);

-- Each user's invites go to their own work address.
select tests.as_stranger();
insert into public.settings (work_calendar_email) values ('stranger@example.com');
select tests.make_appointment();
reset role;
select results_eq(
  $$ select owner_id, payload ->> 'to' from public.outbox where kind = 'invite' $$,
  $$ values ('00000000-0000-4000-8000-00000000000b'::uuid, 'stranger@example.com') $$,
  'an Appointment''s invite goes to its owner''s work address'
);

select * from finish();
rollback;
