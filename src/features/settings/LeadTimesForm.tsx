import { useState, type FormEvent } from 'react';
import { leadDaysError, type LeadDays } from './leadDays';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const fields = ['First notice', 'Second notice', 'Last notice'] as const;

/**
 * The Authorization lead times: the Alert enters the Alerts list at the first
 * and is pushed at the Daily Alert Time on each.
 */
export function LeadTimesForm({
  value,
  submitting = false,
  onSubmit,
}: {
  value: LeadDays;
  submitting?: boolean;
  onSubmit: (days: LeadDays) => void;
}) {
  const [days, setDays] = useState<string[]>(value.map(String));
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = days.map((d) => (d.trim() === '' ? NaN : Number(d)));
    const message = leadDaysError(parsed);
    setError(message);
    if (!message) onSubmit(parsed as LeadDays);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      {fields.map((label, i) => (
        <Label key={label}>
          {label} (days before expiry)
          <Input
            type="number"
            inputMode="numeric"
            min="0"
            max="365"
            step="1"
            value={days[i]}
            onChange={(e) => setDays((prev) => prev.map((d, j) => (j === i ? e.target.value : d)))}
          />
        </Label>
      ))}
      {error && (
        <Alert role="alert" variant="destructive">
          {error}
        </Alert>
      )}
      <Button type="submit" disabled={submitting}>
        Save lead times
      </Button>
    </form>
  );
}
