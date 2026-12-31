# Privacy and security

Rules for holding each owner's medical data on a hosted service, decided in [Privacy and security rules](https://github.com/HADKASHI/medical-management-app/issues/14). They build on [stack.md](stack.md) and the facts in [What does Supabase Free provide for data protection and recovery?](https://github.com/HADKASHI/medical-management-app/issues/12). Backups and export are in [backups-export.md](backups-export.md).

## Who can see the data

- **Each owner sees only their own data.** Several people can each have an account ([ADR 0007](../adr/0007-separate-accounts-no-sharing.md)). Every row belongs to one owner, and the database gives a session only that owner's rows. There is no sharing and no admin screen.
- **The project admin can read everyone's data** through the Supabase dashboard, which RLS does not limit. The same holds for whoever takes over that Supabase account ([Admin accounts](#admin-accounts)). Tell each person this before adding their account.

## Data at rest

- **No field-level encryption.** Supabase's AES-256 at rest, TLS in transit, and RLS on every table are enough. Server-side Vault or pgcrypto would not keep the data from anyone who can already run SQL. Client-side encryption would not help against the realistic threats (a stolen account or phone), and it would bring key management across devices and the risk of losing the notes. This is an accepted risk (see below).
- Supabase Vault and pgsodium are not used.

## Auth

- **Email + password, plus enforced TOTP MFA.** Every table gets a **restrictive** RLS policy requiring `auth.jwt() ->> 'aal' = 'aal2'`, alongside the owner-only `auth.uid()` policy. A session that has only passed the password step can enroll or verify a factor and do nothing else.
- **Two TOTP factors:** the main one (iCloud Keychain or an authenticator app) and a backup saved offline. If both are lost, the project admin removes the factors in the Supabase dashboard.
- **Sessions:** long-lived (refresh token in the PWA's storage, default 1-hour JWT). A TOTP code is needed only on a new device or after signing out.
- **Offline:** an expired JWT that can't be refreshed for lack of a connection keeps the signed-in screens open ([Offline data](#offline-data)). It gives no access to the server.
- **No in-app lock** (PIN, Face ID or WebAuthn). The device's own passcode and Face ID guard the open app.
- Public sign-up stays disabled; the project admin [adds each account](stack.md#adding-an-account). Supabase's built-in Auth rate limits stay on their defaults.

## Sign out

- **Any sign-out** clears that device's persisted query cache (IndexedDB) and removes its own `push_subscriptions` row.
- **"Sign out everywhere"** in Settings: Supabase global sign-out (revokes every refresh token), deletes **all** the owner's `push_subscriptions` rows, and clears the local cache. Other devices sign in again and re-subscribe to push the next time they open.

- **Unsent Answers:** signing out first tries to send them. If any are left, the app warns "2 unsent Doses will be lost" and lets the owner cancel; going on deletes them. If the session was ended remotely, they stay on the device until the same owner signs in there again, and are never sent for another account.

## Offline data

For [offline Dose logging](stack.md#offline-dose-logging):

- The device keeps the last-fetched data, the next 7 days of Doses, unsent Answers and unread messages about them. The app shows them for 7 days after the last connection.
- They are protected by the device's passcode and encryption, not encrypted by the app.
- Signing out clears the saved data, but a session that ended remotely does not. The query cache isn't tied to an account, so if someone else then signs in on that device, they can briefly see the previous owner's data, until it is fetched again. Sign out on a device before another person uses it.
- Fetching data and sending Answers always need a valid `aal2` session. Offline screens only show what is already on the device.

## Push payloads (lock screen)

Web Push payloads are encrypted to the device, so the push services can't read them. The exposure is the lock screen, so payload text stays minimal:

| push | shows | never shows |
|---|---|---|
| Dose Reminder | Stock Item names ("Medication A, Medication B due") | strength, amount |
| Appointment Reminder | the time ("Appointment tomorrow at 10:30") | title, provider, location, notes |
| Daily Alert Time push | counts ("2 items low, 1 Authorization expiring") | item or Authorization names |

The details are on the screen each push opens, behind the device lock. Owner setting: iOS **Show Previews → When Unlocked** for the app.

## Work Calendar Invite content

Only the Appointment's **Title** ([ADR 0008](../adr/0008-invites-carry-the-title.md)) and the time (including Travel Buffers). No provider, location or notes, and no attendees besides the owner's work address. The employer's systems, and Resend, which carries the email, therefore see when the owner is busy and whatever the Title says. For a sensitive Appointment, the owner uses a vague Title or turns "Send to work calendar" off.

A cancellation carries the title last sent, so it reveals nothing new. Appointments sent before ADR 0008 stay "Personal appointment" until their Title, time or Travel Buffer changes.

## Outbox and logs

- **Outbox rows** hold only what is sent (the push text above with its link, tag, expiry and Dose Reminder id, or the invite with its Title), plus ids, kind, status, attempts and last error.
- **Retention:** sent rows are deleted **30 days** after sending. Failed rows stay until the owner dismisses the "Delivery problems" banner, and are then deleted; a failed Dose Reminder is also deleted once a later one is delivered or fails.
- **Logs** (Edge Function, Worker, `raise` in SQL) record only ids, kinds, status codes and error messages. Never payload text, push endpoints or keys, email addresses, tokens or any domain field.

## Secrets and keys

- The **service-role (secret) key** exists only in the Edge Function environment, where Supabase injects it. It is never in the frontend, CI or the Worker.
- The **keepalive Worker uses the anon (publishable) key only**. It calls a dedicated `security definer` RPC that returns just the heartbeat's age and nothing else.
- Where each secret lives is in [stack.md](stack.md#secrets).

### Rotation runbook

Rotate on any suspected leak, including a gitleaks or GitHub secret-scanning hit. A secret that reached git history counts as leaked even after the commit is removed.

| secret | how to rotate |
|---|---|
| Supabase secret key | create a new `sb_secret_` key, update Edge Function secrets and redeploy, delete the old key |
| `SEND_OUTBOX_TOKEN` (who may call `send-outbox`) | generate a new random string, set it as the Edge Function secret, update `app.sender_config.auth_header` in the SQL editor |
| Supabase anon / publishable key | public by design; rotate only if abused, then update the frontend env and the Worker secret |
| Resend API key | create a new key in Resend, update the Edge Function and Worker secrets, revoke the old one |
| VAPID key pair | generate a new pair, update both secret and frontend env, delete all `push_subscriptions`; on each device tap Settings → Notifications → Enable notifications, which replaces the old-key subscription |
| Supabase access token, Cloudflare API token | revoke and reissue, update GitHub Actions secrets |
| Database password (`SUPABASE_DB_URL` in the backups repo) | reset the database password in Supabase, update the backups repo secret |
| Owner password / TOTP | change the password, re-enroll TOTP, then "Sign out everywhere" |

## Public repo

- GitHub **secret scanning and push protection** are on.
- CI runs **gitleaks** on every pull request and push.
- Seed data, fixtures, tests, screenshots, issues and PRs use made-up examples only ("Medication A, 30 pills", `user@example.com`).

## Production data stays in production

Production data never goes to the local dev stack, to CI, or to an AI tool's context. The exceptions are backup restore tests: the backup job's throwaway Postgres container in the private backups repo, and manual restore drills on a throwaway project or local stack, deleted afterwards ([backups-export.md](backups-export.md)). Development and tests use seed data only.

## Frontend

- No analytics, trackers or third-party scripts. Fonts and assets are self-hosted.
- Headers set through Cloudflare:
  - `Content-Security-Policy`: `default-src 'self'`; `script-src 'self'`; `connect-src 'self'` plus the Supabase project URL (`https` and `wss`); `img-src 'self' data:`; `frame-ancestors 'none'`.
  - `Referrer-Policy: no-referrer`.
  - `X-Content-Type-Options: nosniff`.

## Admin accounts

Whoever controls these accounts controls every owner's data or its delivery path, so each needs 2FA: **Supabase, GitHub, Cloudflare, Resend**, and the **personal email account** used for password reset. The Resend account is registered on the **work address** that gets the invites ([ADR 0005](../adr/0005-invites-from-resend-test-sender-no-domain.md)), so its recovery depends on the work mailbox. The employer's systems can see Resend's account emails, and the Titles and times in the invites.

## Threat list

| threat | what protects | response |
|---|---|---|
| Lost or stolen phone | iOS passcode/Face ID and device encryption; lock-screen pushes show names only | "Sign out everywhere" from another device (clears nothing on a phone that stays offline) |
| Leaked or guessed password | enforced TOTP (`aal2`); sign-up disabled; Auth rate limits | change password, "Sign out everywhere" |
| Reset-email account taken over | 2FA on that email account; TOTP still required after a reset | secure the email account, change password, re-enroll TOTP |
| Leaked service-role key | only in the Edge Function environment | rotate per runbook |
| Leaked Resend / VAPID / CI tokens | kept in platform secret stores | rotate per runbook |
| Public-repo mistake (secret or real data committed) | push protection, gitleaks, made-up data only | rotate any secret; treat real data as exposed and remove it from history |
| Admin account takeover | 2FA on all admin accounts | recover the account, rotate every secret it held |
| Shoulder-surfing the lock screen | minimal push text; Show Previews → When Unlocked | none needed |
| Employer reading the calendar | invites show only the Title and time; the form says so | use a vague Title or turn "Send to work calendar" off |
| Work mailbox lost (leaving the job, IT disables it) | invites are only needed while employed | keepalive alerts stop arriving, so Supabase's pause-warning email to the project admin is the remaining alarm; move Resend to a personal address with an own domain if alerts are still wanted |

## Accepted risks

- No field-level encryption: anyone with database access (the project admin, Supabase staff, a stolen secret key) can read all data.
- Supabase staff could access the data under its DPA. There is no published staff-access policy, and there is no SOC 2 report or BAA on Free.
- No leaked-password check and no session time-box on Free (mitigated by TOTP).
- Logs are kept for 1 day only, so after-the-fact investigation is limited.
- The employer and Resend see the Titles, times and Travel Buffers of Appointments sent to the work calendar.
- Saved data can be read offline on an unlocked device for 7 days after its last connection, even after "Sign out everywhere".
- Unsent Answers are lost if the app is deleted, its data is cleared or the device is lost.
