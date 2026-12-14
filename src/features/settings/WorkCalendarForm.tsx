import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// Same rule as the settings.work_calendar_email check constraint.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * The owner's work address: where Work Calendar Invites go. Empty means none,
 * so no invites are sent.
 */
export function WorkCalendarForm({
  value,
  submitting = false,
  onSubmit,
}: {
  value: string | null;
  submitting?: boolean;
  onSubmit: (address: string | null) => void;
}) {
  const [address, setAddress] = useState(value ?? '');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = address.trim();
    if (trimmed !== '' && !EMAIL.test(trimmed)) {
      setError('Enter an email address, or leave it empty to send no invites.');
      return;
    }
    setError(null);
    onSubmit(trimmed === '' ? null : trimmed);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <Label>
        Work email address
        <Input
          type="email"
          inputMode="email"
          autoComplete="off"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Label>
      {error && (
        <Alert role="alert" variant="destructive">
          {error}
        </Alert>
      )}
      <Button type="submit" disabled={submitting}>
        Save work address
      </Button>
    </form>
  );
}
