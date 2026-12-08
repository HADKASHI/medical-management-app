-- The per-minute job writes the heartbeat, and the keepalive Worker reads its
-- age with the anon key through public.heartbeat_age_seconds(), which returns
-- that one number and nothing else.
begin;
select plan(6);

select tests.at('2026-01-05 08:00 Asia/Jerusalem');
select app.tick();

select tests.as_anon();
select tests.at('2026-01-05 08:05 Asia/Jerusalem');
select is(
  public.heartbeat_age_seconds(),
  300,
  'the heartbeat RPC returns the seconds since the last tick, for anon'
);

select tests.tick_at('2026-01-05 08:05 Asia/Jerusalem');
select tests.at('2026-01-05 08:05:30 Asia/Jerusalem');
select tests.as_anon();
select is(
  public.heartbeat_age_seconds(),
  30,
  'tick updates the heartbeat'
);

reset role;
select results_eq(
  $$ select pg_catalog.format_type(p.prorettype, null), p.proretset, p.pronargs::int
     from pg_proc p
     where p.oid = 'public.heartbeat_age_seconds()'::regprocedure $$,
  $$ values ('integer'::text, false, 0) $$,
  'the heartbeat RPC takes nothing and returns one integer'
);

select ok(
  (select p.prosecdef from pg_proc p where p.oid = 'public.heartbeat_age_seconds()'::regprocedure),
  'the heartbeat RPC is security definer, so anon needs no grant on the heartbeat table'
);

-- anon reads nothing else
select is_empty(
  $$ select c.oid::regclass::text
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app')
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and pg_catalog.has_schema_privilege('anon', n.oid, 'usage')
       and pg_catalog.has_table_privilege('anon', c.oid, 'select') $$,
  'anon can read no table or view in public or app'
);

select results_eq(
  $$ select p.oid::regprocedure::text
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'app')
       and not exists (
         select 1 from pg_depend d
         where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
       )
       and pg_catalog.has_schema_privilege('anon', n.oid, 'usage')
       and pg_catalog.has_function_privilege('anon', p.oid, 'execute')
     order by 1 $$,
  $$ values ('heartbeat_age_seconds()'::text) $$,
  'anon can execute only the heartbeat RPC'
);

select * from finish();
rollback;
