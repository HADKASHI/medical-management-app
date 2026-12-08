-- Work Calendar Invites: one definition of the blocked time, and invites for
-- Appointments that were not on the work calendar when they should be.
--
-- Redefines app.invite_payload() and app.invite_on_update() from
-- 20261207003700 and 20261207003800, keeping all they did:
--   * the payload holds only the neutral title, the blocked time, the work
--     address and the ICS UID, SEQUENCE and DTSTAMP; a REQUEST needs the
--     toggle on, a CANCEL is sent whatever the toggle says, both need the
--     work address;
--   * for an Appointment on the work calendar, a change to the blocked time
--     sends a REQUEST; cancelling it or turning the toggle off sends a CANCEL;
--     turning the toggle back on sends a REQUEST; other edits send nothing;
--   * on_work_calendar and invite_sequence are the server's, never the owner's.
-- New here (data-model.md#appointments):
--   * any edit to a future Appointment that wants to be on the work calendar
--     (toggle on, not cancelled) but is not, sends the REQUEST while a work
--     address is set;
--   * setting the work address (from none) sends the REQUEST for every such
--     future Appointment of that owner. Past Appointments are never sent
--     retroactively.

-- The time an Appointment's invite blocks: the Appointment widened by its
-- Travel Buffers.
create or replace function app.invite_window(
  appointment public.appointments,
  out starts_at timestamptz,
  out ends_at timestamptz
)
language sql
immutable
set search_path = ''
as $$
  select appointment.starts_at - make_interval(mins => appointment.buffer_before_minutes),
         appointment.ends_at + make_interval(mins => appointment.buffer_after_minutes);
$$;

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
    'starts_at', app.utc_text(w.starts_at),
    'ends_at', app.utc_text(w.ends_at),
    'dtstamp', app.utc_text(app.now())
  )
  from public.settings s, app.invite_window(appointment) w
  where s.owner_id = appointment.owner_id
    and s.work_calendar_email is not null
    and (appointment.send_to_work_calendar or invite_payload.method = 'CANCEL');
$$;

create or replace function app.invite_on_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted boolean := new.send_to_work_calendar and new.cancelled_at is null;
begin
  -- Neither column is the owner's to write; keep them as the server left them.
  new.on_work_calendar := old.on_work_calendar;
  new.invite_sequence := old.invite_sequence;

  if old.on_work_calendar and not wanted then
    return app.send_invite(new, 'CANCEL');
  elsif not old.on_work_calendar and wanted
    and (not old.send_to_work_calendar or new.starts_at > app.now()) then
    -- turned back on, or edited while not yet sent; send_invite does nothing
    -- without a work address
    return app.send_invite(new, 'REQUEST');
  elsif old.on_work_calendar
    and app.invite_window(new) is distinct from app.invite_window(old) then
    return app.send_invite(new, 'REQUEST');
  end if;
  return new;
end;
$$;

-- Setting the work address (from none): touch every future Appointment of the
-- owner that wants to be on the work calendar and is not; invite_on_update
-- sends each. Changing one address to another sends nothing.
create or replace function app.invite_on_address_set()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.work_calendar_email is not null then
    return null;
  end if;
  update public.appointments a
  set send_to_work_calendar = a.send_to_work_calendar
  where a.owner_id = new.owner_id
    and a.send_to_work_calendar
    and a.cancelled_at is null
    and not a.on_work_calendar
    and a.starts_at > app.now();
  return null;
end;
$$;

create trigger invite_on_address_set
after insert or update of work_calendar_email on public.settings
for each row
when (new.work_calendar_email is not null)
execute function app.invite_on_address_set();

revoke execute on function
  app.invite_window(public.appointments),
  app.invite_payload(public.appointments, text),
  app.invite_on_update(),
  app.invite_on_address_set()
from public, anon, authenticated;
