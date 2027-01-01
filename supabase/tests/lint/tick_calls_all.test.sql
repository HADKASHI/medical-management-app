-- Guard: app.tick() must call every per-minute step. Slices that each
-- `create or replace` app.tick() can silently drop each other's lines.
begin;
select plan(8);

create temporary table tick_def as
select pg_get_functiondef('app.tick()'::regprocedure) as def;

select ok((select def from tick_def) like '%perform app.generate_doses();%', 'tick generates doses');
select ok((select def from tick_def) like '%perform app.end_confirmation_windows();%', 'tick ends Confirmation Windows');
select ok((select def from tick_def) like '%perform app.write_heartbeat();%', 'tick writes the heartbeat');
select ok((select def from tick_def) like '%perform app.enqueue_dose_reminders();%', 'tick enqueues dose reminders');
select ok((select def from tick_def) like '%perform app.send_appointment_reminders();%', 'tick sends appointment reminders');
select ok((select def from tick_def) like '%perform app.send_daily_alert_push();%', 'tick sends the daily alert push');
select ok((select def from tick_def) like '%perform app.purge_outbox();%', 'tick purges the outbox');
select ok((select def from tick_def) like '%perform app.request_send_outbox();%', 'tick requests an outbox send');

select * from finish();
rollback;
