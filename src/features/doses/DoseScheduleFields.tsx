import { useEffect, useRef } from 'react';
import type { DoseSchedulePattern } from './doseSchedules';
import { scheduleProblem, type DoseScheduleDraft, type TimeRow } from './scheduleDraft';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  const firstWeekday = useRef<HTMLInputElement>(null);
  const addTime = useRef<HTMLButtonElement>(null);
  const weekdayProblem = pattern === 'weekdays' ? scheduleProblem(value) : null;

  // The browser can't tell that one of the weekdays must be ticked, so the
  // first box carries the problem: Save then stops there, focuses it and
  // reads the reason, as it does for the required Pattern.
  useEffect(() => {
    firstWeekday.current?.setCustomValidity(weekdayProblem ?? '');
  }, [weekdayProblem]);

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
                ref={day === 0 ? firstWeekday : undefined}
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
                  aria-label={`Remove ${row.time_of_day || `time ${index + 1}`}`}
                  onClick={() => {
                    update({ times: times.filter((_, i) => i !== index) });
                    // The pressed button goes away with its row; keep focus in the form.
                    addTime.current?.focus();
                  }}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
          <Button
            ref={addTime}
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
