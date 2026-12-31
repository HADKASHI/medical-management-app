-- Work Calendar Invites carry the Appointment's Title (ADR 0008, #75), not the
-- fixed "Personal appointment".
--
-- Redefines app.invite_payload(), app.mark_on_work_calendar(),
-- app.send_invite() and app.invite_on_update() from 20261207003800 and
-- 20261208000100, keeping all they did. New here:
--   * a REQUEST shows app.invite_title() of the current Title;
--   * for an Appointment on the work calendar, a change to that sends a
--     REQUEST, as a change to the blocked time does;
--   * a CANCEL shows the title last sent, so it never reveals a new one.
-- Provider, location, notes and Visit Summary are still never sent.

-- The title the last REQUEST showed. Server-owned: the owner's session has no
-- column grant on it. Every existing row starts as "Personal appointment",
-- which is what was sent until now; the default does that without firing the
-- update triggers, so this migration sends nothing. An Appointment already on
-- the work calendar gets its Title with its next Title, time or Travel Buffer
-- change.
alter table public.appointments
  add column last_invite_title text default 'Personal appointment';
alter table public.appointments
  alter column last_invite_title drop default;

-- What an invite shows of a Title: line breaks become spaces, and it is cut to
-- 200 characters. The Appointment keeps its full Title.
create or replace function app.invite_title(title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(invite_title.title, '[\r\n]+', ' ', 'g')), 200);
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
    'summary', case invite_payload.method
      when 'CANCEL' then appointment.last_invite_title
      else app.invite_title(appointment.title)
    end,
    'starts_at', app.utc_text(w.starts_at),
    'ends_at', app.utc_text(w.ends_at),
    'dtstamp', app.utc_text(app.now())
  )
  from public.settings s, app.invite_window(appointment) w
  where s.owner_id = appointment.owner_id
    and s.work_calendar_email is not null
    and (appointment.send_to_work_calendar or invite_payload.method = 'CANCEL');
$$;

create or replace function app.mark_on_work_calendar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb := app.invite_payload(new, 'REQUEST');
begin
  new.on_work_calendar := payload is not null;
  new.last_invite_title := payload ->> 'summary';
  return new;
end;
$$;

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
  sent.last_invite_title := payload ->> 'summary';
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
  -- These columns are not the owner's to write; keep them as the server left them.
  new.on_work_calendar := old.on_work_calendar;
  new.invite_sequence := old.invite_sequence;
  new.last_invite_title := old.last_invite_title;

  if old.on_work_calendar and not wanted then
    return app.send_invite(new, 'CANCEL');
  elsif not old.on_work_calendar and wanted
    and (not old.send_to_work_calendar or new.starts_at > app.now()) then
    -- turned back on, or edited while not yet sent; send_invite does nothing
    -- without a work address
    return app.send_invite(new, 'REQUEST');
  elsif old.on_work_calendar
    and (app.invite_window(new) is distinct from app.invite_window(old)
      or app.invite_title(new.title) is distinct from app.invite_title(old.title)) then
    return app.send_invite(new, 'REQUEST');
  end if;
  return new;
end;
$$;

revoke execute on function app.invite_title(text) from public, anon, authenticated;
