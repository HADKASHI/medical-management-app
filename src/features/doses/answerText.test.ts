import { describe, expect, it } from 'vitest';
import type { Answer, AnswerResult } from './answerQueue';
import { answerLabel, messageText } from './answerText';

// 08:02 in Asia/Jerusalem
const taken: Answer = {
  id: 'a',
  ownerId: 'owner',
  status: 'taken',
  tappedAt: '2026-01-05T06:02:00Z',
  dose: { doseScheduleId: 's', dueAt: '2026-01-05T06:00:00Z' },
  stockItemId: 'i',
  title: 'Medication A',
  unit: 'pill',
  amount: 1,
};
const sameDay = new Date('2026-01-05T10:00:00Z');
const text = (result: AnswerResult, answer = taken) => messageText({ answer, result }, sameDay);

describe('Answer wording', () => {
  it('labels an Answer with its due and tap times, and the day once it is not today', () => {
    expect(answerLabel(taken, sameDay)).toBe('Medication A due 08:00, taken 08:02');
    expect(answerLabel(taken, new Date('2026-01-06T10:00:00Z'))).toBe(
      'Medication A due Mon 5 Jan, 08:00, taken Mon 5 Jan, 08:02',
    );
  });

  it('labels an As Needed log with its tap time only', () => {
    expect(answerLabel({ ...taken, dose: null }, sameDay)).toBe('Medication A, taken 08:02');
  });

  it('says a later Stock Count kept stock unchanged', () => {
    expect(text({ outcome: 'saved', stock_counted_at: '2026-01-05T07:00:00Z' })).toBe(
      'Medication A was counted at 09:00, after the Dose due 08:00, taken 08:02, so stock was not reduced. Count again if that’s wrong.',
    );
    expect(
      text(
        { outcome: 'saved', stock_counted_at: '2026-01-05T07:00:00Z' },
        { ...taken, dose: null },
      ),
    ).toBe(
      'Medication A was counted at 09:00, after the Dose taken 08:02, so stock was not reduced. Count again if that’s wrong.',
    );
  });

  it('says which of two different Answers was kept', () => {
    const other = { other_status: 'skipped', other_answered_at: '2026-01-05T06:00:00Z' } as const;
    expect(text({ outcome: 'kept_other', ...other })).toBe(
      'Medication A due 08:00, taken 08:02, was not saved: this Dose was already skipped at 08:00, and the first answer counts.',
    );
    expect(
      text({ outcome: 'replaced_other', ...other, other_answered_at: '2026-01-05T06:10:00Z' }),
    ).toBe(
      'Medication A due 08:00, taken 08:02, was saved. It replaced skipped at 08:10, because the first answer counts.',
    );
  });

  it('says why an Answer was refused', () => {
    expect(text({ outcome: 'refused', reason: 'no_dose' })).toBe(
      'Medication A due 08:00, taken 08:02, was not saved: this Dose is no longer in the schedule.',
    );
    expect(
      text({ outcome: 'refused', reason: 'window_ended' }, { ...taken, status: 'skipped' }),
    ).toBe('Medication A due 08:00, skipped 08:02, was not saved: the Dose was already missed.');
    expect(
      text(
        { outcome: 'refused', reason: 'already_taken' },
        { ...taken, status: 'skipped', title: 'Supply A' },
      ),
    ).toBe('Supply A due 08:00, skipped 08:02, was not saved: the Dose was already marked taken.');
    expect(text({ outcome: 'refused', reason: 'not_as_needed' }, { ...taken, dose: null })).toBe(
      'Medication A, taken 08:02, was not saved: the Stock Item was not As Needed then.',
    );
    expect(text({ outcome: 'refused', reason: 'something new' })).toBe(
      'Medication A due 08:00, taken 08:02, was not saved: the server refused it.',
    );
  });
});
