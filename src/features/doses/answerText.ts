import { formatInApp, todayInApp } from '@/lib/time';
import type { Answer, AnswerMessage } from './answerQueue';

/** "08:02", or "Mon 5 Jan, 08:02" when that isn't today. */
export function answerTime(iso: string, now: Date): string {
  const today = todayInApp(new Date(iso)) === todayInApp(now);
  return formatInApp(iso, today ? 'HH:mm' : 'EEE d MMM, HH:mm');
}

/** " due 08:00" for a scheduled Dose, which tells an item's Doses apart. */
function dueText({ dose }: Answer, now: Date): string {
  return dose ? ` due ${answerTime(dose.dueAt, now)}` : '';
}

/** "Medication A due 08:00, taken 08:02", or without the due time for an As Needed log. */
export function answerLabel(answer: Answer, now: Date): string {
  return `${answer.title}${dueText(answer, now)}, ${answer.status} ${answerTime(answer.tappedAt, now)}`;
}

const REFUSALS: Record<string, string> = {
  no_dose: 'this Dose is no longer in the schedule',
  window_ended: 'the Dose was already missed',
  already_taken: 'the Dose was already marked taken',
  archived: 'the Stock Item was Archived',
  not_as_needed: 'the Stock Item was not As Needed then',
};

/** What the owner is told about an Answer after it was sent. */
export function messageText({ answer, result }: AnswerMessage, now: Date): string {
  const label = answerLabel(answer, now);
  const other =
    result.other_answered_at &&
    `${result.other_status} at ${answerTime(result.other_answered_at, now)}`;
  const parts: string[] = [];
  if (result.outcome === 'refused') {
    parts.push(
      `${label}, was not saved: ${REFUSALS[result.reason ?? ''] ?? 'the server refused it'}.`,
    );
  } else if (result.outcome === 'kept_other') {
    parts.push(
      `${label}, was not saved: this Dose was already ${other}, and the first answer counts.`,
    );
  } else if (result.outcome === 'replaced_other') {
    parts.push(`${label}, was saved. It replaced ${other}, because the first answer counts.`);
  }
  if (result.stock_counted_at) {
    parts.push(
      `${answer.title} was counted at ${answerTime(result.stock_counted_at, now)}, after the Dose${answer.dose ? `${dueText(answer, now)},` : ''} taken ${answerTime(answer.tappedAt, now)}, so stock was not reduced. Count again if that’s wrong.`,
    );
  }
  return parts.join(' ');
}
