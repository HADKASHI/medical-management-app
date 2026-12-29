#!/usr/bin/env bash
# Dumps the live database and checks that the dump restores, for the daily
# backup workflow (docs/spec/backups-export.md in the app repo).
#
#   SUPABASE_DB_URL    the live database (`postgres`, session pooler)
#   RESTORE_CONTAINER  id of a throwaway Supabase Postgres container, same
#                      major version as the project, password in PGPASSWORD
#   OUT                where to write the gzipped plaintext dump
#   SUPABASE           how to run the Supabase CLI (default: supabase)
#
# Writes OUT only if the dump loads into the container, the row count of every
# table in `public` matches live, and so do the API roles' permissions. Prints
# no data and never the URL: psql runs with VERBOSITY=sqlstate, so an error
# shows only its code and line.
set -euo pipefail
umask 077

: "${SUPABASE_DB_URL:?}" "${RESTORE_CONTAINER:?}" "${OUT:?}" "${PGPASSWORD:?}"
read -r -a supabase <<<"${SUPABASE:-supabase}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# psql in the restore container, which matches the project's major version.
live_psql() {
  docker exec -i -e SUPABASE_DB_URL "$RESTORE_CONTAINER" \
    sh -c 'psql "$SUPABASE_DB_URL" -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate "$@"' psql "$@"
}
restore_psql_as() {
  local user="$1"
  shift
  docker exec -i -e PGPASSWORD "$RESTORE_CONTAINER" \
    psql -h localhost -U "$user" -d postgres -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate "$@"
}
restore_psql() { restore_psql_as postgres "$@"; }

# One "table count" line per table in public.
count_rows() {
  "$@" <<'SQL'
select format('select %L || '' '' || count(*) from public.%I', c.relname, c.relname)
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by c.relname
\gexec
SQL
}

# One line per table or function in public and app, with what each API role may
# do. Objects that belong to an extension are left out.
permissions() {
  "$@" <<'SQL'
select o.name || ' ' || r.role || ' ' || coalesce(string_agg(p.priv, ',' order by p.priv) filter (where
         case when o.is_function then has_function_privilege(r.role, o.oid, p.priv)
              else has_table_privilege(r.role, o.oid, p.priv) end), 'none')
from (
  select c.oid, c.oid::regclass::text as name, false as is_function, 'pg_class'::regclass as catalog
  from pg_catalog.pg_class c
  where c.relnamespace::regnamespace::text in ('public', 'app') and c.relkind in ('r', 'p', 'v', 'm')
  union all
  select f.oid, f.oid::regprocedure::text, true, 'pg_proc'::regclass
  from pg_catalog.pg_proc f
  where f.pronamespace::regnamespace::text in ('public', 'app')
) o
cross join (values ('anon'), ('authenticated'), ('service_role')) r (role)
join (values (true, 'EXECUTE'), (false, 'SELECT'), (false, 'INSERT'), (false, 'UPDATE'), (false, 'DELETE'))
  p (is_function, priv) on p.is_function = o.is_function
where not exists (
  select 1 from pg_catalog.pg_depend d
  where d.classid = o.catalog and d.objid = o.oid and d.deptype = 'e'
)
group by o.name, r.role
order by o.name, r.role;
SQL
}

# The image initialises its own schemas before it accepts TCP connections.
for _ in $(seq 60); do
  restore_psql -c 'select 1' >/dev/null 2>&1 && break
  sleep 2
done

live_major="$(live_psql -c 'show server_version_num' | cut -c1-2)"
restore_major="$(restore_psql -c 'show server_version_num' | cut -c1-2)"
if [[ "$live_major" != "$restore_major" ]]; then
  echo "::error::The restore container runs Postgres $restore_major, the project runs $live_major"
  exit 1
fi

echo "Dumping roles, schema and data"
count_rows live_psql >"$work/live-before.txt"
"${supabase[@]}" db dump --db-url "$SUPABASE_DB_URL" --role-only -f "$work/1-roles.sql" >/dev/null
"${supabase[@]}" db dump --db-url "$SUPABASE_DB_URL" -f "$work/2-schema.sql" >/dev/null

# Grants on server parameters belong to the platform (Supabase's own services),
# not to the app, and `postgres` may not grant them, so they would stop a restore.
sed -i -E '/^GRANT .* ON PARAMETER /d' "$work/1-roles.sql"

# The migration history isn't dumped. Its versions go in a comment on the first
# line, so a restore knows which migrations to mark as applied.
live_psql >"$work/0-migrations.sql" <<'SQL'
select '-- migrations applied: ' || string_agg(version, ' ' order by version)
from supabase_migrations.schema_migrations;
SQL

# A new Supabase project grants everything created in public to the API roles by
# default, and the dump only adds grants, so without this a restore would undo
# every `revoke` in the migrations. The schema dump sets the defaults again at
# its end.
cat >"$work/1-defaults.sql" <<'SQL'
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
SQL

# `supabase db dump` leaves out grants that name one of Supabase's own schemas,
# which a function with a parameter called "auth" does by accident. So who may
# run each function is written here, from the catalog.
live_psql >"$work/2-functions.sql" <<'SQL'
begin;
set local search_path = ''; -- so every name is written with its schema
select format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role;', f.oid::regprocedure)
  || coalesce((
    select string_agg(format(' GRANT EXECUTE ON FUNCTION %s TO %s;', f.oid::regprocedure,
             case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end), '' order by a.grantee)
    from aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
    where a.privilege_type = 'EXECUTE' and a.grantee <> f.proowner), '')
from pg_catalog.pg_proc f
where f.pronamespace::regnamespace::text in ('public', 'app')
  and not exists (
    select 1 from pg_catalog.pg_depend d
    where d.classid = 'pg_proc'::regclass and d.objid = f.oid and d.deptype = 'e'
  )
order by f.oid::regprocedure::text;
commit;
SQL

# The owner's auth.users row (sign-up is off, so the only row), so the data is
# restored under the same user id that RLS checks. Written as an insert that
# fills only the columns the target's auth.users has and doesn't generate, so
# it loads into any Supabase Auth version. TOTP factors are left out.
live_psql >"$work/3-auth-users.sql" <<'SQL'
select format(
  $f$do $restore$
declare
  cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'auth' and table_name = 'users' and is_generated = 'NEVER';
  execute format(
    'insert into auth.users (%%1$s) select %%1$s from json_populate_record(null::auth.users, %%2$L) on conflict (id) do nothing',
    cols, %L
  );
end
$restore$;$f$,
  row_to_json(u)::text
)
from auth.users u;
SQL

# Only the app's own schemas: the rest of auth (sessions, TOTP factors) stays out.
"${supabase[@]}" db dump --db-url "$SUPABASE_DB_URL" --data-only --use-copy -s public,app   -f "$work/4-data.sql" >/dev/null
count_rows live_psql >"$work/live-after.txt"
permissions live_psql >"$work/live-permissions.txt"

cat "$work/0-migrations.sql" "$work/1-roles.sql" "$work/1-defaults.sql" \
  "$work/2-schema.sql" "$work/2-functions.sql" "$work/3-auth-users.sql" "$work/4-data.sql" >"$work/dump.sql"

echo "Restore check"
# A new Supabase project gets auth.jwt() from Supabase Auth, which the bare
# Postgres image doesn't run; RLS policies need it. Check only: not in the dump.
restore_psql_as supabase_admin <<'SQL'
do $$
begin
  if to_regprocedure('auth.jwt()') is null then
    create function auth.jwt() returns jsonb language sql stable as $f$
      select coalesce(
        nullif(current_setting('request.jwt.claim', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')
      )::jsonb
    $f$;
  end if;
end
$$;
SQL
if ! restore_psql -o /dev/null <"$work/dump.sql"; then
  echo "::error::The dump did not load into the throwaway Postgres"
  exit 1
fi
count_rows restore_psql >"$work/restored.txt"

if [[ ! -s "$work/restored.txt" ]]; then
  echo "::error::The restored database has no tables in public"
  exit 1
fi
# A write between the counts and the data dump (the per-minute job) can move
# a count; the restore must match live before or after the dump.
if ! cmp -s "$work/restored.txt" "$work/live-before.txt" &&
  ! cmp -s "$work/restored.txt" "$work/live-after.txt"; then
  echo "::error::Restored row counts differ from live:"
  diff "$work/live-after.txt" "$work/restored.txt" || true
  exit 1
fi
permissions restore_psql >"$work/restored-permissions.txt"
if ! cmp -s "$work/restored-permissions.txt" "$work/live-permissions.txt"; then
  echo "::error::Restored permissions differ from live:"
  diff "$work/live-permissions.txt" "$work/restored-permissions.txt" || true
  exit 1
fi
echo "Restored permissions match live"
echo "Restored row counts match live for $(wc -l <"$work/restored.txt") tables"

gzip -9 -c "$work/dump.sql" >"$OUT"
