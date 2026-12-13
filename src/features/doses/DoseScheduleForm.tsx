import { useState, type FormEvent } from 'react';
import type { DoseScheduleInput, DoseSchedulePattern } from './doseSchedules';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type TimeRow = { time_of_day: string; amount: string };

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
  const [pattern, setPattern] = useState<DoseSchedulePattern>(initial?.pattern ?? 'daily');
  const [times, setTimes] = useState<TimeRow[]>(
    initial?.times.length
      ? initial.times.map((t) => ({ time_of_day: t.time_of_day, amount: String(t.amount) }))
      : [{ time_of_day: '08:00', amount: '1' }],
  );
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
  const [intervalDays, setIntervalDays] = useState(String(initial?.interval_days ?? 2));
  const [effectiveFrom, setEffectiveFrom] = useState(initial?.effective_from ?? '');

  function updateTime(index: number, change: Partial<TimeRow>) {
    setTimes((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  function toggleWeekday(day: number) {
    setWeekdays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({
      pattern,
      times:
        pattern === 'as_needed'
          ? []
          : times.map((t) => ({ time_of_day: t.time_of_day, amount: Number(t.amount) })),
      weekdays: pattern === 'weekdays' ? [...weekdays].sort((a, b) => a - b) : null,
      interval_days: pattern === 'every_n_days' ? Number(intervalDays) : null,
      effective_from: effectiveFrom || null,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Label>
        Pattern
        <NativeSelect
          value={pattern}
          onChange={(e) => setPattern(e.target.value as DoseSchedulePattern)}
        >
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
            onChange={(e) => setIntervalDays(e.target.value)}
          />
        </Label>
      )}
      {pattern !== 'as_needed' && (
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
                  onClick={() => setTimes((rows) => rows.filter((_, i) => i !== index))}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() => setTimes((rows) => [...rows, { time_of_day: '', amount: '1' }])}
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
          onChange={(e) => setEffectiveFrom(e.target.value)}
        />
      </Label>
      <Button type="submit" className="w-full" disabled={submitting}>
        Save schedule
      </Button>
    </form>
  );
}
