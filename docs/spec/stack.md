# Stack

The technology choices for the app, decided in [Stack choice](https://github.com/HADKASHI/medical-management-app/issues/6). Domain terms follow [GLOSSARY.md](../../GLOSSARY.md); the domain schema is in [data-model.md](data-model.md). Lock-in decisions are recorded in [ADR 0003](../adr/0003-supabase-free-with-external-keepalive.md), [ADR 0004](../adr/0004-domain-logic-in-postgres-with-outbox.md), [ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md) and [ADR 0006](../adr/0006-offline-dose-logging.md).

```mermaid
flowchart LR
    subgraph Phone/desktop
        PWA[React PWA<br/>service worker]
    end
    subgraph Cloudflare
        Static[Static assets<br/>frontend hosting]
        KA[Keepalive Worker<br/>hourly Cron Trigger]
    end
    subgraph Supabase Free - Frankfurt
        DB[(Postgres<br/>RLS + RPC functions)]
        Cron[pg_cron<br/>every minute]
        Outbox[(outbox)]
        EF[Edge Function<br/>sender]
        Auth[Supabase Auth]
    end
    Push[Push services<br/>APNs etc.]
    Resend[Resend API]
    Outlook[Work Outlook<br/>calendar]

    Static --> PWA
    PWA -- supabase-js --> DB
    PWA --> Auth
    Cron -- SQL: generate Doses, end Confirmation Windows, enqueue --> Outbox
    Cron -- HTTP --> EF
    EF -- drain --> Outbox
    EF -- VAPID Web Push --> Push --> PWA
    EF -- iMIP invite --> Resend --> Outlook
    KA -- query + heartbeat check --> DB
    KA -- alert on failure --> Resend
```

## Summary

| Area | Choice |
|---|---|
| Language | TypeScript everywhere (frontend, Edge Functions on Deno, Worker) |
| Frontend | React + Vite single-page app, no server rendering |
| Routing | React Router |
| Server state | TanStack Query over `supabase-js`, cache persisted to IndexedDB |
| Offline | Read-only, except Dose logging through a queue on the device ([ADR 0006](../adr/0006-offline-dose-logging.md)) |
| UI | Tailwind CSS + shadcn/ui (Radix) |
| Dates | UTC `timestamptz` in storage; display in `Asia/Jerusalem` with `date-fns` + `@date-fns/tz` |
| PWA | `vite-plugin-pwa`, `injectManifest` strategy (own service worker) |
| Frontend hosting | Cloudflare (Workers static assets), deployed by Cloudflare's GitHub integration |
| Backend | Supabase Free, Frankfurt (`eu-central-1`): Postgres, Auth, pg_cron, Edge Functions |
| Business rules | Postgres: RLS, RPC functions, pg_cron SQL ([ADR 0004](../adr/0004-domain-logic-in-postgres-with-outbox.md)) |
| Push | Web Push with VAPID via `@negrel/webpush` in an Edge Function; Declarative Web Push payloads |
| Invite email | Resend HTTP API from Resend's test sender `onboarding@resend.dev` ([ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md)) |
| Domain | None: the frontend is served from its `*.workers.dev` address |
| Auth | Supabase email + password + enforced TOTP MFA (RLS `aal2`), sign-up disabled |
| Keepalive | Per-minute heartbeat row + hourly Cloudflare Worker check ([ADR 0003](../adr/0003-supabase-free-with-external-keepalive.md)) |
| Monitoring | Outbox failure tracking + in-app banner; Supabase logs; no Sentry |
| Backups | Daily encrypted `supabase db dump` from a separate private repo ([backups-export.md](backups-export.md)) |
| Repo | One repo, one package; pnpm, Node LTS |
| Tooling | Vitest, ESLint, Prettier |
| Environments | Local Supabase CLI stack (Docker) + one hosted production project |
| CI/CD | GitHub Actions |

## Frontend

- **React + Vite SPA in TypeScript.** Builds to static files; Supabase is the only backend, so there is no server rendering.
- **Data access:** the client calls Supabase directly with `supabase-js`. Row-level security limits every row to its owner's user id. Database types are generated with `supabase gen types typescript` and committed.
- **Caching:** TanStack Query, with the query cache persisted to IndexedDB.
- **Offline:** the app shell is precached and the last-fetched data stays visible for 7 days after the last connection. Doses can be logged ([Offline Dose logging](#offline-dose-logging)); every other change (Snooze, Restock, Stock Count, edits) needs the network and is disabled under an "Offline" banner.
- **Service worker:** written by us, built with `vite-plugin-pwa` in `injectManifest` mode. It holds the Workbox precache plus `push` and `notificationclick` handlers (the fallback for clients without Declarative Web Push). Tapping a reminder opens its confirm screen (e.g. `/reminders/<id>`) with Taken / Snooze, since iOS has no notification action buttons.
- **Install:** the iPhone must add the app to the Home Screen (iOS 16.4+). The push permission prompt is triggered from a user tap.
- **Dates:** every instant is stored as UTC `timestamptz` and shown in Israel time (`Asia/Jerusalem`) using `date-fns` + `@date-fns/tz`, matching the data model's rule that schedules use Israel time.

### Offline Dose logging

Decided in [ADR 0006](../adr/0006-offline-dose-logging.md) (part of [#50](https://github.com/HADKASHI/medical-management-app/issues/50)). What the server does with an Answer is in [data-model.md](data-model.md#answers).

**What works.** Taken, Skip, All taken, and logging an As Needed Dose. All taken is one Answer per Dose.

**Doses that come due offline.** Future Doses don't exist as rows, so while online the app keeps a server-made list (`due_doses()`) of the pending Doses and the Doses due in the next 7 days: Stock Item, Dose Schedule version, `due_at`, amount and the end of the Confirmation Window. Due Doses shows each one from its `due_at` until its window ends or it is answered. The list comes from the same SQL as Dose generation; the client never walks a schedule for this. Offline, a Dose Reminder link whose Doses aren't saved shows every due Dose.

**The queue.**

- Every Answer goes through it, online too. It is saved on the device before the screen shows it as recorded, and has its own IndexedDB store, so clearing or upgrading the query cache never touches it.
- Each Answer holds a unique id made on the device, the owner's user id, the Dose (its Dose Schedule version and `due_at`) or the As Needed Stock Item and amount, *taken* or *skipped*, and the tap time.
- Answers are sent one at a time, in tap order, by one tab at a time: straight after a tap, when the connection returns, when the app is opened or returned to, and every minute while it is open. There is no sync button. iOS has no background sync, so nothing is sent while the app is closed.
- An Answer is deleted only once the server accepts or refuses it. A failed connection, timeout, server error or expired login keeps it for the next try. A request gives up after 10 seconds. An Answer to a Dose that isn't due yet by the server's clock is also kept. If the per-minute job hasn't made a due Dose yet, the Answer makes it. Answers never expire.
- After sending, Due Doses, stock, the badge and the upcoming list are refetched.

**Screens.**

- **Offline banner:** "Offline: you can still log Doses. 2 waiting to send."
- **Waiting to send:** a list on Due Doses ("Medication A due 08:00, taken 08:02"), each with **Undo** until its sending starts: after that the server may already have it. Online, an Answer is listed only if its first try fails.
- **Needs your attention:** messages at the top of Due Doses, with a one-line banner on every screen linking to them. Each is kept on the device that sent the Answer until the owner taps **OK**, even after the app is closed. They appear when an Answer was refused, when another device gave a different one (saying which was kept), and when a later Stock Count meant stock was not reduced.
- **Stock:** keeps the server's number, with "1 pill waiting to be subtracted" under it. The Run-Out Date and Alerts also wait for the server. The Home Screen badge drops at once.
- **Repeated As Needed Dose:** logging the same Stock Item within 5 minutes of its last known Dose asks "You logged 1 pill at 08:02. Log another?" first.
- **Stock Count on a device with unsent Answers for that item:** they are sent first. If that fails, the form warns before saving: "2 Doses of Medication A haven't been sent. This count will replace the stock number, and they won't be subtracted from it."

**Session.** An expired access token that can't be refreshed for lack of a connection is not a sign-out: the signed-in screens stay open for 7 days after the last connection, if the saved session had passed TOTP. After that the app asks to connect, and unsent Answers are kept. See [privacy-security.md](privacy-security.md#offline-data).

## Backend (Supabase Free, Frankfurt)

### Where logic lives

See [ADR 0004](../adr/0004-domain-logic-in-postgres-with-outbox.md).

- **RPC functions** (Postgres functions, `security invoker`, called with `supabase.rpc`) for every operation that touches more than one row, so it runs in one transaction. Examples: taking a Dose (update the Dose and the Stock Item quantity), recording a Stock Count, editing or deleting an Appointment (bump `ical_sequence` and enqueue the invite).
- **Per-minute pg_cron job** (SQL) that:
  1. generates pending Doses from active Dose Schedules (times in `Asia/Jerusalem`); after an outage it catches up on at least every Dose still inside its Confirmation Window,
  2. ends Confirmation Windows: an unanswered medication Dose becomes Missed, a supply's becomes Automatically Taken and lowers stock in the same transaction,
  3. computes due reminders and enqueues them in the **outbox**,
  4. writes the **heartbeat** row,
  5. calls the sender Edge Function over HTTP (`pg_net`) when the outbox has pending rows.
- **Sender Edge Function** does outbound I/O only: it claims pending outbox rows, sends the Web Push or invite email, and records the result. No domain rules live there.

### Infrastructure tables

Not part of the domain model; owned by the stack.

| table | purpose |
|---|---|
| `push_subscriptions` | one row per installed device/browser: endpoint, keys, user agent label, created/last-success timestamps |
| `outbox` | pending outbound messages: kind (`push` / `invite`), payload, status, attempts, last error, timestamps |
| `heartbeat` | single row updated by the per-minute job; read by the keepalive Worker |
| `app.dose_answers` | the result of each Answer handled, by its id, so a repeat changes nothing and returns the same result; not reachable by the client |
| `backup_status` | single row with `last_backup_at`, set by the backup job; drives the "Backup overdue" banner ([backups-export.md](backups-export.md)) |

### Push

- Standard Web Push with VAPID, sent by the sender Edge Function using **`@negrel/webpush`** (Deno-native, Web Crypto). Fallback: `npm:web-push`. Confirm with a small spike at the start of the build.
- **Declarative Web Push** payload format (iOS 18.4+ shows it without running the service worker); the service worker handles the same payload on older clients and desktop.
- Each reminder goes to **every** stored subscription of its owner. Headers: `Urgency: high`, a short `TTL` (15 minutes; a Dose Reminder expires before its next repeat, however late the attempt). A `404` or `410` response deletes the subscription.
- Settings has a **"Send test notification"** button.
- **Outbox contract** ([#34](https://github.com/HADKASHI/medical-management-app/issues/34)): SQL enqueues with `app.enqueue_push(owner, title, body, url)` (payload `{title, body, url}`, `url` an app path) or `app.enqueue(owner, 'invite', payload)`. The sender claims rows with `claim_outbox()` and reports each with `record_outbox_result()`; a failed row is retried after 1, 2, 4 and 8 minutes and is permanently failed after 5 attempts, which shows the "Delivery problems" banner. The sender turns a push row into `{"web_push": 8030, "notification": {title, body, navigate, tag}}`, where `navigate` is the app path on the origin saved with each subscription and `tag` is the outbox id, so a retry replaces rather than duplicates. Optional payload fields, set for Dose Reminders: `tag` replaces the outbox id and adds `renotify`, so each one replaces the one before and still alerts; `expires_at` is when it must no longer be sent or shown, from which the sender takes the `TTL` of each attempt; `dose_reminder_id` says which Doses it is about; such a push counts as sent once one device accepted it, so a retry doesn't alert the others again. `app.settle_dose_reminders()`, run with every claim and result, drops or fails the Dose Reminders that must not be sent any more, and keeps the title of one being retried up to date ([alert-rules.md](alert-rules.md#dose-reminder)).
- **Calling the sender:** the per-minute job posts to the URL in `app.sender_config` (empty by default, so local stacks never call out). After the first deploy the project admin sets it once in the SQL editor: `insert into app.sender_config (url, auth_header) values ('https://<project-ref>.supabase.co/functions/v1/send-outbox', 'Bearer <SEND_OUTBOX_TOKEN>');`. The function runs with `verify_jwt = false` and checks that header itself against its `SEND_OUTBOX_TOKEN` secret, so it needs no Supabase JWT (the legacy anon key is being retired in early 2027). It reaches the database with the project's default secret key (`SUPABASE_SECRET_KEYS`, injected by Supabase), falling back to the legacy service role key.
- Which reminders exist, and when they repeat, is decided in [Alert rules](https://github.com/HADKASHI/medical-management-app/issues/7).

### Invite email

- iMIP invites (per [ADR 0001](../adr/0001-work-calendar-via-email-invites.md)) sent by the sender Edge Function through the **Resend HTTP API** (Edge Functions block outbound SMTP).
- **Sender:** `onboarding@resend.dev`, Resend's built-in sender, with no domain of our own ([ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md)). It only delivers to the Resend account's own address, so the Resend account is registered on the **work address** that gets the invites. In practice only one account can use invites: any owner can save an address in Settings, but sending to another one fails and shows as "Delivery problems". Reaching more addresses needs a domain of our own.
- **Message shape** (proven in work Outlook, [#33](https://github.com/HADKASHI/medical-management-app/issues/33)): a short text body plus the attachment `invite.ics` with `content_type: text/calendar; charset=UTF-8; method=REQUEST` (or `method=CANCEL`). The ICS has `ORGANIZER` = the sender, one `ATTENDEE` (the work address, `RSVP=TRUE`), the stable `UID`, `SEQUENCE`, `DTSTAMP`, `DTSTART`/`DTEND` in UTC, `STATUS` and `TRANSP:OPAQUE`.
- **Work address:** the owner sets it in Settings (`settings.work_calendar_email`); no invite is enqueued while it is empty or the Appointment's `send_to_work_calendar` is off. Setting it sends a REQUEST for every future Appointment that wants to be on the work calendar and is not yet ([data-model.md](data-model.md#appointments)).
- **Invite rows** ([#37](https://github.com/HADKASHI/medical-management-app/issues/37)): `app.invite_payload(appointment, method)` builds the payload `{method, to, uid, sequence, summary, starts_at, ends_at, dtstamp}` (times UTC ISO text, already widened by the Travel Buffers; `summary` is the Appointment's Title, or on a CANCEL the title last sent), and creating an Appointment enqueues it with `METHOD:REQUEST`. Updates and cancellations ([#38](https://github.com/HADKASHI/medical-management-app/issues/38)) reuse it: changing the Title or the blocked time enqueues a REQUEST with the same UID and `SEQUENCE`+1; cancelling, deleting or opting out enqueues a CANCEL (`STATUS:CANCELLED`, `method=CANCEL`). The sender turns the row into the email with `inviteMessage()` / `buildIcs()` in `supabase/functions/_shared/invite.ts`.
- **If Resend limits the test sender:** buy a `.com`, verify a `cal.` subdomain in Resend with SPF, DKIM and DMARC (`p=none`), switch the `from` address, and re-scope the Copilot instruction.

### Secrets

| secret | where |
|---|---|
| `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY` (base64url, web-push format), `VAPID_SUBJECT` (`mailto:`), `RESEND_API_KEY`, `SEND_OUTBOX_TOKEN` (a random string, also in `app.sender_config`) | Supabase Edge Function secrets |
| `VITE_VAPID_PUBLIC_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the `sb_publishable_` key) | frontend build-time env vars in Cloudflare (public by design) |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets (the project ref and account ID are secrets so public Actions logs mask them) |
| Keepalive Worker's Supabase publishable key (no secret key; sent on `apikey` only), its own Resend key and the alert address: `SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `ALERT_EMAIL` | Cloudflare Worker secrets (its `SUPABASE_URL` is set by the deploy job from `SUPABASE_PROJECT_REF`) |
| `SUPABASE_DB_URL` (`postgres`, session pooler) for backups | Actions secret in the private `medical-management-backups` repo only |

Supabase Vault is not used: with Graph ruled out there are no runtime-issued tokens to store.

### Auth

- **Supabase Auth, email + password.** **Public sign-up is disabled** in the project settings; the project admin [adds each account](#adding-an-account).
- Every table has RLS policies allowing only the row owner's `auth.uid()`.
- Long-lived sessions (refresh token in the PWA's storage). Password reset by email is the recovery path. The password lives in iCloud Keychain.
- No magic links: on iPhone the link opens in Safari, which does not share storage with the Home Screen app.
- **TOTP MFA is enforced** through a restrictive RLS `aal2` policy on every table; see [privacy-security.md](privacy-security.md).

### Adding an account

Several people can each have an account, and each sees only their own data ([ADR 0007](../adr/0007-separate-accounts-no-sharing.md)). The project admin adds one in the Supabase dashboard:

1. Tell the person that the project admin can read their data ([privacy-security.md](privacy-security.md#who-can-see-the-data)).
2. Go to **Authentication → Users → Add user**, enter their email (e.g. `user@example.com`) and a strong password, and turn on **Auto Confirm User**. Leave public sign-up off.
3. Give them the app's address and the password privately. The app has no screen for changing the password.
4. The person signs in. The app shows a QR code and a key to set up their own authenticator, and opens once they enter its code. Then they add a backup authenticator in Settings.

A new account starts empty, with the default settings.

## Keepalive and monitoring

Free projects pause after 7 days of low activity, and a paused project silently stops pg_cron. See [ADR 0003](../adr/0003-supabase-free-with-external-keepalive.md).

**What counts as activity** ([Supabase: free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)): Supabase looks for "user database activity", and says that typically a few user requests to the database each day keep a project active, for example API calls or a visit to the project in the dashboard. It does not say whether pg_cron counts. We assume it does not, because it runs inside the database, so the Worker's REST call is the traffic that keeps the project awake until the app is in daily use.

1. The per-minute pg_cron job writes the `heartbeat` row.
2. A **Cloudflare Worker on an hourly Cron Trigger** (`workers/keepalive`) calls a small Supabase endpoint through the REST API (24 requests a day) that runs a real query and returns the heartbeat's age. On an error or a heartbeat older than 10 minutes, it emails the Resend account's own address, once per run while the problem lasts (at most 24 a day, inside Resend's free daily limit). With the test sender ([ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md)) that is the work address, the only one it can reach.
3. Supabase's own pause-warning email is the last-resort alarm. If it arrives anyway: visit the project in the dashboard (or run any query in the SQL editor) to generate activity right away, then check that the Worker is running.

A scheduled GitHub Action is **not** used: GitHub disables scheduled workflows in repos with no activity for 60 days.

**Monitoring:** no Sentry. Outbox rows track failures (attempts, last error); the app shows a **"Delivery problems"** banner when any push or invite has permanently failed. Everything else is read from the Supabase function logs. A **"Backup overdue"** banner covers missed backups ([backups-export.md](backups-export.md#noticing-a-failure)).

## Repo layout

One repo, one package, no monorepo tooling.

```
/
├── src/                      # React app
├── public/
├── supabase/
│   ├── migrations/           # SQL schema, RLS, RPC functions, pg_cron jobs
│   ├── functions/
│   │   ├── _shared/          # shared Deno code
│   │   └── send-outbox/      # sender Edge Function
│   ├── tests/                # SQL tests
│   └── config.toml
├── workers/
│   └── keepalive/            # Cloudflare Worker + wrangler.toml
├── docs/
├── package.json              # pnpm
└── vite.config.ts
```

Tooling: **pnpm**, current **Node LTS**, **Vitest**, **ESLint + Prettier**. Test layers, folders and the controllable clock are in [testing.md](testing.md).

## Environments

- **Local:** the Supabase CLI local stack (Docker) for development and tests; `supabase db reset` applies migrations and seed data (made-up examples only).
- **Production:** one hosted Supabase project in Frankfurt, one Cloudflare deployment.
- **No staging project:** it would also pause and need its own keepalive.

## Deployment & CI

GitHub Actions:

- **On pull request:** typecheck, lint, Vitest, and SQL tests against the local Supabase stack.
- **On push to `main`:** `supabase db push` (migrations), `supabase functions deploy`, `wrangler deploy` for the keepalive Worker.
- **Frontend:** built and deployed by Cloudflare's own GitHub integration on push to `main`, with preview deployments for PRs.

## Admin checklist (purchases and sign-ups)

Done by the project admin in [#26](https://github.com/HADKASHI/medical-management-app/issues/26), [#28](https://github.com/HADKASHI/medical-management-app/issues/28) and [#33](https://github.com/HADKASHI/medical-management-app/issues/33). Nothing was bought: there is no domain ([ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md)).

1. **Supabase:** a free project in **Frankfurt (`eu-central-1`)**; the first account is created and public sign-ups are off.
2. **Cloudflare:** an account and an API token for `wrangler`.
3. **GitHub:** the Actions secrets in the table above; secret scanning and push protection are on.
4. **Resend:** a free account on the work address that gets the invites, using the test sender; the Copilot calendar instruction in work Outlook is scoped to `onboarding@resend.dev` ([ADR 0001](../adr/0001-work-calendar-via-email-invites.md)).
5. **VAPID keys:** a key pair in the Supabase Edge Function secrets; the public key is kept for the frontend env.
6. **2FA:** on for Supabase (through GitHub sign-in), GitHub, Cloudflare, Resend and the personal email used for password reset.
7. **Backups:** the private `medical-management-backups` repo with `SUPABASE_DB_URL` and the age public key in `age-recipients.txt`; the private key is a password-manager note plus a printed copy ([backups-export.md](backups-export.md#admin-checklist)).

Still to do by the project admin, in the production deploy slice ([#27](https://github.com/HADKASHI/medical-management-app/issues/27)) once its wrangler config exists:

- connect the GitHub repo to Cloudflare for frontend deploys, and set the `VITE_*` build vars;
- create a second Resend key for the keepalive Worker's secrets.

At go-live:

- each owner enrolls two TOTP factors in the app (one kept offline);
- each owner sets iOS Show Previews to When Unlocked for the app ([privacy-security.md](privacy-security.md));
- the project admin runs the first restore drill.
