# Backups repo files

Ready-to-copy files for the **private** `medical-management-backups` repo. They hold no data and no secrets, and nothing here runs in this public repo. The design is in [backups-export.md](../../docs/spec/backups-export.md).

| file | what it does |
|---|---|
| `.github/workflows/backup.yml` | daily at 03:00 Israel time (01:00 UTC), and on demand: dump, restore check, encrypt with age, commit `dumps/YYYY/YYYY-MM-DD.sql.age`, then `record_backup()` |
| `scripts/dump-and-check.sh` | roles, schema (`public` and `app`), the owner's `auth.users` row and the data (`--use-copy`), loaded into a throwaway Supabase Postgres container; fails unless every `public` table's row count matches live |

## Install

1. Copy both files into the backups repo at the same paths (`.github/workflows/backup.yml`, `scripts/dump-and-check.sh`) and commit them. The repo already has `age-recipients.txt` and the `SUPABASE_DB_URL` secret (#28).
2. Check the project's Postgres version (Dashboard → Settings → Infrastructure). If it isn't 17, change the `restore` service image in the workflow to the matching `public.ecr.aws/supabase/postgres` tag; the run fails on a major-version mismatch.
3. Actions → Backup → **Run workflow**. A green run adds today's `dumps/YYYY/YYYY-MM-DD.sql.age`, and Settings in the app shows "Last backup" with that time.
4. Run the [first full restore drill](../../docs/spec/backups-export.md#drills) on that dump, as in the restore runbook below.

## Notes

- **age** is the official release binary, pinned by version and SHA-256 (v1.4.0). The recipient is post-quantum (`age1pq1…`), which needs age 1.3 or newer. To upgrade, change `AGE_VERSION` and `AGE_SHA256` (the release asset's digest on GitHub).
- The restore check adds `auth.jwt()` to the throwaway container only: a real Supabase project gets it from Supabase Auth. It is not in the dump.
- psql runs with `VERBOSITY=sqlstate`, so a failed load logs only an error code, never row contents.
- TOTP factors, sessions and the rest of `auth` are not backed up. The owner enrolls TOTP again after a restore.

## Restore runbook

Follow [Restore runbook](../../docs/spec/backups-export.md#restore-runbook). The dump already contains the owner's `auth.users` row, so after step 2 (`age -d -i <private key> YYYY-MM-DD.sql.age | gunzip > restore.sql`) step 3 is one `psql -v ON_ERROR_STOP=1 -f restore.sql` through the new project's session pooler.
