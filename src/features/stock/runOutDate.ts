import { TZDate } from '@date-fns/tz';
import { addDays, differenceInCalendarDays, format, getDay, parseISO } from 'date-fns';
import type { Database } from '@/lib/database.types';
import { APP_TIME_ZONE, todayInApp } from '@/lib/time';

type Tables = Database['public']['Tables'];

/** The parts of a Stock Item the Run-Out Date depends on. */
export type RunOutItem = Pick<Tables['stock_items']['Row'], 'kind' | 'quantity' | 'archived_at'>;

/** One version of a Dose Schedule with its Dose Times, as the database returns it. */
export type ScheduleVersion = Pick<
  Tables['dose_schedules']['Row'],
  'pattern' | 'weekdays' | 'interval_days' | 'effective_from' | 'effective_to' | 'created_at'
> & { dose_times: Pick<Tables['dose_times']['Row'], 'time_of_day' | 'amount'>[] };

export type RunOut =
  | { kind: 'date'; date: string; daysLeft: number; label: string; red: boolean }
  | { kind: 'out-now'; label: 'Out now'; red: true }
  | { kind: 'not-scheduled'; label: 'Not scheduled'; red: false }
  | { kind: 'beyond-a-year'; label: 'more than a year'; red: false }
  | { kind: 'none'; label: null; red: false };

/** At or below this many days left, the Run-Out Date shows in red. */
const RED_DAYS = 7;

/** The walk looks this many days ahead, then reads "more than a year". */
const HORIZON_DAYS = 365;

/**
 * A medication's Run-Out Date: the first day its stock can no longer fully
 * cover its next Dose. Display-only; it never writes data.
 */
export function runOutDate(item: RunOutItem, schedules: ScheduleVersion[], now: Date): RunOut {
  if (item.kind !== 'medication' || item.archived_at) return NONE;
  if (item.quantity <= 0) return { kind: 'out-now', label: 'Out now', red: true };
  if (schedules.length === 0) return { kind: 'not-scheduled', label: 'Not scheduled', red: false };

  const today = todayInApp(now);
  let stock = item.quantity;
  let used = false;
  for (let date = today; daysBetween(today, date) <= HORIZON_DAYS; date = nextDate(date)) {
    const doses = dosesOn(date, schedules);
    // A pattern this walk can't count yet: a guess here could hide a real run-out.
    if (doses === null) return NONE;
    for (const due of doses) {
      if (due.at <= now) continue;
      if (stock < due.amount) {
        return dateResult(date, daysBetween(today, date));
      }
      stock -= due.amount;
      used = true;
    }
  }
  return used ? { kind: 'beyond-a-year', label: 'more than a year', red: false } : NONE;
}

const NONE: RunOut = { kind: 'none', label: null, red: false };

function dateResult(date: string, daysLeft: number): RunOut {
  const label =
    daysLeft === 0
      ? 'runs out today'
      : daysLeft === 1
        ? 'runs out tomorrow'
        : `runs out in ~${daysLeft} days (${format(parseISO(date), 'EEE d MMM')})`;
  return { kind: 'date', date, daysLeft, label, red: daysLeft <= RED_DAYS };
}

// Days are calendar dates ("2027-02-11"), so the device's own zone never matters.
function nextDate(date: string): string {
  return format(addDays(parseISO(date), 1), 'yyyy-MM-dd');
}

function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

/**
 * The Doses a day's version in force would create, in time order, or `null`
 * when that version is As Needed, which can't be counted yet.
 */
function dosesOn(
  date: string,
  schedules: ScheduleVersion[],
): { at: Date; amount: number }[] | null {
  const [y = 0, mo = 1, d = 1] = date.split('-').map(Number);
  const version = schedules.find(
    (s) => s.effective_from <= date && (s.effective_to === null || date < s.effective_to),
  );
  if (!version) return [];
  if (version.pattern === 'as_needed') return null;
  if (!hasDosesOn(date, version)) return [];
  return version.dose_times
    .map((t) => {
      const [h = 0, m = 0] = t.time_of_day.split(':').map(Number);
      const at = new TZDate(y, mo - 1, d, h, m, APP_TIME_ZONE);
      return { at: new Date(+at), amount: t.amount };
    })
    .filter((due) => due.at >= new Date(version.created_at))
    .sort((a, b) => +a.at - +b.at);
}

/** Whether the version's pattern falls on this date, by the same rules as `app.generate_doses()`. */
function hasDosesOn(date: string, version: ScheduleVersion): boolean {
  switch (version.pattern) {
    case 'daily':
      return true;
    case 'weekdays':
      // 0 = Sunday, as in the database.
      return version.weekdays?.includes(getDay(parseISO(date))) ?? false;
    case 'every_n_days':
      return (
        version.interval_days !== null &&
        daysBetween(version.effective_from, date) % version.interval_days === 0
      );
    case 'as_needed':
      return false;
  }
}
