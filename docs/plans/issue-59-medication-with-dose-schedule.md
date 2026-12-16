# Plan: create a medication together with its first Dose Schedule

Issue: [#59](https://github.com/HADKASHI/medical-management-app/issues/59). Its body holds the 11 decisions. This file holds the order of work.

Each step ends in a green test run and one commit, so it can be reviewed on its own. Tests come first in every step (red, then green).

## Step 1: `create_stock_item` function

**Files:** new migration `supabase/migrations/<timestamp>_create_stock_item.sql`, new `supabase/tests/stock/create_stock_item.test.sql`.

- `create_stock_item(name, kind, strength, unit, quantity, low_stock_threshold, pack_size, pattern, times, weekdays, interval_days, effective_from)` returns `stock_items`. Set up like the other event functions: `security definer`, `search_path = ''`, `app.signed_in_owner()`. Execute is granted to `authenticated` only.
- Inserts the Stock Item, then calls `public.save_dose_schedule(...)` with the new id. Both run in one transaction, so any schedule error (no Dose Times, start date in the past, bad weekdays…) rolls the Stock Item back too. The schedule rules stay in one place.
- Rejects a medication with no `pattern`, and a supply with a `pattern`.

**pgTAP tests**
- "Medication A", 30 pills, daily 08:00 × 1: one Stock Item, one current `dose_schedules` version, one `dose_times` row
- As Needed medication: Stock Item and an As Needed version, no Dose Times
- Medication without a pattern: rejected
- Supply without a pattern: created, no schedule. Supply with a pattern: rejected
- Invalid schedule (weekdays pattern with no days, start date in the past): rejected, no Stock Item left behind
- Signed out, or without aal2: refused

**Review point:** what the function takes and returns, and its error messages.

## Step 2: lock direct inserts

**Files:** same migration, `supabase/tests/rls/` (or wherever the existing column-grant tests live).

- `revoke insert on public.stock_items from authenticated`. All creates now go through `create_stock_item`.
- Check that the pgTAP fixtures still pass (they insert as superuser).

**pgTAP tests**
- A direct client insert into `stock_items` is refused

**Review point:** after this step, nothing in the app creates a Stock Item until Step 6 wires up the form. Steps 2 and 6 could be merged if you'd rather never have a commit where creating from the UI doesn't work.

## Step 3: `update_stock_item` function and the Supply → Medication rule

**Files:** a second migration `<timestamp>_update_stock_item.sql`, new `supabase/tests/stock/update_stock_item.test.sql`.

- `update_stock_item(id, name, kind, strength, unit, low_stock_threshold, pack_size, pattern, times, weekdays, interval_days, effective_from)` returns `stock_items`.
- If Kind changes from supply to medication, a pattern is required, and `save_dose_schedule` runs in the same transaction. In any other case, the schedule fields must be empty and are ignored.
- `revoke update on public.stock_items from authenticated`. Today only some columns may be updated. After this step, edits go only through the function, which keeps the Kind rule in the database (ADR-0004).

**pgTAP tests**
- Rename / change threshold of a medication: updated, schedule untouched
- Supply → medication with a daily schedule: Kind changed and first version created together
- Supply → medication without a pattern: rejected, item still a supply
- Schedule fields sent without a Kind change: rejected
- A direct client update of `stock_items` is refused
- Not the owner, or without aal2: refused

**Review point:** decision 11 is enforced here. Medication → Supply stays allowed and does nothing to the schedule (out of scope).

## Step 4: regenerate types

**Files:** `src/lib/database.types.ts`.

- Regenerate, then run `tsc` to check nothing else broke.

## Step 5: `DoseScheduleFields`, a refactor with no change in behaviour

**Files:** new `src/features/doses/DoseScheduleFields.tsx`, `src/features/doses/DoseScheduleForm.tsx`.

- Move the pattern, times, weekdays, every-N-days and effective-from fields out of `DoseScheduleForm` into `DoseScheduleFields`. It renders no `<form>`, and its `onChange` reports a `DoseScheduleInput | null` (`null` = incomplete, e.g. no pattern picked).
- Prop `startEmpty` (decision 6): no pattern selected, and no time rows until a timed pattern is picked. `DoseScheduleForm` keeps today's default (daily, 08:00 × 1).
- `DoseScheduleForm` becomes the fields plus its own Save button.

**Vitest**
- The existing `DoseScheduleForm.test.tsx` passes unchanged, which shows the refactor broke nothing
- `DoseScheduleFields` with `startEmpty`: no pattern selected, reports `null`. Picking Daily shows one time row and reports a schedule

## Step 6: Stock Item form and save hook

**Files:** `src/features/stock/StockItemForm.tsx`, `StockItemForm.test.tsx`, `src/features/stock/stockItems.ts`, `src/pages/StockItemPage.tsx`.

- `StockItemInput` / `StockItemEdit` get an optional `schedule: DoseScheduleInput`.
- The form shows `DoseScheduleFields startEmpty`:
  - on create, when Kind = Medication
  - on edit, only when `initial.kind` is supply and Kind is now Medication
- Save is disabled while the shown schedule is `null`.
- Hidden schedule fields keep their values (the same way Strength works today) but aren't submitted.
- `useSaveStockItem` calls `create_stock_item` / `update_stock_item` instead of the table. On success it refreshes the Stock Items list, the item's schedule and the schedule versions.

**Vitest**
- Create, Medication: schedule fields shown with no pattern; Save disabled until a pattern is picked
- Create, "Medication A", 30 pills, daily 08:00 × 1: submits the stock fields and the schedule together
- Create, Supply: no schedule fields; submitted input has no `schedule`
- Medication → Supply → Medication keeps the typed schedule
- Edit a medication: no schedule fields
- Edit a supply, switch to Medication: schedule fields shown, Save disabled until a pattern is picked, then submits the schedule with the edit

**Review point:** try it in the browser (`/stock/new` and editing a supply).

## Step 7: Playwright

**Files:** `e2e/restock.spec.ts`, new `e2e/create-medication.spec.ts`.

- Update `restock.spec.ts` if it creates a medication through `/stock/new`: pick a pattern.
- New test: create "Medication A", 30 pills, daily at 08:00. The item page shows the schedule and a Run-Out Date, not **Not scheduled**.
- Manual: on iPhone, the longer create form is usable.

## Step 8: docs

**Files:** `docs/spec/data-model.md`, `GLOSSARY.md` (only if wording changes).

- A medication is created with its first Dose Schedule version. Changing a supply to a medication also needs one.
- Writes to `stock_items` go only through `create_stock_item`, `update_stock_item` and the existing event functions. Update the list of client writes in the "Events are written only through their database functions" paragraph.

## Open points

- Medication → Supply on edit: what happens to the current schedule version? It's out of scope for #59, but it could be ended in `update_stock_item` cheaply if you want.
