import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { Answer } from './answerQueue';
import { applyAnswer, dueNow, type ListedDose } from './dueDoses';

const dose = (fields: Partial<ListedDose>): ListedDose => ({
  dose_id: null,
  dose_schedule_id: 's1',
  due_at: '2026-01-05T06:00:00+00:00',
  window_ends_at: '2026-01-05T18:00:00+00:00',
  amount: 1,
  stock_item_id: 'i1',
  name: 'Medication A',
  strength: null,
  unit: 'pill',
  ...fields,
});
const answer = (fields: Partial<Answer>): Answer => ({
  id: 'a',
  ownerId: 'owner',
  status: 'taken',
  tappedAt: '2026-01-05T06:02:00.000Z',
  dose: { doseScheduleId: 's1', dueAt: '2026-01-05T06:00:00+00:00' },
  stockItemId: 'i1',
  title: 'Medication A',
  unit: 'pill',
  amount: 1,
  ...fields,
});
const at = (time: string) => new Date(`2026-01-05T${time}:00Z`);

describe('Doses due now', () => {
  it('lists an upcoming Dose from its due time until its Confirmation Window ends', () => {
    const list = [dose({})];

    expect(dueNow(list, [], at('05:59'))).toEqual([]);
    expect(dueNow(list, [], at('06:00'))).toEqual(list);
    expect(dueNow(list, [], at('17:59'))).toEqual(list);
    expect(dueNow(list, [], at('18:00'))).toEqual([]);
  });

  it('lists a Dose the server made even if this device’s clock is behind', () => {
    const list = [dose({ dose_id: 'd1' })];

    expect(dueNow(list, [], at('05:58'))).toEqual(list);
  });

  it('leaves out only the Dose that was answered', () => {
    const evening = dose({
      due_at: '2026-01-05T18:00:00+00:00',
      window_ends_at: '2026-01-06T06:00:00+00:00',
    });
    const other = dose({ dose_schedule_id: 's2', name: 'Medication B' });

    expect(dueNow([dose({}), other, evening], [answer({})], at('06:05'))).toEqual([other]);
    expect(dueNow([evening], [answer({})], at('18:05'))).toEqual([evening]);
  });
});

describe('a handled Answer', () => {
  it('takes its Dose off the saved list, so it can’t come back before the refetch', async () => {
    const client = new QueryClient();
    const other = dose({ dose_schedule_id: 's2' });
    client.setQueryData(['due_doses', 'list'], [dose({}), other]);

    await applyAnswer(client, answer({}));

    expect(client.getQueryData(['due_doses', 'list'])).toEqual([other]);
  });

  it('adds an As Needed Dose to the recent ones', async () => {
    const client = new QueryClient();
    client.setQueryData(['as_needed_doses'], new Map());

    await applyAnswer(client, answer({ dose: null, amount: 2 }));

    expect(client.getQueryData(['as_needed_doses'])).toEqual(
      new Map([['i1', [{ taken_at: '2026-01-05T06:02:00.000Z', amount: 2 }]]]),
    );
  });
});
