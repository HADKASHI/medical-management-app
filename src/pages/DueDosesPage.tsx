import { Check, CheckCheck, CircleCheck, Clock, Pill } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnswerMessages, WaitingAnswers } from '@/features/doses/AnswerLists';
import type { Answer } from '@/features/doses/answerQueue';
import { answerDoses, useAnswers } from '@/features/doses/answers';
import { answerTime } from '@/features/doses/answerText';
import {
  dueNow,
  useDoseList,
  useReminderDoseIds,
  useSnoozeDose,
  type ListedDose,
} from '@/features/doses/dueDoses';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { isConnectionError, useOnline } from '@/lib/connection';
import { formatInApp } from '@/lib/time';
import { useNow } from '@/lib/useNow';

/** A Dose's due time on the owner's Israel wall clock: "Mon 5 Jan, 08:00". */
function formatDueAt(dueAt: string): string {
  return formatInApp(dueAt, 'EEE d MMM, HH:mm');
}

/**
 * Pending Doses, each with Taken / Skip / Snooze, plus All taken. A Dose
 * Reminder opens it with `?reminder=<id>`: only that push's still-pending Doses.
 * Taken and Skip work offline (stack.md#offline-dose-logging); Snooze moves a
 * push the server sends, so it doesn't.
 */
export function DueDosesPage() {
  const [searchParams] = useSearchParams();
  const reminderId = searchParams.get('reminder') ?? undefined;
  const { data: list, isPending, error: listError } = useDoseList();
  const reminder = useReminderDoseIds(reminderId);
  const { waiting } = useAnswers();
  const online = useOnline();
  const now = useNow();
  const snooze = useSnoozeDose();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<Error | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const reminded = reminder.data;
  // Which Doses a push was about may not be saved on the device: show them all.
  const loadingReminder = reminderId !== undefined && !reminded && online && !reminder.error;
  const doses = loadingReminder
    ? []
    : dueNow(list ?? [], waiting, now).filter(
        (dose) => !reminded || (dose.dose_id !== null && reminded.includes(dose.dose_id)),
      );
  const loading = isPending || loadingReminder;
  const busy = saving || snooze.isPending;
  // With a saved list to show, a failed connection is no news.
  const error =
    saveError ?? snooze.error ?? (list && isConnectionError(listError) ? null : listError);

  /** "Medication A due 08:00": an item can have several Doses waiting. */
  const named = (dose: ListedDose) => `${dose.name} due ${answerTime(dose.due_at, now)}`;

  async function answer(answered: ListedDose[], status: Answer['status'], message: string) {
    setDone(null);
    setSaveError(null);
    setSaving(true);
    try {
      await answerDoses(answered, status);
      setDone(message);
    } catch (e) {
      setSaveError(e instanceof Error ? e : new Error('The Dose could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  function snoozeDose(dose: ListedDose) {
    if (dose.dose_id === null) return;
    setDone(null);
    snooze.mutate(dose.dose_id, {
      onSuccess: () => setDone(`${named(dose)} snoozed for 30 minutes.`),
    });
  }

  return (
    <Page
      title="Due Doses"
      eyebrow={formatInApp(new Date().toISOString(), 'EEEE d MMMM')}
      subtitle={doses.length > 0 ? `${doses.length} pending` : undefined}
    >
      <AnswerMessages />
      {loading && <Loading />}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {done && (
        <Alert role="status" variant="success">
          <CircleCheck aria-hidden />
          {done}
        </Alert>
      )}
      {!loading && doses.length === 0 && (
        <EmptyState icon={<Pill aria-hidden />}>No Doses due.</EmptyState>
      )}
      {doses.length > 0 && (
        <>
          <ul aria-label="Pending Doses" className="space-y-3">
            {doses.map((dose, index) => {
              const { name, strength, unit } = dose;
              const title = strength ? `${name} ${strength}` : name;
              const textId = `dose-${index}`; // tells its buttons apart from another Dose's
              return (
                <li
                  key={`${dose.dose_schedule_id} ${dose.due_at}`}
                  aria-label={`${title}, due ${formatDueAt(dose.due_at)}`}
                  className="animate-rise rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring"
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  <div className="flex items-center gap-3">
                    <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-primary-from to-primary-to text-primary-foreground shadow-md shadow-primary/25">
                      <Pill className="size-6" aria-hidden />
                    </div>
                    <div id={textId} className="min-w-0 space-y-1">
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
                      aria-describedby={textId}
                      disabled={busy}
                      onClick={() => answer([dose], 'taken', `${named(dose)} taken.`)}
                    >
                      <Check aria-hidden />
                      Taken
                    </Button>
                    <Button
                      variant="outline"
                      aria-describedby={textId}
                      disabled={busy}
                      onClick={() => answer([dose], 'skipped', `${named(dose)} skipped.`)}
                    >
                      Skip
                    </Button>
                    <Button
                      variant="outline"
                      aria-describedby={textId}
                      disabled={busy || !online || dose.dose_id === null}
                      onClick={() => snoozeDose(dose)}
                    >
                      Snooze
                    </Button>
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
            onClick={() => answer(doses, 'taken', 'All taken.')}
          >
            <CheckCheck aria-hidden />
            All taken
          </Button>
        </>
      )}
      <WaitingAnswers />
      {reminderId && (
        <Button asChild variant="ghost" className="w-full">
          <Link to="/due-doses">All due Doses</Link>
        </Button>
      )}
    </Page>
  );
}
