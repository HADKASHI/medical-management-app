import { useState, type FormEvent } from 'react';
import { DoseScheduleFields } from './DoseScheduleFields';
import { scheduleDraftFrom, scheduleInputFrom, type DoseScheduleDraft } from './scheduleDraft';
import type { DoseScheduleInput } from './doseSchedules';
import { Button } from '@/components/ui/button';

/**
 * Edit a medication's Dose Schedule. Saving makes a new version; the database
 * ends the current one. Only the fields of the chosen pattern are submitted.
 */
export function DoseScheduleForm({
  initial,
  submitting = false,
  onSubmit,
}: {
  initial?: DoseScheduleInput | null;
  submitting?: boolean;
  onSubmit: (input: DoseScheduleInput) => void;
}) {
  const [draft, setDraft] = useState<DoseScheduleDraft>(() => scheduleDraftFrom(initial));

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const input = scheduleInputFrom(draft);
    if (input) onSubmit(input);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <DoseScheduleFields value={draft} onChange={setDraft} />
      <Button type="submit" className="w-full" disabled={submitting}>
        Save schedule
      </Button>
    </form>
  );
}
