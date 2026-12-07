-- Push foundation (stack.md#push, ADR 0004): push subscriptions, the outbox,
-- the sender's claim/record RPCs, Delivery problems, outbox retention, and the
-- per-minute job's pg_net call to the `send-outbox` Edge Function.
--
-- Clients read their own rows under RLS and write only through RPCs. The
-- sender Edge Function claims and records rows with the service-role key.

create extension if not exists pg_net;

-- Push subscriptions ----------------------------------------------------------------

-- One row per installed device/browser. app_origin is the app's origin on that
-- device, used for the absolute `navigate` URL in Declarative Web Push.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  app_origin text not null,
  label text,
  created_at timestamptz not null default app.now(),
  last_success_at timestamptz
);

select app.protect_owned_table('public.push_subscriptions');
revoke insert, update, delete on public.push_subscriptions from authenticated;

-- Subscribe this device (from a user tap). Saving a known endpoint again
-- updates its keys; an endpoint can belong to one user only.
create or replace function public.save_push_subscription(
  endpoint text,
  p256dh text,
  auth text,
  app_origin text,
  label text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  saved uuid;
begin
  if app_origin !~ '^https?://[^/?#]+$' then
    raise exception 'app_origin must be an http(s) origin' using errcode = '22023';
  end if;
  insert into public.push_subscriptions as s (owner_id, endpoint, p256dh, auth, app_origin, label)
  values (owner, save_push_subscription.endpoint, save_push_subscription.p256dh,
          save_push_subscription.auth, save_push_subscription.app_origin,
          save_push_subscription.label)
  on conflict on constraint push_subscriptions_endpoint_key do update
    set p256dh = excluded.p256dh, auth = excluded.auth,
        app_origin = excluded.app_origin, label = excluded.label
    where s.owner_id = owner
  returning s.id into saved;
  if saved is null then
    raise exception 'Push subscription belongs to another user' using errcode = '42501';
  end if;
  return saved;
end;
$$;

-- Sign out: this device's row.
create or replace function public.remove_push_subscription(endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
begin
  delete from public.push_subscriptions s
  where s.owner_id = owner and s.endpoint = remove_push_subscription.endpoint;
end;
$$;

-- Sign out everywhere: every row of the owner's.
create or replace function public.remove_all_push_subscriptions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
begin
  delete from public.push_subscriptions s where s.owner_id = owner;
end;
$$;

-- Outbox ------------------------------------------------------------------------------

create type public.outbox_kind as enum ('push', 'invite');
create type public.outbox_status as enum ('pending', 'sending', 'sent', 'failed');

-- Pending outbound messages. payload holds only what is sent
-- (privacy-security.md#outbox-and-logs): for `push`, {title, body, url}.
create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.outbox_kind not null,
  payload jsonb not null,
  status public.outbox_status not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default app.now(),
  next_attempt_at timestamptz not null default app.now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  failed_at timestamptz
);

create index outbox_due_idx on public.outbox (next_attempt_at) where status in ('pending', 'sending');

select app.protect_owned_table('public.outbox');
revoke insert, update, delete on public.outbox from authenticated;

-- The "Delivery problems" banner: pushes and invites that permanently failed.
create view public.delivery_problems
with (security_invoker = true) as
select o.id, o.kind, o.last_error, o.failed_at
from public.outbox o
where o.status = 'failed';

revoke all on public.delivery_problems from anon;
grant select on public.delivery_problems to authenticated;

-- Enqueue a message for `owner`. Later slices enqueue Reminders and invites
-- through these.
create or replace function app.enqueue(owner uuid, kind public.outbox_kind, payload jsonb)
returns uuid
language sql
set search_path = ''
as $$
  insert into public.outbox (owner_id, kind, payload)
  values (enqueue.owner, enqueue.kind, enqueue.payload)
  returning id;
$$;

-- A push: lock-screen title and body (keep them minimal, privacy-security.md)
-- and the app path the tap opens.
create or replace function app.enqueue_push(owner uuid, title text, body text, url text)
returns uuid
language sql
set search_path = ''
as $$
  select app.enqueue(
    enqueue_push.owner,
    'push',
    jsonb_strip_nulls(jsonb_build_object('title', title, 'body', body, 'url', url))
  );
$$;

-- Rows the sender should pick up now: due pending rows, and claims the sender
-- never reported on within 5 minutes.
create or replace function app.outbox_due(o public.outbox)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (o.status = 'pending' and o.next_attempt_at <= app.now())
      or (o.status = 'sending' and o.claimed_at <= app.now() - interval '5 minutes');
$$;

-- The sender claims due rows: each claim counts an attempt. Push rows carry
-- the owner's subscriptions. `for update skip locked` keeps concurrent claims
-- exclusive.
create or replace function public.claim_outbox(max_rows integer default 20)
returns table (
  id uuid,
  kind public.outbox_kind,
  payload jsonb,
  attempts integer,
  subscriptions jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select o.id
    from public.outbox o
    where app.outbox_due(o)
    order by o.next_attempt_at
    limit claim_outbox.max_rows
    for update skip locked
  ),
  claimed as (
    update public.outbox o
    set status = 'sending', attempts = o.attempts + 1, claimed_at = app.now()
    from due
    where o.id = due.id
    returning o.*
  )
  select c.id, c.kind, c.payload, c.attempts,
         case when c.kind = 'push' then coalesce(
           (select jsonb_agg(jsonb_build_object(
                     'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh,
                     'auth', s.auth, 'app_origin', s.app_origin) order by s.created_at)
            from public.push_subscriptions s
            where s.owner_id = c.owner_id),
           '[]'::jsonb)
         end
  from claimed c;
end;
$$;

-- The sender reports one claimed row. No error: sent. An error: retried after
-- 1, 2, 4, 8 minutes, and permanently failed after the 5th attempt. Gone
-- subscriptions (404/410) are deleted; delivered ones record their success.
create or replace function public.record_outbox_result(
  outbox_id uuid,
  error text default null,
  gone_subscription_ids uuid[] default '{}',
  delivered_subscription_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_attempts constant integer := 5;
  now_ timestamptz := app.now();
begin
  delete from public.push_subscriptions s
  where s.id = any (record_outbox_result.gone_subscription_ids);

  update public.push_subscriptions s
  set last_success_at = now_
  where s.id = any (record_outbox_result.delivered_subscription_ids);

  update public.outbox o
  set status = case
        when record_outbox_result.error is null then 'sent'
        when o.attempts >= max_attempts then 'failed'
        else 'pending'
      end::public.outbox_status,
      last_error = record_outbox_result.error,
      sent_at = case when record_outbox_result.error is null then now_ end,
      failed_at = case
        when record_outbox_result.error is not null and o.attempts >= max_attempts then now_
      end,
      next_attempt_at = case
        when record_outbox_result.error is not null
          then now_ + interval '1 minute' * power(2, greatest(o.attempts - 1, 0))
        else o.next_attempt_at
      end,
      claimed_at = null
  where o.id = record_outbox_result.outbox_id
    and o.status = 'sending';
end;
$$;

-- Dismissing the banner deletes the failed rows (privacy-security.md).
create or replace function public.dismiss_delivery_problems()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
begin
  delete from public.outbox o where o.owner_id = owner and o.status = 'failed';
end;
$$;

-- Retention: sent rows go 30 days after sending.
create or replace function app.purge_outbox()
returns void
language sql
set search_path = ''
as $$
  delete from public.outbox o
  where o.status = 'sent' and o.sent_at <= app.now() - interval '30 days';
$$;

-- Calling the sender ----------------------------------------------------------------

-- Where the per-minute job reaches the `send-outbox` Edge Function. Empty by
-- default, so local stacks and tests never call out; set once after deploy:
--   insert into app.sender_config (url, auth_header) values
--     ('https://<project-ref>.supabase.co/functions/v1/send-outbox', 'Bearer <anon key>');
create table app.sender_config (
  id boolean primary key default true check (id), -- at most one row
  url text not null,
  auth_header text not null
);

revoke all on app.sender_config from public, anon, authenticated;

-- Ask the sender to drain the outbox when anything is due. pg_net queues the
-- request and sends it after commit.
create or replace function app.request_send_outbox()
returns void
language plpgsql
set search_path = ''
as $$
declare
  cfg app.sender_config;
begin
  select * into cfg from app.sender_config c where c.id;
  if not found then
    return;
  end if;
  if not exists (select 1 from public.outbox o where app.outbox_due(o)) then
    return;
  end if;
  perform net.http_post(
    url := cfg.url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', cfg.auth_header),
    timeout_milliseconds := 10000
  );
end;
$$;

-- Settings → "Send test notification": a push to every device, sent at once.
create or replace function public.send_test_notification()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := app.signed_in_owner();
  queued uuid;
begin
  queued := app.enqueue_push(owner, 'Test notification', 'Notifications are working.', '/settings');
  perform app.request_send_outbox();
  return queued;
end;
$$;

create or replace function app.tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform app.generate_doses();
  perform app.mark_missed_doses();
  perform app.write_heartbeat();
  perform app.purge_outbox();
  perform app.request_send_outbox();
end;
$$;

-- Grants ----------------------------------------------------------------------------

revoke execute on function
  app.tick(),
  app.enqueue(uuid, public.outbox_kind, jsonb),
  app.enqueue_push(uuid, text, text, text),
  app.outbox_due(public.outbox),
  app.purge_outbox(),
  app.request_send_outbox(),
  public.save_push_subscription(text, text, text, text, text),
  public.remove_push_subscription(text),
  public.remove_all_push_subscriptions(),
  public.send_test_notification(),
  public.dismiss_delivery_problems(),
  public.claim_outbox(integer),
  public.record_outbox_result(uuid, text, uuid[], uuid[])
from public, anon, authenticated;

grant execute on function
  public.save_push_subscription(text, text, text, text, text),
  public.remove_push_subscription(text),
  public.remove_all_push_subscriptions(),
  public.send_test_notification(),
  public.dismiss_delivery_problems()
to authenticated;

-- Only the sender Edge Function (service-role key) claims and records.
grant execute on function
  public.claim_outbox(integer),
  public.record_outbox_result(uuid, text, uuid[], uuid[])
to service_role;
