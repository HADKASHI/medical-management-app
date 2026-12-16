import type { DoseScheduleInput, DoseSchedulePattern } from './doseSchedules';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type TimeRow = { time_of_day: string; amount: string };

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

/** The schedule to save, with only the chosen pattern's fields; null until a pattern is picked. */
export function scheduleInputFrom(draft: DoseScheduleDraft): DoseScheduleInput | null {
  const { pattern } = draft;
  if (pattern === '') return null;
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

/**
 * The fields of a Dose Schedule, without a form or Save of their own, so they
 * can sit inside another form. The parent holds the draft.
 */
export function DoseScheduleFields({
  value,
  onChange,
}: {
  value: DoseScheduleDraft;
  onChange: (draft: DoseScheduleDraft) => void;
}) {
  const { pattern, times, weekdays, intervalDays, effectiveFrom } = value;

  function update(change: Partial<DoseScheduleDraft>) {
    onChange({ ...value, ...change });
  }

  function choosePattern(next: DoseSchedulePattern) {
    // A blank draft gets its first Dose Time row once a timed pattern is picked.
    const needsRow = next !== 'as_needed' && times.length === 0;
    update({ pattern: next, times: needsRow ? [{ time_of_day: '', amount: '1' }] : times });
  }

  function updateTime(index: number, change: Partial<TimeRow>) {
    update({ times: times.map((row, i) => (i === index ? { ...row, ...change } : row)) });
  }

  function toggleWeekday(day: number) {
    update({
      weekdays: weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day],
    });
  }

  return (
    <>
      <Label>
        Pattern
        <NativeSelect
          required
          value={pattern}
          onChange={(e) => choosePattern(e.target.value as DoseSchedulePattern)}
        >
          {pattern === '' && (
            <option value="" disabled>
              Choose a pattern
            </option>
          )}
          <option value="daily">Daily</option>
          <option value="weekdays">Certain weekdays</option>
          <option value="every_n_days">Every N days</option>
          <option value="as_needed">As Needed</option>
        </NativeSelect>
      </Label>
      {pattern === 'weekdays' && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1.5 text-sm font-medium">Weekdays</legend>
          {weekdayNames.map((name, day) => (
            <label
              key={name}
              className="flex h-11 items-center gap-2 rounded-xl border border-input bg-card px-3 text-base has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-disabled:opacity-50 [&_input]:size-4"
            >
              <input
                type="checkbox"
                checked={weekdays.includes(day)}
                onChange={() => toggleWeekday(day)}
              />
              {name}
            </label>
          ))}
        </fieldset>
      )}
      {pattern === 'every_n_days' && (
        <Label>
          Every N days
          <Input
            type="number"
            min="1"
            step="1"
            required
            value={intervalDays}
            onChange={(e) => update({ intervalDays: e.target.value })}
          />
        </Label>
      )}
      {pattern !== '' && pattern !== 'as_needed' && (
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium">Dose Times (Israel time)</legend>
          {times.map((row, index) => (
            <div key={index} className="flex items-end gap-2">
              <Label className="flex-1">
                Time
                <Input
                  type="time"
                  required
                  value={row.time_of_day}
                  onChange={(e) => updateTime(index, { time_of_day: e.target.value })}
                />
              </Label>
              <Label className="flex-1">
                Amount
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={row.amount}
                  onChange={(e) => updateTime(index, { amount: e.target.value })}
                />
              </Label>
              {times.length > 1 && (
                <Button
                  variant="outline"
                  onClick={() => update({ times: times.filter((_, i) => i !== index) })}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() => update({ times: [...times, { time_of_day: '', amount: '1' }] })}
          >
            Add time
          </Button>
        </fieldset>
      )}
      <Label>
        Starts on
        <Input
          type="date"
          value={effectiveFrom}
          onChange={(e) => update({ effectiveFrom: e.target.value })}
        />
      </Label>
    </>
  );
}
