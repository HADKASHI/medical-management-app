# Medical Management

Each person's own medication and supply stock, the authorizations that let them get it, and their medical appointments.

## Language

### People

**Owner**:
The signed-in person whose data it is. Each account has one, and an owner sees only their own data.
_Avoid_: User, patient

**Project Admin**:
Whoever runs the hosted services behind the app and adds accounts. Not a role in the app: there is no admin screen.
_Avoid_: Owner (for this meaning)

### Stock

**Stock Item**:
A medication or medical supply the owner keeps on hand, counted in a single **Unit**.
_Avoid_: Medication (for the general entity), product, supply item, drug

**Kind**:
Whether a **Stock Item** is a *medication* (may have a strength, e.g. "50 mg") or a *supply* (bandages, test strips, syringes; no strength). Both are scheduled the same way, but differ in what happens to a **Dose** nobody answers. Chosen when the item is created and never changed.
_Avoid_: Type, category

**Unit**:
What one counts of a **Stock Item**: pill, ml, strip, piece. Quantities may be fractional.
_Avoid_: Measure, package

**Low-Stock Threshold**:
The quantity at or below which a **Stock Item** is considered running out.
_Avoid_: Minimum, reorder point

**Run-Out Date**:
The estimated first day a **Stock Item**'s stock can no longer fully cover its use: its next scheduled **Dose**, or for an **As Needed** item its recent average use. Counted against zero, not the **Low-Stock Threshold**.
_Avoid_: Expiry, depletion date, days left (for the term itself)

**Pack Size**:
How many **Units** come in one pack of a **Stock Item**, used to enter **Restocks** in packs.
_Avoid_: Box size

**Restock**:
Adding a picked-up quantity to a **Stock Item**, optionally under the **Authorization** it was filled with.
_Avoid_: Refill, purchase, dispensing

**Stock Count**:
Setting a **Stock Item**'s quantity to what was physically counted, recording the difference.
_Avoid_: Adjustment, correction, inventory

**Archived**:
No longer in use: hidden from daily views and alerts, but kept in history.
_Avoid_: Deleted, inactive

### Dosing

**Dose Schedule**:
When a **Stock Item** is due and how many **Units** each time: fixed daily times, certain weekdays, every N days, or **As Needed**.
_Avoid_: Regimen, plan, frequency

**As Needed**:
A **Dose Schedule** with no due times; doses are logged only when taken.
_Avoid_: PRN, on demand

**Dose**:
One due or logged use of a **Stock Item**, a medication or a supply, with an amount and a status: *pending*, *taken*, *skipped* or *missed*. Only *taken* reduces stock.
_Avoid_: Intake, administration

**Missed**:
A medication's **Dose** not confirmed within its **Confirmation Window**; it can still be changed to *taken* later. A supply's Dose is never missed.
_Avoid_: Overdue, forgotten

**Automatically Taken**:
A supply's **Dose** not confirmed within its **Confirmation Window**: assumed used at the time it was due, so it counts as *taken* and reduces stock.
_Avoid_: Auto-confirmed, assumed dose

**Confirmation Window**:
How long a *pending* **Dose** waits to be confirmed before it becomes **Missed** (a medication) or **Automatically Taken** (a supply).
_Avoid_: Grace period, timeout

**Answer**:
The owner's response to a **Dose** (taken or skipped), or an **As Needed** log, with the moment they tapped. It may wait on the device until it can be sent.
_Avoid_: Confirmation, response, sync item

### Authorizations

**Authorization**:
An HMO document with an expiry that entitles the owner to a medication or a treatment: a *prescription*, a *Form 17*, or a *commitment*.
_Avoid_: Approval, permit, document, prescription (for the general entity)

**Form 17**:
An **Authorization** (טופס 17) from the HMO covering a specific treatment, test or visit with a provider.
_Avoid_: Referral

**Commitment**:
An **Authorization** (התחייבות) in which the HMO commits to cover a treatment or supply, typically for a period or number of sessions.
_Avoid_: Approval, coverage

**Renewal**:
Replacing an expiring **Authorization** with a new one that points back to it; the old one becomes *renewed* and stops alerting.
_Avoid_: Extension, update

### Appointments

**Appointment**:
A scheduled medical visit or treatment with a provider, with a start and an end.
_Avoid_: Meeting, event, visit (for the entity)

**Provider**:
The doctor, clinic or therapist an **Appointment** is with, as free text.
_Avoid_: Doctor (for the general term)

**Travel Buffer**:
Time blocked on the work calendar before or after an **Appointment**, beyond its actual start and end.
_Avoid_: Padding, margin

**Visit Summary**:
The owner's notes on what happened at an **Appointment**, written after it.
_Avoid_: Notes (for this specific meaning)

**Work Calendar Invite**:
The calendar invitation the app emails to the owner's work address so an **Appointment** blocks their time. It shows the Appointment's title and time, and nothing else about it.
_Avoid_: Sync, Outlook event

### Alerts

**Reminder**:
A notification at a set time about something to do now: a **Dose** that is due, or an **Appointment** coming up.
_Avoid_: Alert (for this meaning), notification

**Alert**:
A condition that needs attention and lasts until it is fixed: a **Stock Item** at or below its **Low-Stock Threshold**, or an **Authorization** expiring or expired.
_Avoid_: Warning, Reminder (for this meaning)

**Snooze**:
Putting off a due **Dose**'s **Reminder** for a fixed time; only **Doses** can be snoozed.
_Avoid_: Postpone, delay

**Daily Alert Time**:
The one time of day at which the app sends its non-urgent notifications, such as low stock and expiring **Authorizations**.
_Avoid_: Digest time, notification time

### Data

**Backup**:
A daily encrypted copy of every **Owner**'s data, kept outside the app so it can be restored if the app's data is lost.
_Avoid_: Snapshot, dump (for the general term)

**Data Export**:
A file of all the owner's records, downloaded from the app on demand.
_Avoid_: Backup (for this meaning), report
