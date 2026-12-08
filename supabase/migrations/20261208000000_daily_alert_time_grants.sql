-- app.daily_alert_time() is internal: only app.send_daily_alert_push(), run by
-- the per-minute job as the database owner, reads it. 20261207003600 granted
-- it to `authenticated` by mistake, and functions are executable by `public`
-- by default; take both away. The owner's session reads its own Daily Alert
-- Time from public.settings.
revoke execute on function app.daily_alert_time(uuid) from public, anon, authenticated;
