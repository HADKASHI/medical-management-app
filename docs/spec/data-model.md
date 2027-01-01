# Data model

The domain schema for the app. Terms follow [GLOSSARY.md](../../GLOSSARY.md). It replaces the PRD's schema, which was a starting point only.

Types are written Postgres-style but stay stack-neutral. Infrastructure tables (push subscriptions, auth, email-sending state) are not part of the domain and come with the stack choice.

```mermaid
erDiagram
    STOCK_ITEM ||--o{ DOSE_SCHEDULE : "dosed by"
    DOSE_SCHEDULE ||--|{ DOSE_TIME : "has"
    STOCK_ITEM ||--o{ DOSE : "taken as"
    DOSE_SCHEDULE |o--o{ DOSE : "generates"
    STOCK_ITEM ||--o{ RESTOCK : "restocked by"
    STOCK_ITEM ||--o{ STOCK_COUNT : "counted by"
    STOCK_ITEM |o--o{ AUTHORIZATION : "covered by"
    AUTHORIZATION |o--o{ RESTOCK : "filled under"
    AUTHORIZATION |o--o| AUTHORIZATION : "renews"
    AUTHORIZATION |o--o{ APPOINTMENT : "used by"
```

## Stock

### `stock_items`
| column | type | notes |
|---|---|---|
| id | uuid | |
| name | text | |
| kind | enum `medication` \| `supply` | chosen at creation, never changed |
| strength | text, null | e.g. "50 mg"; medications only |
| unit | text | pill, ml, strip, piece… |
| quantity | numeric | current stock in units; may go **negative** (flagged in the UI) |
| low_stock_threshold | numeric | |
| pack_size | numeric, null | units per pack, for entering restocks in packs |
| archived_at | timestamptz, null | |
| created_at | timestamptz | |

`quantity` is stored and updated in the same transaction as the event that changes it (a taken Dose, a Restock, or a Stock Count). History comes from those events, not from replaying them.

A Stock Item is created with `create_stock_item()` and edited with `update_stock_item()` ([#59](https://github.com/HADKASHI/medical-management-app/issues/59)). Every Stock Item, a medication or a supply, is created **together with its first Dose Schedule version** (As Needed counts). Both are saved in one transaction through `save_dose_schedule()`, so an invalid schedule saves neither. Both Kinds are scheduled the same way ([#81](https://github.com/HADKASHI/medical-management-app/issues/81)). Kind is **fixed at creation**: an edit doesn't take one, so an item created with the wrong Kind is Archived and created again. Later schedule changes go through `save_dose_schedule()` on their own. Medications created before this rule may still have no schedule and show **Not scheduled**. Supplies from before they could be scheduled became As Needed.

### `restocks`
| column | type | notes |
|---|---|---|
| id | uuid | |
| stock_item_id | uuid → stock_items | |
| quantity | numeric | units added (packs × pack_size, converted at entry) |
| restocked_on | date | |
| authorization_id | uuid → authorizations, null | the Authorization it was filled under |
| note | text, null | |

### `stock_counts`
| column | type | notes |
|---|---|---|
| id | uuid | |
| stock_item_id | uuid → stock_items | |
| counted_quantity | numeric | the new quantity |
| previous_quantity | numeric | the quantity before; the difference is the drift |
| counted_at | timestamptz | |

### Run-Out Date

Not stored: worked out on every render from `quantity`, the Dose Schedule versions not yet ended and the recent As Needed Doses ([#53](https://github.com/HADKASHI/medical-management-app/issues/53)). Future Doses don't exist as rows (Doses are generated only once due), so the estimate walks the schedule itself.

- Shown on the stock list row and under the quantity on the Stock Item page.
- Every unarchived Stock Item gets one, by the same rules for both Kinds. An Archived item shows nothing.
- `quantity` ≤ 0 shows **Out now**. A Stock Item with no Dose Schedule shows **Not scheduled**. When both apply, **Out now** wins: running out matters more than a missing schedule.
- Walk the Asia/Jerusalem calendar from today, through each day's version in force, counting only Doses due after now. Pending, missed and skipped Doses don't count, and every future Dose is assumed taken. The Run-Out Date is the day of the first Dose the remaining stock cannot fully cover, counted against zero, not `low_stock_threshold`.
- The walk stops at 365 days and shows **more than a year**, or nothing if no Dose fell in that time.
- `daily`, `weekdays` and `every_n_days` versions are walked by the same rules as Dose generation: `every_n_days` counts from the version's `effective_from`, and no Dose due before its `created_at` counts. A future version takes over on its `effective_from`.
- Each day on an `as_needed` version, today included, uses the Stock Item's daily average: its taken As Needed Doses of the last 60 days divided by 60. If the version in force today is `as_needed` and started less than 60 days ago, only the days since it started count, its first day and today included ([#56](https://github.com/HADKASHI/medical-management-app/issues/56)).
- If the stock lasts until an `as_needed` day and there is no average, it shows **No estimate yet: log Doses to get one**. This also holds for a future `as_needed` version: assuming no use would show "more than a year", which nothing backs up.
- Shown as "runs out today", "runs out tomorrow" or "runs out in ~N days (Mon 4 Jan)". It is red at 7 days or less, and Out now is always red.

This is a deliberate exception to [ADR 0004](../adr/0004-domain-logic-in-postgres-with-outbox.md): a display-only estimate in the client that never writes data, so it can move into SQL later at little cost.

### Stock list search, sort and filters

The list loads every Stock Item, so all of this runs in the client with no query of its own (part of [#50](https://github.com/HADKASHI/medical-management-app/issues/50)).

- **Search** matches name and strength, ignoring case: every word typed must appear somewhere in them, in any order.
- **Filters:** Kind (All, Medications or Supplies) and Low Stock on or off. Low Stock uses the rule of the [Low Stock Alert](alert-rules.md#low-stock-alert), so negative quantities count and Archived items never do.
- An item shows only if it meets the search and both filters. Active and Archived items stay in separate sections, and a section with no matches is hidden. When nothing matches, **Clear** resets the search and filters but not the sort.
- **Sort** is by name (the default) or by Run-Out Date: Out now, then soonest first, then more than a year, then items without an estimate. Ties go by name. While Run-Out Dates are loading, or if they fail to load, the list stays by name. Archived items are always by name.
- The sort is remembered on the device (`localStorage`). The search and filters are not: they reset on leaving the page, so no item seems to be missing later. Search text is never put in the URL, which would leave medication names in the browser history.

## Dosing

### `dose_schedules`
When a Stock Item, a medication or a supply, is due and how much each time. Editing a schedule **ends the current version and starts a new one**, so past Doses keep pointing at the schedule they were generated from. The new version ends every other one from its `effective_from` on, including one saved for a later date, so only one version is ever in force.

| column | type | notes |
|---|---|---|
| id | uuid | |
| stock_item_id | uuid → stock_items | |
| pattern | enum `daily` \| `weekdays` \| `every_n_days` \| `as_needed` | |
| weekdays | smallint[], null | 0–6, for `weekdays` |
| interval_days | int, null | for `every_n_days` (counted from `effective_from`) |
| effective_from | date | defaults to today; never in the past. A future date keeps the previous version in force until then |
| effective_to | date, null | **exclusive**; null = current version |
| created_at | timestamptz | a version saved mid-day generates no Dose due before this moment, so the morning isn't backdated |

If two Dose Times of one version fall on the same instant (a spring-forward time moved onto another time, e.g. 02:30 and 03:30), one Dose is created, with the first time's amount.

### `dose_times`
| column | type | notes |
|---|---|---|
| id | uuid | |
| dose_schedule_id | uuid → dose_schedules | none for `as_needed` |
| time_of_day | time | wall-clock time in the owner's time zone (Asia/Jerusalem, one app-wide setting) |
| amount | numeric | units per dose at this time |

**Daylight-saving days.** A wall-clock time that doesn't exist (spring forward, 02:00 → 03:00) moves forward by the gap: 02:30 becomes 03:30. A time that happens twice (fall back, 02:00 → 01:00) gets **one** Dose, at the later occurrence. This is Postgres's own reading of a local time in `Asia/Jerusalem`, so no special code is needed. The same rule applies to the Daily Alert Time and Appointment Reminders. pgTAP tests pin both days ([testing.md](testing.md)).

### `doses`
| column | type | notes |
|---|---|---|
| id | uuid | |
| stock_item_id | uuid → stock_items | |
| dose_schedule_id | uuid → dose_schedules, null | null for As Needed doses |
| due_at | timestamptz, null | null for As Needed doses |
| amount | numeric | |
| status | enum `pending` \| `taken` \| `skipped` \| `missed` | As Needed doses are created as `taken` |
| taken_at | timestamptz, null | when the owner tapped Taken, not when the server heard of it; `due_at` if Automatically Taken |
| answered_at | timestamptz, null | the tap time of the Answer in force; null while there is none: *pending*, *missed*, or *taken* automatically |
| status_changed_at | timestamptz | when the row changed, by the server's clock |

The owner changes a Dose's status by an [Answer](#answers), which makes a `pending` Dose `taken` or `skipped` and a `missed` one `taken` (a late fix), or `skipped` if it was tapped within the confirmation window. An answered Dose changes between `taken` and `skipped` only when an Answer with an earlier tap time arrives. No Dose is ever reopened to `pending`, and only the confirmation window sets `missed`.

When the confirmation window ends without an Answer, 48 hours after `due_at` ([alert-rules.md](alert-rules.md#dose-reminder)), a medication's Dose becomes `missed`. A supply's becomes **Automatically Taken** ([ADR 0009](../adr/0009-unanswered-supply-dose-is-assumed-used.md)): `taken` with `taken_at` = `due_at`, and no `answered_at`, because nobody answered. That combination is how it is recognised; no other Dose can have it. An As Needed Dose has no window, so it is never marked automatically.

An As Needed Dose can be logged only for a Stock Item that was unarchived, with an `as_needed` Dose Schedule version in force, at the tap time.

Moving into or out of `taken` (including a late fix from `missed`, and an automatic Taken) changes `stock_items.quantity` by `amount`, unless a later Stock Count already covers it ([Answers](#answers)). Several Doses of one Stock Item can be `pending` at once.

### Answers

An Answer is the owner's Taken or Skip for a Dose, or an As Needed log, with the moment they tapped. The device queues and sends them ([stack.md](stack.md#offline-dose-logging)); the database applies these rules ([ADR 0006](../adr/0006-offline-dose-logging.md)). Scheduled Doses go through `answer_dose()` and As Needed ones through `answer_as_needed_dose()`.

- **Tap time:** used for `taken_at` and `answered_at`. A tap time in the future becomes the server's time.
- **Which Dose:** a scheduled Dose is found by its Dose Schedule version and `due_at`, which are unique together. An As Needed Dose takes the Answer's id as its own.
- **Repeats:** sending the same Answer again changes nothing and returns the same result.
- **First tap wins:** if the Dose already has an Answer, the one with the earlier tap time stays, whichever arrives first. An earlier Answer that arrives later replaces the status and both times. If the two differ, the result says which was kept. This governs Answers from different devices, so a queued Taken doesn't overturn an earlier Skip.
- **Missed:** a Taken or Skip tapped within the Confirmation Window replaces *missed*. A Taken tapped after it is still accepted as a late fix; a Skip tapped after it is refused.
- **Automatically Taken:** a Taken or Skip tapped within the Confirmation Window replaces it, and is no conflict, because it is the only Answer. Tapped after it, a Taken changes nothing and a Skip is refused; a Stock Count corrects a wrong one. The result is the same if the per-minute job hasn't marked the Dose yet.
- **Archiving** counts as a Skip at the time of archiving for the Doses it marks *skipped*. An As Needed Answer is accepted if the item was unarchived and its version in force was `as_needed` at the tap time.
- **Refused:** a Skip tapped too late, as above, or an Answer to a Dose that doesn't exist, for example because its schedule was changed before it came due. Nothing is saved, and the owner is told why.
- **Stock Counts:** a Dose lowers `quantity` only while it is *taken* and no Stock Count of that item is later than its `taken_at`, because that count already includes it. When an Answer changes a Dose, `quantity` changes by the difference this makes, in the same transaction. The result says when a count kept stock unchanged.

Example: 30 pills of Medication A. One is taken offline at 08:00, 29 are counted on another device at 09:00, and the Answer arrives at 10:00. The Dose is *taken* at 08:00 and stock stays 29.

Example: a Dose of Supply A is due at 08:00 and 20 are counted at 10:00. Nobody answers, so 48 hours after it was due it is Automatically Taken as of 08:00. The count already includes it, so stock stays 20.

## Authorizations

### `authorizations`
| column | type | notes |
|---|---|---|
| id | uuid | |
| type | enum `prescription` \| `form_17` \| `commitment` | |
| reference_number | text | may repeat across rows (one paper prescription, several medications) |
| covers | text | free text, e.g. "6 physio sessions at Clinic B" |
| stock_item_id | uuid → stock_items, null | at most one Stock Item |
| issued_on | date, null | |
| expires_on | date | |
| renews_authorization_id | uuid → authorizations, null, unique | the one this replaces; that one is now *renewed* |
| archived_at | timestamptz, null | |

*Renewed* is derived: another row points at this one through `renews_authorization_id`. Only Authorizations that are neither renewed nor archived raise expiry alerts.

## Appointments

### `appointments`
| column | type | notes |
|---|---|---|
| id | uuid | |
| title | text | also shown on the Work Calendar Invite |
| starts_at | timestamptz | |
| ends_at | timestamptz | |
| provider | text, null | |
| location | text, null | |
| notes | text, null | before the visit |
| visit_summary | text, null | after the visit |
| authorization_id | uuid → authorizations, null | the Form 17 / Commitment it uses; no session counting |
| buffer_before_minutes | int, default 0 | Travel Buffer |
| buffer_after_minutes | int, default 0 | Travel Buffer |
| send_to_work_calendar | bool, default true | |
| cancelled_at | timestamptz, null | |
| invite_uid | text | stable iCalendar UID for the Work Calendar Invite |
| invite_sequence | int, default 0 | increased on every update or cancellation sent |
| on_work_calendar | bool, default false | the work calendar holds its event: the last invite sent was a REQUEST |
| last_invite_title | text, null | the title the last REQUEST showed; a CANCEL repeats it. "Personal appointment" for Appointments from before [ADR 0008](../adr/0008-invites-carry-the-title.md) |

Status is derived: *cancelled* if `cancelled_at` is set, otherwise *done* once `ends_at` has passed, otherwise *scheduled*. The Work Calendar Invite shows the Title (line breaks as spaces, cut to 200 characters) and blocks `starts_at − buffer_before` to `ends_at + buffer_after`. Invites follow the Appointment ([#38](https://github.com/HADKASHI/medical-management-app/issues/38)), and need `settings.work_calendar_email`:
- creating it with `send_to_work_calendar` on sends a REQUEST;
- while it is on the work calendar, a change to that title or blocked time sends a REQUEST, and cancelling, deleting or turning `send_to_work_calendar` off sends a CANCEL with the title last sent; other edits send nothing;
- turning `send_to_work_calendar` back on sends a REQUEST;
- a future Appointment that wants to be on the work calendar (toggle on, not cancelled) but is not — e.g. made before the work address was set — is sent a REQUEST when the work address is set (from none) and on any edit while it is set. Past Appointments are never sent retroactively, and changing one address to another resends nothing.

Each one sent bumps `invite_sequence`. Appointments opted out or cancelled send nothing more.

## Settings

### `settings`
One row per owner, created on the first save; a missing row means the defaults.

| column | type | notes |
|---|---|---|
| owner_id | uuid → auth.users | primary key |
| authorization_lead_days | smallint[], default `{30,7,0}` | days before `expires_on` an Authorization Alert enters the list and is pushed |
| daily_alert_time | time, default 09:00 | the Daily Alert Time ([alert-rules.md](alert-rules.md#daily-alert-time-push)), Asia/Jerusalem wall clock, whole minutes |
| work_calendar_email | text, null | the owner's work address, the only Work Calendar Invite attendee ([ADR 0001](../adr/0001-work-calendar-via-email-invites.md)); null sends no invites; setting it sends the pending ones (see Appointments) |

## Write paths

Events are written only through their database functions, never as direct table writes from the client: `doses`, `restocks`, `stock_counts`, `dose_schedules`, `dose_times` and `stock_items` take no direct inserts, updates or deletes (`stock_items.quantity` is set only by `create_stock_item()` and the events that change it). Nor does the client write `authorizations.archived_at`, or `appointments.cancelled_at`, `invite_sequence`, `on_work_calendar` and `last_invite_title` (the last three are set only by the invite triggers). Each of those functions checks that the caller is the row's owner with a TOTP-verified (aal2) session. Every reference between owned rows is a composite `(owner_id, id)` key, so a row can only point at the same owner's row.

## History and reports

There is no generic history-log table. Reports read the records themselves (what each report shows is in [reports.md](reports.md)):
- **Dose history** from `doses`
- **Previous renewals** from the `authorizations` renewal chain and from `restocks`
- **Visit summaries** from past `appointments`
