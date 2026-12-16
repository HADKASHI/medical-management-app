import { useState, type FormEvent } from 'react';
import { DoseScheduleFields } from './DoseScheduleFields';
import {
  scheduleDraftFrom,
  scheduleInputFrom,
  scheduleProblem,
  type DoseScheduleDraft,
} from './scheduleDraft';
import type { DoseScheduleInput } from './doseSchedules';
import { Alert } from '@/components/ui/alert';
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
  // Shown once Save is tried, and gone as soon as the draft is fixed.
  const [triedSave, setTriedSave] = useState(false);
  const problem = triedSave ? scheduleProblem(draft) : null;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTriedSave(true);
    const input = scheduleInputFrom(draft);
    if (input) onSubmit(input);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <DoseScheduleFields value={draft} onChange={setDraft} />
      {problem && (
        <Alert role="alert" variant="destructive">
          {problem}
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={submitting}>
        Save schedule
      </Button>
    </form>
  );
}
