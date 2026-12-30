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

/** An As Needed Dose that was taken. */
export type AsNeededDose = { taken_at: string; amount: number };

export type RunOut =
  | { kind: 'date'; date: string; daysLeft: number; label: string; red: boolean }
  | { kind: 'out-now'; label: 'Out now'; red: true }
  | { kind: 'not-scheduled'; label: 'Not scheduled'; red: false }
  | { kind: 'no-estimate'; label: 'No estimate yet: log Doses to get one'; red: false }
  | { kind: 'beyond-a-year'; label: 'more than a year'; red: false }
  | { kind: 'none'; label: null; red: false };

/** At or below this many days left, the Run-Out Date shows in red. */
const RED_DAYS = 7;

/** The walk looks this many days ahead, then reads "more than a year". */
const HORIZON_DAYS = 365;

/** As Needed use is averaged over this many days, today included. */
export const AS_NEEDED_WINDOW_DAYS = 60;

/** Repeatedly subtracting a fractional average drifts by far less than this. */
const ROUNDING = 1e-9;

/**
 * A medication's Run-Out Date: the first day its stock can no longer fully
 * cover its next Dose. Display-only; it never writes data.
 */
export function runOutDate(
  item: RunOutItem,
  schedules: ScheduleVersion[],
  asNeededDoses: AsNeededDose[],
  now: Date,
): RunOut {
  if (item.kind !== 'medication' || item.archived_at) return NONE;
  if (item.quantity <= 0) return { kind: 'out-now', label: 'Out now', red: true };
  if (schedules.length === 0) return { kind: 'not-scheduled', label: 'Not scheduled', red: false };

  const today = todayInApp(now);
  const dailyAverage = asNeededDailyAverage(asNeededDoses, versionOn(today, schedules), today);
  let stock = item.quantity;
  let used = false;
  for (let date = today; daysBetween(today, date) <= HORIZON_DAYS; date = nextDate(date)) {
    const version = versionOn(date, schedules);
    if (!version) continue;
    // Stock lasts until an As Needed day whose use is unknown: a guess could hide a real run-out.
    if (version.pattern === 'as_needed' && dailyAverage === 0) {
      return { kind: 'no-estimate', label: 'No estimate yet: log Doses to get one', red: false };
    }
    // An As Needed day uses the daily average; any other day, its Doses still ahead.
    const amounts =
      version.pattern === 'as_needed'
        ? [dailyAverage]
        : dosesOn(date, version)
            .filter((due) => due.at > now)
            .map((due) => due.amount);
    for (const amount of amounts) {
      if (stock < amount - ROUNDING) return dateResult(date, daysBetween(today, date));
      stock -= amount;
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
 * Units used per day, on average, by As Needed Doses over the last 60 days, or
 * since the current As Needed version started if that is shorter.
 */
function asNeededDailyAverage(
  doses: AsNeededDose[],
  current: ScheduleVersion | undefined,
  today: string,
): number {
  // Today counts as a day, so a version that started today has a window of 1.
  const windowDays =
    current?.pattern === 'as_needed'
      ? Math.min(AS_NEEDED_WINDOW_DAYS, daysBetween(current.effective_from, today) + 1)
      : AS_NEEDED_WINDOW_DAYS;
  const total = doses
    .filter((dose) => daysBetween(todayInApp(new Date(dose.taken_at)), today) < windowDays)
    .reduce((sum, dose) => sum + dose.amount, 0);
  return total / windowDays;
}

/** The version in force on a date ("2027-02-11"), if any. */
export function versionOn(date: string, schedules: ScheduleVersion[]): ScheduleVersion | undefined {
  return schedules.find(
    (s) => s.effective_from <= date && (s.effective_to === null || date < s.effective_to),
  );
}

/** The Doses a version would create on a day, in time order. */
function dosesOn(date: string, version: ScheduleVersion): { at: Date; amount: number }[] {
  if (!hasDosesOn(date, version)) return [];
  const [y = 0, mo = 1, d = 1] = date.split('-').map(Number);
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
