import { useState, type FormEvent } from 'react';
import type { StockItemEdit, StockItemInput, StockItemKind, StockItemValues } from './stockItems';
import { DoseScheduleFields } from '@/features/doses/DoseScheduleFields';
import {
  emptyScheduleDraft,
  scheduleInputFrom,
  scheduleProblem,
  type DoseScheduleDraft,
} from '@/features/doses/scheduleDraft';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Create or edit a Stock Item. Strength is only for medications, so it is
 * hidden (and submitted as null) for a supply; the database rejects it too.
 * Quantity is set only at creation: afterwards it changes through a taken
 * Dose, a Restock or a Stock Count, so the drift gets recorded.
 *
 * A new medication comes with its first Dose Schedule, and so does a supply
 * changed to a medication; Save says what the schedule still needs instead of
 * submitting. Any other schedule change is made in the medication's Dose
 * Schedule section.
 */
export function StockItemForm(
  props: { submitting?: boolean } & (
    | { initial?: undefined; onSubmit: (input: StockItemInput) => void }
    /** Editing: called without `quantity`. */
    | { initial: StockItemValues; onSubmit: (edit: StockItemEdit) => void }
  ),
) {
  const { initial, submitting = false } = props;
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<StockItemKind>(initial?.kind ?? 'medication');
  const [strength, setStrength] = useState(initial?.strength ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 0));
  const [threshold, setThreshold] = useState(String(initial?.low_stock_threshold ?? 0));
  const [packSize, setPackSize] = useState(
    initial?.pack_size == null ? '' : String(initial.pack_size),
  );
  // Kept while Kind is switched away, so switching back restores it.
  const [scheduleDraft, setScheduleDraft] = useState<DoseScheduleDraft>(emptyScheduleDraft);
  const asksSchedule = kind === 'medication' && (!initial || initial.kind === 'supply');
  const schedule = asksSchedule ? scheduleInputFrom(scheduleDraft) : null;
  // Shown once Save is tried, and gone as soon as the schedule is fixed.
  const [triedSave, setTriedSave] = useState(false);
  const problem = asksSchedule && triedSave ? scheduleProblem(scheduleDraft) : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTriedSave(true);
    if (asksSchedule && !schedule) return;
    const fields = {
      name: name.trim(),
      strength: kind === 'medication' && strength.trim() ? strength.trim() : null,
      unit: unit.trim(),
      low_stock_threshold: Number(threshold),
      pack_size: packSize.trim() ? Number(packSize) : null,
    };
    if (props.initial) {
      props.onSubmit(schedule ? { ...fields, kind: 'medication', schedule } : { ...fields, kind });
    } else if (kind === 'supply') {
      props.onSubmit({ ...fields, quantity: Number(quantity), kind: 'supply' });
    } else if (schedule) {
      props.onSubmit({ ...fields, quantity: Number(quantity), kind: 'medication', schedule });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Label>
        Name
        <Input required value={name} onChange={(e) => setName(e.target.value)} />
      </Label>
      <Label>
        Kind
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as StockItemKind)}>
          <option value="medication">Medication</option>
          <option value="supply">Supply</option>
        </NativeSelect>
      </Label>
      {kind === 'medication' && (
        <Label>
          Strength
          <Input
            placeholder="50 mg"
            value={strength}
            onChange={(e) => setStrength(e.target.value)}
          />
        </Label>
      )}
      <Label>
        Unit
        <Input
          required
          placeholder="pill, ml, strip, piece"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
        />
      </Label>
      {initial ? (
        <p className="text-muted-foreground">
          To change the quantity, record a Restock or a Stock Count.
        </p>
      ) : (
        <Label>
          Quantity
          <Input
            type="number"
            step="any"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </Label>
      )}
      <Label>
        Low-Stock Threshold
        <Input
          type="number"
          step="any"
          min="0"
          required
          value={threshold}
          onChange={(e) => setThreshold(e.target.value)}
        />
      </Label>
      <Label>
        Pack Size
        <Input
          type="number"
          step="any"
          min="0"
          value={packSize}
          onChange={(e) => setPackSize(e.target.value)}
        />
      </Label>
      {asksSchedule && (
        <fieldset className="space-y-3">
          <legend className="mb-1.5 font-medium">Dose Schedule</legend>
          <DoseScheduleFields value={scheduleDraft} onChange={setScheduleDraft} />
        </fieldset>
      )}
      {problem && (
        <Alert role="alert" variant="destructive">
          {problem}
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={submitting}>
        Save
      </Button>
    </form>
  );
}
