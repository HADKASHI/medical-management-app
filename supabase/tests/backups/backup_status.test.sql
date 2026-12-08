-- The backup job ends each successful run by calling record_backup() over its
-- `postgres` connection. The owner reads the time back through
-- last_backup_at(), for "Last backup" in Settings and the "Backup overdue"
-- banner.
begin;
select plan(6);

select tests.as_owner();
select is(
  public.last_backup_at(),
  null::timestamptz,
  'last_backup_at() is null before any backup'
);

reset role;
select tests.at('2026-01-05 03:01 Asia/Jerusalem');
select public.record_backup();

select tests.as_owner();
select is(
  public.last_backup_at(),
  '2026-01-05 03:01 Asia/Jerusalem'::timestamptz,
  'record_backup() sets last_backup_at'
);

reset role;
select tests.at('2026-01-06 03:02 Asia/Jerusalem');
select public.record_backup();
select tests.as_owner();
select is(
  public.last_backup_at(),
  '2026-01-06 03:02 Asia/Jerusalem'::timestamptz,
  'the next record_backup() moves last_backup_at forward'
);

select tests.as_owner_aal1();
select throws_ok(
  $$ select public.last_backup_at() $$,
  '42501', null, 'last_backup_at() needs aal2'
);

select tests.as_owner();
select throws_ok(
  $$ select public.record_backup() $$,
  '42501', null, 'the owner''s session cannot record a backup'
);

select tests.as_anon();
select throws_ok(
  $$ select public.record_backup() $$,
  '42501', null, 'anon cannot record a backup'
);

select * from finish();
rollback;
