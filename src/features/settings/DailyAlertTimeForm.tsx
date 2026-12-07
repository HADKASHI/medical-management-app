import { useState, type FormEvent } from 'react';

const fieldClass = 'block w-full rounded border border-gray-300 px-3 py-2';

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
      <label className="block">
        Daily Alert Time
        <input
          className={fieldClass}
          type="time"
          step="60"
          value={time}
          onChange={(e) => setTime(e.target.value)}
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
        Save Daily Alert Time
      </button>
    </form>
  );
}
