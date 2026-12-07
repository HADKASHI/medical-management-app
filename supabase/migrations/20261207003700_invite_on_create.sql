-- Work Calendar Invite on create (ADR 0001, stack.md#invite-email): creating
-- an Appointment with send_to_work_calendar on enqueues an `invite` outbox row
-- for the owner's work address. The sender turns the row into the iMIP email.
--
-- The row holds only what is sent (privacy-security.md): the neutral title,
-- the time widened by the Travel Buffers, the work address, and the UID,
-- SEQUENCE and DTSTAMP of the ICS. Never the real title, provider, location
-- or notes.

-- The owner's work address: the only invite attendee. Unset means no invites.
alter table public.settings
  add column work_calendar_email text
    constraint work_calendar_email_valid
      check (work_calendar_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- An instant as iCalendar-ready UTC text, e.g. 2026-03-12T07:40:00Z.
create or replace function app.utc_text(at timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(utc_text.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
$$;

-- The invite payload for an Appointment, or null when it is not sent: the
-- toggle is off or the owner has no work address. `method` is REQUEST here;
-- updates and cancellations (#38) reuse this with their own method.
create or replace function app.invite_payload(appointment public.appointments, method text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'method', invite_payload.method,
    'to', s.work_calendar_email,
    'uid', appointment.invite_uid,
    'sequence', appointment.invite_sequence,
    'summary', 'Personal appointment',
    'starts_at', app.utc_text(
      appointment.starts_at - make_interval(mins => appointment.buffer_before_minutes)),
    'ends_at', app.utc_text(
      appointment.ends_at + make_interval(mins => appointment.buffer_after_minutes)),
    'dtstamp', app.utc_text(app.now())
  )
  from public.settings s
  where s.owner_id = appointment.owner_id
    and s.work_calendar_email is not null
    and appointment.send_to_work_calendar;
$$;

-- Runs as definer: the owner's session may not write the outbox directly.
create or replace function app.enqueue_invite_on_create()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb := app.invite_payload(new, 'REQUEST');
begin
  if payload is not null then
    perform app.enqueue(new.owner_id, 'invite', payload);
  end if;
  return null;
end;
$$;

create trigger enqueue_invite_on_create
after insert on public.appointments
for each row execute function app.enqueue_invite_on_create();

revoke execute on function
  app.utc_text(timestamptz),
  app.invite_payload(public.appointments, text),
  app.enqueue_invite_on_create()
from public, anon, authenticated;
