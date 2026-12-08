import { useState, type FormEvent } from 'react';

const fieldClass = 'block w-full rounded border border-gray-300 px-3 py-2';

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
      <label className="block">
        Work email address
        <input
          className={fieldClass}
          type="email"
          inputMode="email"
          autoComplete="off"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="rounded border border-gray-300 px-4 py-2 disabled:opacity-50"
      >
        Save work address
      </button>
    </form>
  );
}
