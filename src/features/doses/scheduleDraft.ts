import type { DoseScheduleInput, DoseSchedulePattern } from './doseSchedules';

export type TimeRow = { time_of_day: string; amount: string };

/** A Dose Schedule as typed so far; `pattern` is '' until one is picked. */
export type DoseScheduleDraft = {
  pattern: DoseSchedulePattern | '';
  times: TimeRow[];
  weekdays: number[];
  intervalDays: string;
  effectiveFrom: string;
};

/** A blank draft: no pattern picked and no Dose Times yet. */
export function emptyScheduleDraft(): DoseScheduleDraft {
  return { pattern: '', times: [], weekdays: [], intervalDays: '2', effectiveFrom: '' };
}

/** A draft from a saved schedule, or daily at 08:00 × 1 when there is none. */
export function scheduleDraftFrom(initial?: DoseScheduleInput | null): DoseScheduleDraft {
  return {
    pattern: initial?.pattern ?? 'daily',
    times: initial?.times.length
      ? initial.times.map((t) => ({ time_of_day: t.time_of_day, amount: String(t.amount) }))
      : [{ time_of_day: '08:00', amount: '1' }],
    weekdays: initial?.weekdays ?? [],
    intervalDays: String(initial?.interval_days ?? 2),
    effectiveFrom: initial?.effective_from ?? '',
  };
}

/** What still keeps the draft from being saved, as a message for the owner; null when nothing. */
export function scheduleProblem(draft: DoseScheduleDraft): string | null {
  if (draft.pattern === '') return 'Choose a pattern for the Dose Schedule.';
  if (draft.pattern === 'weekdays' && draft.weekdays.length === 0) {
    return 'Pick at least one weekday.';
  }
  return null;
}

/**
 * The schedule to save, with only the chosen pattern's fields; null while
 * `scheduleProblem` reports something.
 */
export function scheduleInputFrom(draft: DoseScheduleDraft): DoseScheduleInput | null {
  const { pattern } = draft;
  if (pattern === '' || scheduleProblem(draft)) return null;
  return {
    pattern,
    times:
      pattern === 'as_needed'
        ? []
        : draft.times.map((t) => ({ time_of_day: t.time_of_day, amount: Number(t.amount) })),
    weekdays: pattern === 'weekdays' ? [...draft.weekdays].sort((a, b) => a - b) : null,
    interval_days: pattern === 'every_n_days' ? Number(draft.intervalDays) : null,
    effective_from: draft.effectiveFrom || null,
  };
}
