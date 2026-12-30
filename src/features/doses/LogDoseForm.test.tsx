import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from './answerQueue';
import { LogDoseForm } from './LogDoseForm';

const logAsNeededDose = vi.fn(async () => {});
let recent: Map<string, { taken_at: string; amount: number }[]>;
let waiting: Partial<Answer>[];

vi.mock('./answers', () => ({
  logAsNeededDose: (...args: unknown[]) => logAsNeededDose(...(args as [])),
  useAnswers: () => ({ waiting }),
}));
vi.mock('./dueDoses', () => ({ useRecentAsNeededDoses: () => ({ data: recent }) }));

const item = { id: 'i1', name: 'Medication A', strength: null, unit: 'pill' };

beforeEach(() => {
  // 08:04 in Asia/Jerusalem
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-05T06:04:00Z') });
  recent = new Map();
  waiting = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const log = () => fireEvent.click(screen.getByRole('button', { name: 'Log a dose' }));

describe('logging an As Needed Dose', () => {
  it('logs the amount taken', async () => {
    render(<LogDoseForm item={item} />);
    fireEvent.change(screen.getByLabelText('Amount taken'), { target: { value: '2' } });
    log();

    expect(logAsNeededDose).toHaveBeenCalledWith(item, 2);
    expect(await screen.findByRole('status')).toHaveTextContent('Dose logged.');
  });

  it('asks first when the same medication was logged within 5 minutes', async () => {
    recent = new Map([['i1', [{ taken_at: '2026-01-05T06:02:00Z', amount: 1 }]]]);
    render(<LogDoseForm item={item} />);
    log();

    expect(screen.getByRole('alert')).toHaveTextContent('You logged 1 pill at 08:02. Log another?');
    expect(logAsNeededDose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(logAsNeededDose).not.toHaveBeenCalled();

    log();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, log another' }));
    expect(logAsNeededDose).toHaveBeenCalledWith(item, 1);
    expect(await screen.findByRole('status')).toHaveTextContent('Dose logged.');
  });

  it('also knows about a Dose still waiting to be sent', () => {
    waiting = [
      {
        stockItemId: 'i1',
        dose: null,
        status: 'taken',
        tappedAt: '2026-01-05T06:03:00Z',
        amount: 1,
      },
    ];
    render(<LogDoseForm item={item} />);
    log();

    expect(screen.getByRole('alert')).toHaveTextContent('You logged 1 pill at 08:03.');
  });

  it('does not ask after 5 minutes, or about another medication', () => {
    recent = new Map([
      ['i1', [{ taken_at: '2026-01-05T05:59:00Z', amount: 1 }]],
      ['i2', [{ taken_at: '2026-01-05T06:03:00Z', amount: 1 }]],
    ]);
    render(<LogDoseForm item={item} />);
    log();

    expect(logAsNeededDose).toHaveBeenCalledTimes(1);
  });
});
