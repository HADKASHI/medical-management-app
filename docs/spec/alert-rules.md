# Alert rules

When the app notifies the owner, and what each notification leads to. Terms follow [GLOSSARY.md](../../GLOSSARY.md); entities follow [data-model.md](data-model.md).

Constraints from the iPhone push research: iOS web push has **no action buttons**, so every action happens on a screen the notification opens; the **backend sends every push at its due time** (no on-device scheduling); and every push shows a notification (no silent push).

## Two kinds

| | **Reminder** | **Alert** |
|---|---|---|
| About | something to do now | a condition that lasts until fixed |
| Kinds | Dose, Appointment | Low Stock, Authorization expiring / expired |
| Sent | at its own exact time | only at the **Daily Alert Time** |
| In-app | the screen it opens | the **Alerts list**, for as long as the condition holds |

The Alerts list is the source of truth for Alerts; pushes only point at it, so a lost or swiped push loses nothing.

## Settings

Each owner has their own values, which apply to all their items.

| setting | default |
|---|---|
| Daily Alert Time | 09:00 |
| Authorization lead times | 30, 7 and 0 days before `expires_on` |

All times are wall-clock Asia/Jerusalem. Everything else below is fixed, not a setting. There are no per-item overrides.

## Dose Reminder

- **Trigger:** a Dose's `due_at`. As Needed Doses get no Reminder.
- **Repeats:** while the Dose is pending, it is reminded again every 10 minutes until 3 hours after `due_at`: due at 08:00, repeated from 08:10 to 11:00. After that it stays open in the app, without pushes, until its Confirmation Window ends. Taken, Skip and archiving stop the repeats. The minutes are real ones, so a daylight-saving day changes nothing.
- **Grouping:** the owner's waiting Doses share one push ("Medication A, Medication B due"). Every push names all Doses still being reminded and not snoozed, and restarts the 10 minutes. A newly due Dose is still reminded at its due time. Example: Doses due at 08:00 and 08:05 share the 08:05 push, and the next one goes at 08:15.
- **Snooze:** fixed 30 minutes, repeatable, for one Dose. No push names it until the snooze ends; it is reminded then, and repeats again until its 3 hours are over. A snooze that ends later than that still sends its one push. Nothing is sent after the Confirmation Window ends.
- **On the phone:** a Dose Reminder replaces the previous one and still alerts. An undelivered push expires before the next repeat, so a phone coming back online doesn't get several at once. A push that hasn't been sent yet is dropped once a newer one exists, or once none of its Doses is waiting (all answered, snoozed or archived). A retry names only the Doses still waiting.
- **Delivery problems:** a Dose Reminder that was tried without success until it was replaced or expired shows the banner. There is at most one per owner, and it goes away once a later Dose Reminder is delivered.
- **After an outage** of the per-minute job, each owner gets one push, however many were missed. It also names a Dose that never got its first Reminder, even one over 3 hours old; that one isn't repeated.
- **Tap:** opens **Due Doses**, listing every still-pending Dose from that push (an older push still opens its own Doses), each with **Taken / Skip / Snooze**, plus **All taken**.
- **Confirmation Window:** it ends **48 hours after `due_at`**. A Dose still pending then becomes *missed* if it is a medication's. A supply's becomes **Automatically Taken**: *taken* as of `due_at`, with stock reduced unless a later Stock Count already covers it ([data-model.md](data-model.md#doses)). That can trip the Low Stock Alert, like any Taken. These are real hours, so a daylight-saving day doesn't stretch or shorten them. The next Dose of the same Stock Item doesn't end the window, so several Doses of one item can be pending at once: each is listed with its own due time, gets its own Reminder and counts in the badge. No push when the window ends. After an outage of the per-minute job, Doses due before the day on which the last 48 hours began are not made at all, so they are neither missed nor Automatically Taken, and a supply's stock needs a Stock Count. A missed Dose can still be changed to taken.
- **Answered offline:** the server can't know about an Answer that hasn't been sent, so it may still send the Reminder, repeat it, or mark the Dose missed or Automatically Taken. The Answer's tap time settles it once it arrives ([data-model.md](data-model.md#answers)). Reminders sent meanwhile are not listed in the app.

## Appointment Reminder

- **Triggers:** two Reminders per Appointment:
  - **Evening before:** 20:00 the day before `starts_at`.
  - **Before leaving:** `starts_at − buffer_before_minutes − 60 min`.
- **Not sent** for cancelled Appointments. A Reminder whose time has already passed when the Appointment is created or moved is skipped, not sent late.
- **Snooze:** none.
- **Tap:** opens the Appointment's detail (time, location, notes).

## Low Stock Alert

- **Trips** when `quantity ≤ low_stock_threshold`. **Clears** (and re-arms) when quantity rises above the threshold, through a Restock, a Stock Count or a threshold change.
- **Pushes:** at the first Daily Alert Time after it trips, then every 7 days at the Daily Alert Time while it stays low.
- **Negative stock:** no separate Alert. The Low Stock Alert reads as a prompt to count, e.g. "Medication A: −2 pills, do a Stock Count".
- **Tap:** the Alerts list.

## Authorization Alert

- **Applies** only to Authorizations that are neither renewed nor archived.
- **Pushes:** at the Daily Alert Time on each lead-time day (30, 7, 0 days before `expires_on`). The Alert sits in the list from the first lead time on.
- **Created late:** an Authorization created already inside a lead time fires only its current tier, at the next Daily Alert Time. Passed tiers are not back-filled.
- **Expired:** after `expires_on`, an unrenewed Authorization stays in the list as **Expired**, with no further pushes.
- **Renewal or archive:** the old one's Alert leaves the list at once. The new Authorization runs its own lead times.
- **Tap:** the Alerts list.

## Daily Alert Time push

All Alert pushes due on the same day go in **one** push summarising them ("2 items low, 1 Authorization expiring"). No push if none are due that day, even when the list is not empty.

## Cross-cutting rules

- **No quiet hours.** Reminders fire at their time; Alerts are already limited to the Daily Alert Time; iOS Focus covers the night.
- **No snooze or dismiss** for Alerts or Appointment Reminders. An Alert leaves the list only when its condition clears.
- **Edits re-evaluate at once.** Changing a threshold, a quantity, `expires_on`, an Appointment's time or Travel Buffers re-evaluates Alerts and reschedules Reminders. A threshold raised above current stock trips the Alert, pushed at the next Daily Alert Time. A moved Appointment gets new Reminders.
- **Archiving a Stock Item:** its Alerts leave the list and no more pushes go out for it; no new Doses are created; Doses still pending are marked *skipped*.
- **Badge:** the Home Screen badge shows pending Doses plus Alerts in the list. It is updated with every push and when the app opens.
