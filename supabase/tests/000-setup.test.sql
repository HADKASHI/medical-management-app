-- Test-only helpers. Runs first (sorted name) and is never a migration, so
-- production never has the `tests` schema; `supabase db reset` removes it.
-- Everything here is created outside a transaction so later test files see it.

create extension if not exists pgtap with schema extensions;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

-- Set the clock that app.now() reads, for the rest of the current transaction.
-- Every test file runs inside begin; ... rollback;, so the clock never leaks.
create or replace function tests.at(at timestamptz)
returns timestamptz
language sql
as $$
  select set_config('app.now', at::text, true)::timestamptz;
$$;

-- Act as a signed-in user for the rest of the current transaction: switch to
-- the `authenticated` role with `request.jwt.claims` for that user at the given
-- assurance level. Creates the user in auth.users on first use. Callable from
-- any role in a test because `reset role` returns to the session user first.
create or replace function tests.as_user(user_id uuid, email text, aal text)
returns void
language plpgsql
as $$
begin
  reset role;
  insert into auth.users (id, email, aud, role)
  values (user_id, email, 'authenticated', 'authenticated')
  on conflict (id) do nothing;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_id, 'email', email, 'role', 'authenticated', 'aal', aal)::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end;
$$;

-- The owner after password + TOTP (aal2): the only session that sees data.
create or replace function tests.as_owner()
returns void
language sql
as $$ select tests.as_user('00000000-0000-4000-8000-00000000000a', 'user@example.com', 'aal2') $$;

-- The owner after the password step only (aal1): may only enrol or verify a factor.
create or replace function tests.as_owner_aal1()
returns void
language sql
as $$ select tests.as_user('00000000-0000-4000-8000-00000000000a', 'user@example.com', 'aal1') $$;

-- Another owner, signed in with full aal2: must never reach the first one's
-- data.
create or replace function tests.as_stranger()
returns void
language sql
as $$ select tests.as_user('00000000-0000-4000-8000-00000000000b', 'stranger@example.com', 'aal2') $$;

-- Anyone holding only the anon (publishable) key, e.g. the keepalive Worker.
create or replace function tests.as_anon()
returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;

-- Builders: insert a valid row as the current role, taking only what the test
-- cares about, and return its id. plpgsql so they bind late to the schema.

-- A Stock Item for the signed-in user, inserted behind create_stock_item() (the
-- client can't insert it directly), so it has no Dose Schedule until
-- tests.make_schedule() gives it one.
create or replace function tests.make_stock_item(
  name text default 'Medication A',
  kind public.stock_item_kind default 'medication',
  quantity numeric default 30,
  low_stock_threshold numeric default 0,
  pack_size numeric default null,
  unit text default 'pill'
)
returns uuid
language plpgsql
security definer
as $$
declare
  new_id uuid;
begin
  insert into public.stock_items (owner_id, name, kind, unit, quantity, low_stock_threshold, pack_size)
  values (
    auth.uid(), make_stock_item.name, make_stock_item.kind, make_stock_item.unit,
    make_stock_item.quantity, make_stock_item.low_stock_threshold, make_stock_item.pack_size
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- An Authorization; `renews` makes it the Renewal of that one.
create or replace function tests.make_authorization(
  type public.authorization_type default 'prescription',
  reference_number text default 'RX-1001',
  stock_item uuid default null,
  expires_on date default '2026-06-01',
  renews uuid default null
)
returns uuid
language plpgsql
as $$
declare
  new_id uuid;
begin
  insert into public.authorizations
    (type, reference_number, covers, stock_item_id, expires_on, renews_authorization_id)
  values (
    make_authorization.type, make_authorization.reference_number, 'Medication A, 3 months',
    make_authorization.stock_item, make_authorization.expires_on, make_authorization.renews
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- A Dose Schedule version through save_dose_schedule(), one Unit at each time.
create or replace function tests.make_schedule(
  stock_item uuid,
  times text[] default '{08:00}',
  pattern public.dose_schedule_pattern default 'daily',
  weekdays smallint[] default null,
  interval_days int default null,
  effective_from date default null
)
returns uuid
language plpgsql
as $$
begin
  return (
    public.save_dose_schedule(
      stock_item_id => stock_item,
      pattern => make_schedule.pattern,
      times => coalesce(
        (select jsonb_agg(jsonb_build_object('time_of_day', t, 'amount', 1))
         from unnest(make_schedule.times) t),
        '[]'::jsonb
      ),
      weekdays => make_schedule.weekdays,
      interval_days => make_schedule.interval_days,
      effective_from => make_schedule.effective_from
    )
  ).id;
end;
$$;

-- An Appointment, one hour by default.
create or replace function tests.make_appointment(
  starts_at timestamptz default '2026-03-12 10:00+02',
  ends_at timestamptz default null,
  title text default 'Physiotherapy'
)
returns uuid
language plpgsql
as $$
declare
  new_id uuid;
begin
  insert into public.appointments (title, starts_at, ends_at)
  values (
    make_appointment.title,
    make_appointment.starts_at,
    coalesce(make_appointment.ends_at, make_appointment.starts_at + interval '1 hour')
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- A Stock Item with a single Dose, due at the given time.
create or replace function tests.make_single_dose(
  name text, due_at timestamptz, kind public.stock_item_kind default 'medication'
) returns void
language plpgsql as $$
declare
  due_local timestamp := due_at at time zone 'Asia/Jerusalem';
begin
  perform tests.at(due_at - interval '1 day');
  perform tests.make_schedule(tests.make_stock_item(name => make_single_dose.name, kind => make_single_dose.kind),
    times => array[to_char(due_local, 'HH24:MI')],
    pattern => 'every_n_days', interval_days => 365, effective_from => due_local::date);
end;
$$;

-- The only Dose of the Stock Item with this name.
create or replace function tests.dose_id(name text) returns uuid
language sql as $$
  select d.id from public.doses d join public.stock_items i on i.id = d.stock_item_id
  where i.name = dose_id.name;
$$;

-- Taken or Skip for a Dose through answer_dose(), tapped now unless told
-- otherwise. Finds the Dose as the current role, so only its owner can use it.
create or replace function tests.answer(
  dose_id uuid, status public.dose_status, tapped_at timestamptz default null
)
returns jsonb
language plpgsql
as $$
declare
  dose public.doses;
begin
  select * into strict dose from public.doses d where d.id = answer.dose_id;
  return public.answer_dose(
    answer_id => gen_random_uuid(),
    status => answer.status,
    tapped_at => coalesce(answer.tapped_at, app.now()),
    dose_schedule_id => dose.dose_schedule_id,
    due_at => dose.due_at
  );
end;
$$;

-- An As Needed Dose through answer_as_needed_dose(), taken now.
create or replace function tests.log_as_needed(stock_item uuid, amount numeric default 1)
returns jsonb
language plpgsql
as $$
begin
  return public.answer_as_needed_dose(
    answer_id => gen_random_uuid(),
    stock_item_id => stock_item,
    amount => log_as_needed.amount,
    tapped_at => app.now()
  );
end;
$$;

-- Set a Stock Item's quantity behind the RPCs (quantity is written only by a
-- taken Dose, a Restock or a Stock Count), e.g. to reach a negative quantity.
create or replace function tests.set_quantity(stock_item uuid, quantity numeric)
returns void
language sql
security definer
as $$
  update public.stock_items set quantity = set_quantity.quantity where id = set_quantity.stock_item;
$$;

-- One minute of the per-minute job at the given time, run as the cron job's
-- role. Returns to the owner afterwards so the test keeps reading under RLS.
create or replace function tests.tick_at(at timestamptz)
returns void
language plpgsql
as $$
begin
  perform tests.at(at);
  reset role;
  perform app.tick();
  perform tests.as_owner();
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

begin;
select plan(5);
select has_function('tests', 'at', array['timestamp with time zone'], 'tests.at(timestamptz) exists');
select has_function('tests', 'as_owner', 'tests.as_owner() exists');
select has_function('tests', 'as_owner_aal1', 'tests.as_owner_aal1() exists');
select has_function('tests', 'as_stranger', 'tests.as_stranger() exists');
select has_function('tests', 'as_anon', 'tests.as_anon() exists');
select * from finish();
rollback;
