# Backups and data export

How every owner's data is backed up, restored and exported, decided in [Backups and data export](https://github.com/HADKASHI/medical-management-app/issues/13). It builds on the facts in [What does Supabase Free provide for data protection and recovery?](https://github.com/HADKASHI/medical-management-app/issues/12): Supabase Free has no backups you can download, and deleting a project is irreversible. Terms follow [GLOSSARY.md](../../GLOSSARY.md); the stack is in [stack.md](stack.md), and the privacy rules are in [privacy-security.md](privacy-security.md).

```mermaid
flowchart LR
    subgraph Private repo: medical-management-backups
        WF[Scheduled workflow<br/>daily 03:00 Israel time]
        Dumps[(dumps/YYYY/<br/>YYYY-MM-DD.sql.age)]
    end
    DB[(Supabase Postgres<br/>Frankfurt)]
    PG[Throwaway Postgres<br/>container]
    Key[age private key<br/>offline only]

    WF -- supabase db dump<br/>session pooler --> DB
    WF -- restore check --> PG
    WF -- encrypt to age public key, commit --> Dumps
    WF -- RPC: record last_backup_at --> DB
    Key -. decrypt on restore .-> Dumps
```

## Backup

### Where it runs

- In a **separate private GitHub repo**, `medical-management-backups`. That repo holds both the workflow and the encrypted dumps. Nothing from a backup touches this public repo: no files, artifacts or logs. The workflow and its script are kept here, ready to copy, in [`ops/backups-repo/`](../../ops/backups-repo/README.md).
- Each run commits that day's dump. The commit counts as repository activity, so GitHub never disables the schedule for inactivity (the 60-day rule in [ADR 0003](../adr/0003-supabase-free-with-external-keepalive.md)).
- Each run takes about a minute, well inside the free Actions minutes for private repos.

### Schedule

**Daily at 03:00 Israel time.** The cron is written in UTC, so it drifts by one hour across DST, which is harmless. At most one day of changes can be lost.

### Contents

The workflow uses `supabase db dump --db-url "$SUPABASE_DB_URL"` through the **session-mode pooler** (port 5432, IPv4; the direct host is IPv6-only on Free). It writes:

1. roles (`--role-only`),
2. the `public` and `app` schemas (`supabase db dump` with no flags),
3. their data (`--data-only --use-copy -s public,app`),
4. **every account's `auth.users` row**, so the data can be restored under the same user ids that RLS checks (`auth.uid()`). Each is written by `psql` as an insert of the columns the target's `auth.users` has, so they load into any Supabase Auth version; a data dump of the `auth` schema would also carry sessions and TOTP factors.

It also carries what a restore needs and `supabase db dump` leaves out:

- the **applied migration versions**, as a comment on the first line;
- the **permissions**. A new Supabase project grants everything created in `public` to the API roles, and a dump only adds grants, so the dump first takes those default grants away and then sets who may run each function. Without this, a restore would undo the `revoke`s in the migrations and, for example, let anyone with the public key call `claim_outbox()`.

The **pg_cron job is not in the dump** (it lives in the `cron` schema), and `app.sender_config` **is**, still pointing at the project the dump came from. The runbook handles both.

Everything is concatenated and gzipped into one file. Infrastructure tables (outbox, heartbeat, push subscriptions) are included, because leaving them out costs more effort than including them. **TOTP factors (`auth.mfa_factors`) are not included**: after a restore, each owner enrolls TOTP again. There is no Supabase Storage to back up, because the data model has no files.

### Encryption

- The dump is encrypted **on the runner** with **[age](https://age-encryption.org)** to a public-key recipient before anything is written to the repo. The plaintext never leaves the runner.
- The **age public key** lives in the backups repo as plain text. It is safe to publish.
- The **age private key** is **never in GitHub**. It is kept in two offline copies: a secure note in the project admin's password manager, and a printed copy at home stored alongside the backup TOTP factor ([privacy-security.md](privacy-security.md#auth)). Losing both makes every backup useless.

### Retention

One file per run at `dumps/YYYY/YYYY-MM-DD.sql.age`, **kept forever and never pruned**. Old dumps are the only record of rows that were later deleted. A compressed dump should be well under 100 KB, so even a few MB a year is no trouble for git.

### Credential

The backups repo holds one Actions secret, **`SUPABASE_DB_URL`**: the `postgres` connection string through the session pooler. It is protected by the private repo and GitHub 2FA, and appears in the [rotation runbook](privacy-security.md#rotation-runbook). A dedicated read-only role was rejected: it takes more setup and may not work with `supabase db dump`'s role and schema dumps.

### Restore check on every run

Before committing, the job starts a **throwaway Postgres service container** (same major version as the project), loads the plaintext dump into it, and compares the row counts of the `public` tables, and what the API roles may do with each table and function, with the live database. If the load or a comparison fails, the job fails, and nothing is committed or recorded. The container is gone when the job ends. This is the one CI exception in [privacy-security.md](privacy-security.md#production-data-stays-in-production); it adds no exposure, because the runner already holds the plaintext dump.

## Noticing a failure

- **GitHub's failed-workflow email** to the project admin covers a run that fails.
- **Overdue banner** covers runs that stop happening. A successful run ends by calling the `record_backup()` RPC, which sets `last_backup_at` in a single-row `backup_status` infrastructure table. Settings shows **"Last backup: <date>"**, and the app shows a **"Backup overdue"** banner when `last_backup_at` is more than 3 days old, using the same pattern as "Delivery problems". One backup covers all accounts, so every owner sees both.

## Restore runbook

Used after losing the project (accidental deletion, a long pause, or corruption) and in the drills below. It needs `git`, Node 24 with `pnpm`, `psql` and **age 1.3 or newer**, but not Docker. Run the commands from a clone of this repo's `main` after `pnpm install`.

On Windows, use **Git Bash**, not PowerShell or Command Prompt. `psql` comes with the PostgreSQL installer ("Command Line Tools" is enough); if it isn't found, add its folder with `export PATH="$PATH:/c/Program Files/PostgreSQL/17/bin"`.

1. Create a new Supabase Free project in **Frankfurt (`eu-central-1`)**, with the same Postgres major version as the old one and a database password of **letters and digits only** (it goes into a URL). Copy its **session pooler** connection string (Connect → Session pooler, port 5432), then:

   ```sh
   read -rs DB && export DB   # paste the connection string, with the password in it
   ```

2. Pull the latest dump from the backups repo and decrypt it. `-i -` reads the private key from the terminal, so it is never saved to a file: paste the `AGE-SECRET-KEY-PQ-1…` line, press Enter, then Ctrl-D.

   ```sh
   age -d -i - YYYY-MM-DD.sql.age > restore.sql.gz && gunzip restore.sql.gz
   head -1 restore.sql        # must start with "-- migrations applied:"
   ```

   Stop if that line is missing: an empty file would "load" without an error, and a dump from before that line was added restores with [too many permissions](#contents).

3. Load it. It holds roles, schema, permissions and data as of that day, and every account's `auth.users` row goes in with its original id. It is one transaction, so a failure leaves nothing behind.

   ```sh
   psql "$DB" -X -q -o /dev/null -v ON_ERROR_STOP=1 --single-transaction -f restore.sql && echo LOADED
   psql "$DB" -c "delete from app.sender_config"
   ```

   The second command stops the new project from calling the old one's `send-outbox`.

4. Mark the migrations **listed in the dump** as applied, then push any newer ones. Don't go by the dates in the file names: a migration can be deployed after that day's dump.

   ```sh
   pnpm supabase migration repair --db-url "$DB" --status applied $(head -1 restore.sql | tr -d '\r' | sed 's/.*: //')
   pnpm supabase db push --db-url "$DB"
   ```

5. Turn off public sign-ups (Authentication → Sign In / Providers), sign in with the usual email and password, and **enroll TOTP again** (both factors). Every other owner does the same at their next sign-in, once step 6 is done.
6. Point the app at the new project: frontend env vars, Edge Function secrets, the keepalive Worker's secrets, `SUPABASE_DB_URL` in the backups repo, and the GitHub Actions secrets in this repo. Redeploy the functions. Then, in the SQL editor, set the sender and start the per-minute job, which the dump doesn't include:

   ```sql
   insert into app.sender_config (url, auth_header) values
     ('https://<project-ref>.supabase.co/functions/v1/send-outbox', 'Bearer <SEND_OUTBOX_TOKEN>');
   select cron.schedule('app-tick', '* * * * *', 'select app.tick()');
   ```

7. Each device signs in again and subscribes to push again.
8. Delete `restore.sql` and any local copy of the decrypted data. Empty the Recycle Bin or Trash if they went there.

### Drills

- **Every run:** the automated restore check above.
- **Full manual drill** of the runbook into a fresh Supabase project: once at **go-live**, then **once a year**. It covers steps 1–5 and 8; **skip steps 6 and 7**, so the drill project never sends pushes or invites. To sign in, run the app locally with the drill project's URL and publishable key in `.env.local`. Delete the drill project, `restore.sql` and `.env.local` afterwards.

## Data Export

- **"Export all data"** in Settings downloads one JSON file, `medical-export-YYYY-MM-DD.json`.
- It is produced by one RPC (`export_all_data()`, `security invoker`, so RLS and the `aal2` rule apply and it holds only the signed-in owner's data) and saved by the PWA as a file.
- It contains **every domain table**, including Archived items and all history. Infrastructure tables (outbox, heartbeat, push subscriptions, backup status) are left out.
- Shape:

  ```json
  {
    "format_version": 1,
    "exported_at": "2026-01-01T09:00:00Z",
    "stock_items": [{ "id": "…", "name": "Medication A", "quantity": 30 }],
    "doses": [],
    "authorizations": []
  }
  ```

  One array per domain table, with rows as stored (UTC timestamps, ids, foreign keys).
- **No CSV**, and **no import**. Restoring is done from a backup, using the runbook. Readable summaries for people belong to the reports.

## Admin checklist

For the project admin, added to the [stack admin checklist](stack.md#admin-checklist-purchases-and-sign-ups):

1. Create the **private** repo `medical-management-backups`.
2. Generate an **age key pair**: commit the public key to that repo, and store the private key as a password-manager note plus a printed copy.
3. Add `SUPABASE_DB_URL` (session pooler, `postgres` role) as an Actions secret in that repo.
4. Run the first full restore drill at go-live.
