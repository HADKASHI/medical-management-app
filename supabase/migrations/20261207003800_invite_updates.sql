-- Work Calendar Invite updates and cancellations (ADR 0001, #38). The POC on
-- #33 proved work Outlook applies them to the existing event: a REQUEST with
-- the same UID and a higher SEQUENCE moves it, a CANCEL removes it.
--
-- Edits and deletes go straight to the table and cancelling goes through
-- cancel_appointment(), so triggers decide what is sent. For an Appointment
-- on the work calendar:
--   * a change to what the invite shows (the time widened by the Travel
--     Buffers) sends a REQUEST; title, notes, provider, location and Visit
--     Summary changes send nothing, since the invite never shows them;
--   * cancelling it, deleting it or turning "send to work calendar" off
--     sends a CANCEL.
-- Turning the toggle back on sends a REQUEST again. Each one sent bumps
-- invite_sequence first; only these triggers raise it. The owner's session
-- cannot write invite_sequence or on_work_calendar because neither is in the
-- column grants on public.appointments (20261105000000_rpc_only_writes.sql,
-- "grant insert (...), update (...) on public.appointments"); invite_on_update
-- also resets both to their old values.
-- An Appointment never sent (opted out, or no work address at the time)
-- sends nothing until the toggle puts it on the work calendar.
-- invite_payload and invite_on_update are redefined (and the last rule
-- widened) in 20261208000100_invite_window_address_set.sql.

-- Whether the work calendar holds this Appointment's event: the last invite
-- enqueued for it was a REQUEST. Server-owned: the owner's session has no
-- column grant on it.
alter table public.appointments
  add column on_work_calendar boolean not null default false;

-- A CANCEL is sent whatever the toggle says (turning it off is one reason to
-- send it); a REQUEST still needs the toggle on. Both need the work address.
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
    and (appointment.send_to_work_calendar or invite_payload.method = 'CANCEL');
$$;

-- On create: on the work calendar exactly when the REQUEST is enqueued
-- (enqueue_invite_on_create, after insert).
create or replace function app.mark_on_work_calendar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.on_work_calendar := app.invite_payload(new, 'REQUEST') is not null;
  return new;
end;
$$;

create trigger mark_on_work_calendar
before insert on public.appointments
for each row execute function app.mark_on_work_calendar();

-- Bumps the sequence, enqueues `method` for `appointment` and returns the row
-- as sent; returns it unchanged when there is no work address to send to.
create or replace function app.send_invite(appointment public.appointments, method text)
returns public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  sent public.appointments := appointment;
  payload jsonb;
begin
  sent.invite_sequence := appointment.invite_sequence + 1;
  payload := app.invite_payload(sent, method);
  if payload is null then
    return appointment;
  end if;
  perform app.enqueue(appointment.owner_id, 'invite', payload);
  sent.on_work_calendar := method = 'REQUEST';
  return sent;
end;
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
  elsif not old.on_work_calendar and wanted and not old.send_to_work_calendar then
    -- turned back on
    return app.send_invite(new, 'REQUEST');
  elsif old.on_work_calendar
    and (new.starts_at - make_interval(mins => new.buffer_before_minutes),
         new.ends_at + make_interval(mins => new.buffer_after_minutes))
      is distinct from
        (old.starts_at - make_interval(mins => old.buffer_before_minutes),
         old.ends_at + make_interval(mins => old.buffer_after_minutes)) then
    return app.send_invite(new, 'REQUEST');
  end if;
  return new;
end;
$$;

create trigger invite_on_update
before update on public.appointments
for each row execute function app.invite_on_update();

create or replace function app.invite_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.on_work_calendar then
    perform app.send_invite(old, 'CANCEL');
  end if;
  return null;
end;
$$;

create trigger invite_on_delete
after delete on public.appointments
for each row execute function app.invite_on_delete();

revoke execute on function
  app.mark_on_work_calendar(),
  app.send_invite(public.appointments, text),
  app.invite_on_update(),
  app.invite_on_delete()
from public, anon, authenticated;
