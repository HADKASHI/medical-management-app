import { describe, expect, it } from 'vitest';
import { runOutDate, type RunOutItem, type ScheduleVersion } from './runOutDate';

// Wed 10 Feb 2027, 12:00 in Asia/Jerusalem (UTC+2 in winter).
const NOW = new Date('2027-02-10T10:00:00Z');

function medication(overrides: Partial<RunOutItem> = {}): RunOutItem {
  return { kind: 'medication', quantity: 30, archived_at: null, ...overrides };
}

function daily(
  times: [string, number][],
  overrides: Partial<ScheduleVersion> = {},
): ScheduleVersion {
  return {
    pattern: 'daily',
    weekdays: null,
    interval_days: null,
    effective_from: '2027-01-01',
    effective_to: null,
    created_at: '2027-01-01T06:00:00Z',
    dose_times: times.map(([time_of_day, amount]) => ({ time_of_day, amount })),
    ...overrides,
  };
}

describe('Run-Out Date: daily schedule', () => {
  it('runs out on the day of the first Dose the stock cannot fully cover', () => {
    const result = runOutDate(medication({ quantity: 1 }), [daily([['08:00:00', 2]])], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-11', daysLeft: 1 });
  });

  it("counts only Doses due after now, not today's earlier ones still pending, missed or skipped", () => {
    const schedule = daily([
      ['08:00:00', 2],
      ['20:00:00', 2],
    ]);

    const result = runOutDate(medication({ quantity: 2 }), [schedule], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-11' });
  });

  it('shows nothing once the walk reaches an As Needed version', () => {
    // Daily until Mon 15 Feb, then As Needed: a pattern this walk cannot count yet.
    const now = daily([['08:00:00', 1]], { effective_to: '2027-02-15' });
    const fromNextWeek = daily([], { pattern: 'as_needed', effective_from: '2027-02-15' });

    const result = runOutDate(medication({ quantity: 30 }), [now, fromNextWeek], NOW);

    expect(result).toEqual({ kind: 'none', label: null, red: false });
  });
});

describe('Run-Out Date: weekdays schedule', () => {
  it('counts only the scheduled weekdays as use', () => {
    // Sundays and Wednesdays: 2 pills cover Sun 14 and Wed 17 Feb, not Sun 21 Feb.
    const sundaysAndWednesdays = daily([['08:00:00', 1]], {
      pattern: 'weekdays',
      weekdays: [0, 3],
    });

    const result = runOutDate(medication({ quantity: 2 }), [sundaysAndWednesdays], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-21', daysLeft: 11 });
  });
});

describe('Run-Out Date: every-N-days schedule', () => {
  it("counts use every N days from the version's effective-from, not from today", () => {
    // Every 3 days from Mon 8 Feb: next on Thu 11, Sun 14 and Wed 17 Feb.
    const everyThirdDay = daily([['08:00:00', 1]], {
      pattern: 'every_n_days',
      interval_days: 3,
      effective_from: '2027-02-08',
    });

    const result = runOutDate(medication({ quantity: 2 }), [everyThirdDay], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-17', daysLeft: 7 });
  });
});

describe('Run-Out Date: schedule versions', () => {
  it('switches to a future version on its effective-from, the day the previous one ends', () => {
    // 1 a day on 11, 12 and 13 Feb, then 2 every other day from Sun 14 Feb.
    // 6 pills: 3 left on the 14th, 1 left on the 16th, when 2 are due.
    const untilThe14th = daily([['08:00:00', 1]], { effective_to: '2027-02-14' });
    const fromThe14th = daily([['08:00:00', 2]], {
      pattern: 'every_n_days',
      interval_days: 2,
      effective_from: '2027-02-14',
    });

    const result = runOutDate(medication({ quantity: 6 }), [untilThe14th, fromThe14th], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-16', daysLeft: 6 });
  });

  it('counts no Dose due before a version saved earlier today', () => {
    // Saved at 09:00 today: 1 pill covers tonight's Dose, not tomorrow morning's.
    const savedThisMorning = daily(
      [
        ['08:00:00', 1],
        ['20:00:00', 1],
      ],
      { effective_from: '2027-02-10', created_at: '2027-02-10T07:00:00Z' },
    );

    const result = runOutDate(medication({ quantity: 1 }), [savedThisMorning], NOW);

    expect(result).toMatchObject({ kind: 'date', date: '2027-02-11' });
  });
});

describe('Run-Out Date: before the walk', () => {
  const oncePerMorning = daily([['08:00:00', 1]]);

  it('is "Out now" at zero or negative stock', () => {
    const outNow = { kind: 'out-now', label: 'Out now', red: true };

    expect(runOutDate(medication({ quantity: 0 }), [oncePerMorning], NOW)).toEqual(outNow);
    expect(runOutDate(medication({ quantity: -2 }), [oncePerMorning], NOW)).toEqual(outNow);
  });

  it('is "Not scheduled" for a medication with no Dose Schedule', () => {
    const result = runOutDate(medication(), [], NOW);

    expect(result).toEqual({ kind: 'not-scheduled', label: 'Not scheduled', red: false });
  });

  it('is "Out now", not "Not scheduled", when stock is gone and there is no Dose Schedule', () => {
    const result = runOutDate(medication({ quantity: 0 }), [], NOW);

    expect(result).toEqual({ kind: 'out-now', label: 'Out now', red: true });
  });

  it('shows nothing for a supply', () => {
    const result = runOutDate(medication({ kind: 'supply', quantity: 0 }), [], NOW);

    expect(result).toEqual({ kind: 'none', label: null, red: false });
  });

  it('shows nothing for an Archived medication', () => {
    const archived = medication({ quantity: 0, archived_at: '2027-02-01T07:00:00Z' });

    expect(runOutDate(archived, [oncePerMorning], NOW)).toEqual({
      kind: 'none',
      label: null,
      red: false,
    });
  });
});

describe('Run-Out Date: horizon', () => {
  const oncePerMorning = daily([['08:00:00', 1]]);

  it('still gives a date at exactly 365 days left', () => {
    const result = runOutDate(medication({ quantity: 364 }), [oncePerMorning], NOW);

    expect(result).toMatchObject({ kind: 'date', daysLeft: 365 });
  });

  it('reads "more than a year" past 365 days', () => {
    const result = runOutDate(medication({ quantity: 365 }), [oncePerMorning], NOW);

    expect(result).toEqual({ kind: 'beyond-a-year', label: 'more than a year', red: false });
  });

  it('shows nothing when no Dose falls within the year', () => {
    const later = daily([['08:00:00', 1]], { effective_from: '2028-06-01' });

    const result = runOutDate(medication(), [later], NOW);

    expect(result).toEqual({ kind: 'none', label: null, red: false });
  });
});

describe('Run-Out Date: label', () => {
  const oncePerMorning = daily([['08:00:00', 1]]);
  const twiceADay = daily([
    ['08:00:00', 1],
    ['20:00:00', 1],
  ]);

  it('reads "runs out today" when a Dose later today cannot be covered', () => {
    const result = runOutDate(medication({ quantity: 0.5 }), [twiceADay], NOW);

    expect(result).toMatchObject({ label: 'runs out today', red: true });
  });

  it('reads "runs out tomorrow" for the next day', () => {
    const result = runOutDate(medication({ quantity: 0.5 }), [oncePerMorning], NOW);

    expect(result).toMatchObject({ label: 'runs out tomorrow', red: true });
  });

  it('reads days left and the date further out', () => {
    // 22 morning Doses cover 11 Feb – 4 Mar; Fri 5 Mar is the first uncovered one.
    const result = runOutDate(medication({ quantity: 22 }), [oncePerMorning], NOW);

    expect(result).toMatchObject({
      date: '2027-03-05',
      daysLeft: 23,
      label: 'runs out in ~23 days (Fri 5 Mar)',
      red: false,
    });
  });

  it('reads "today" and "tomorrow" by the Asia/Jerusalem day, not UTC', () => {
    // 22:30 UTC on 10 Feb is already 00:30 on 11 Feb in Asia/Jerusalem.
    const justAfterMidnight = new Date('2027-02-10T22:30:00Z');

    const result = runOutDate(medication({ quantity: 0.5 }), [oncePerMorning], justAfterMidnight);

    expect(result).toMatchObject({ date: '2027-02-11', label: 'runs out today' });
  });

  it('is red at 7 days left and not at 8', () => {
    expect(runOutDate(medication({ quantity: 6 }), [oncePerMorning], NOW)).toMatchObject({
      daysLeft: 7,
      red: true,
    });
    expect(runOutDate(medication({ quantity: 7 }), [oncePerMorning], NOW)).toMatchObject({
      daysLeft: 8,
      red: false,
    });
  });
});
