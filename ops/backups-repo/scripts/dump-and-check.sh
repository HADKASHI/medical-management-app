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
# Writes OUT only if the dump loads into the container and the row count of
# every table in `public` matches live. Prints no data and never the URL:
# psql runs with VERBOSITY=sqlstate, so an error shows only its code and line.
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

cat "$work/1-roles.sql" "$work/2-schema.sql" "$work/3-auth-users.sql" "$work/4-data.sql" >"$work/dump.sql"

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
echo "Restored row counts match live for $(wc -l <"$work/restored.txt") tables"

gzip -9 -c "$work/dump.sql" >"$OUT"
