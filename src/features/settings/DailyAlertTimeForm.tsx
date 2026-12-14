import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * The Daily Alert Time (Asia/Jerusalem wall clock): when the day's Alert
 * pushes go out as one push. `value` is the database's "HH:MM:SS".
 */
export function DailyAlertTimeForm({
  value,
  submitting = false,
  onSubmit,
}: {
  value: string;
  submitting?: boolean;
  onSubmit: (time: string) => void;
}) {
  const [time, setTime] = useState(value.slice(0, 5));
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    setError(valid ? null : 'Enter a time');
    if (valid) onSubmit(time);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <Label>
        Daily Alert Time
        <Input type="time" step="60" value={time} onChange={(e) => setTime(e.target.value)} />
      </Label>
      {error && (
        <Alert role="alert" variant="destructive">
          {error}
        </Alert>
      )}
      <Button type="submit" disabled={submitting}>
        Save Daily Alert Time
      </Button>
    </form>
  );
}
