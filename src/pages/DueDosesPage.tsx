import { Check, CheckCheck, CircleCheck, Clock, Pill } from 'lucide-react';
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
import { EmptyState, Loading, Page } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatInApp } from '@/lib/time';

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
    <Page
      title="Due Doses"
      eyebrow={formatInApp(new Date().toISOString(), 'EEEE d MMMM')}
      subtitle={doses.length > 0 ? `${doses.length} pending` : undefined}
    >
      {isPending && <Loading />}
      {(error ?? mutationError) && (
        <Alert role="alert" variant="destructive">
          {(error ?? mutationError)?.message}
        </Alert>
      )}
      {done && (
        <Alert role="status" variant="success">
          <CircleCheck aria-hidden />
          {done}
        </Alert>
      )}
      {!isPending && doses.length === 0 && (
        <EmptyState icon={<Pill aria-hidden />}>No Doses due.</EmptyState>
      )}
      {doses.length > 0 && (
        <>
          <ul aria-label="Pending Doses" className="space-y-3">
            {doses.map((dose, index) => {
              const { name, strength, unit } = dose.stock_item;
              const title = strength ? `${name} ${strength}` : name;
              return (
                <li
                  key={dose.id}
                  aria-label={title}
                  className="animate-rise rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring"
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  <div className="flex items-center gap-3">
                    <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-primary-from to-primary-to text-primary-foreground shadow-md shadow-primary/25">
                      <Pill className="size-6" aria-hidden />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-lg leading-tight font-semibold">{title}</p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                          {dose.amount} {unit}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5 shrink-0" aria-hidden />
                          due {formatDueAt(dose.due_at)}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <Button
                      className="flex-1"
                      disabled={busy}
                      onClick={() => change(dose, 'taken')}
                    >
                      <Check aria-hidden />
                      Taken
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => change(dose, 'skipped')}
                    >
                      Skip
                    </Button>
                    {dose.due_at && (
                      <Button variant="outline" disabled={busy} onClick={() => snoozeDose(dose)}>
                        Snooze
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Button
            variant="soft"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
              setDone(null);
              takeAll.mutate(
                doses.map((dose) => dose.id),
                { onSuccess: () => setDone('All taken.') },
              );
            }}
          >
            <CheckCheck aria-hidden />
            All taken
          </Button>
        </>
      )}
      {reminderId && (
        <Button asChild variant="ghost" className="w-full">
          <Link to="/due-doses">All due Doses</Link>
        </Button>
      )}
    </Page>
  );
}
