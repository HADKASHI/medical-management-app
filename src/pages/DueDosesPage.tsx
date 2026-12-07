import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  useDueDoses,
  useSetDoseStatus,
  useSnoozeDose,
  useTakeDoses,
  type DueDose,
  type DoseStatus,
} from '@/features/doses/dueDoses';
import { formatInApp } from '@/lib/time';

const buttonClass = 'rounded border border-gray-300 px-3 py-1 disabled:opacity-50';

/** A Dose's due time on the owner's Israel wall clock: "Mon 5 Jan, 08:00". */
function formatDueAt(dueAt: string | null): string {
  if (!dueAt) return 'As Needed';
  return formatInApp(dueAt, 'EEE d MMM, HH:mm');
}

/**
 * Pending Doses, each with Taken / Skip / Snooze, plus All taken. A Dose
 * Reminder opens it with `?reminder=<id>`: only that push's still-pending Doses.
 */
export function DueDosesPage() {
  const [searchParams] = useSearchParams();
  const reminderId = searchParams.get('reminder') ?? undefined;
  const { data, isPending, error } = useDueDoses(reminderId);
  const setStatus = useSetDoseStatus();
  const snooze = useSnoozeDose();
  const takeAll = useTakeDoses();
  const [done, setDone] = useState<string | null>(null);
  const doses = data ?? [];
  const busy = setStatus.isPending || takeAll.isPending || snooze.isPending;
  const mutationError = setStatus.error ?? takeAll.error ?? snooze.error;

  function change(dose: DueDose, status: DoseStatus) {
    setDone(null);
    setStatus.mutate(
      { doseId: dose.id, status },
      {
        onSuccess: () =>
          setDone(`${dose.stock_item.name} ${status === 'taken' ? 'taken' : 'skipped'}.`),
      },
    );
  }

  function snoozeDose(dose: DueDose) {
    setDone(null);
    snooze.mutate(dose.id, {
      onSuccess: () => setDone(`${dose.stock_item.name} snoozed for 30 minutes.`),
    });
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Due Doses</h1>
      {isPending && <p>Loading…</p>}
      {(error ?? mutationError) && (
        <p role="alert" className="text-red-700">
          {(error ?? mutationError)?.message}
        </p>
      )}
      {!isPending && doses.length === 0 && <p>No Doses due.</p>}
      {doses.length > 0 && (
        <>
          <ul aria-label="Pending Doses" className="divide-y divide-gray-200">
            {doses.map((dose) => {
              const { name, strength, unit } = dose.stock_item;
              const title = strength ? `${name} ${strength}` : name;
              return (
                <li key={dose.id} aria-label={title} className="space-y-1 py-2">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-gray-600">
                    <span>
                      {dose.amount} {unit}
                    </span>{' '}
                    · due {formatDueAt(dose.due_at)}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={() => change(dose, 'taken')}
                    >
                      Taken
                    </button>
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={() => change(dose, 'skipped')}
                    >
                      Skip
                    </button>
                    {dose.due_at && (
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => snoozeDose(dose)}
                      >
                        Snooze
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => {
              setDone(null);
              takeAll.mutate(
                doses.map((dose) => dose.id),
                { onSuccess: () => setDone('All taken.') },
              );
            }}
          >
            All taken
          </button>
        </>
      )}
      {done && <p role="status">{done}</p>}
      {reminderId && (
        <Link to="/due-doses" className="block underline">
          All due Doses
        </Link>
      )}
      <Link to="/" className="block underline">
        Home
      </Link>
    </main>
  );
}
