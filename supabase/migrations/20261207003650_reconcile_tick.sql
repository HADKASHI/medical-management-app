-- Reconcile app.tick() after merging Dose Reminders (#35) and Appointment
-- Reminders / Daily Alert Time push (#36). Both slices redefined app.tick()
-- independently; this restores every step from both, in order.

create or replace function app.tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform app.generate_doses();
  perform app.mark_missed_doses();
  perform app.write_heartbeat();
  perform app.enqueue_dose_reminders();
  perform app.send_appointment_reminders();
  perform app.send_daily_alert_push();
  perform app.purge_outbox();
  perform app.request_send_outbox();
end;
$$;

revoke execute on function app.tick() from public, anon, authenticated;
