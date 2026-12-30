import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from '@/features/doses/answerQueue';
import { StockCountForm } from './StockCountForm';

const record = vi.fn();
const flush = vi.fn(async () => {});
let left: Partial<Answer>[];

vi.mock('./stockChanges', () => ({
  useRecordStockCount: () => ({ mutate: record, isPending: false, error: null }),
}));
vi.mock('@/features/doses/answers', () => ({
  answerQueue: { flush: () => flush(), getSnapshot: () => ({ waiting: left }) },
}));

const item = { id: 'i1', name: 'Medication A', strength: null, unit: 'pill' };
const taken = (stockItemId: string): Partial<Answer> => ({ stockItemId, status: 'taken' });

function count(value: string) {
  render(<StockCountForm item={item} onSaved={() => {}} />);
  fireEvent.change(screen.getByLabelText('Counted (pill)'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Stock Count' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  left = [];
});

describe('Stock Count', () => {
  it('sends waiting Doses first, then saves', async () => {
    count('20');

    await waitFor(() => expect(record).toHaveBeenCalledWith(20, expect.anything()));
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(record.mock.invocationCallOrder[0]!);
  });

  it('warns before replacing a stock number that unsent Doses would still change', async () => {
    left = [taken('i1'), taken('i1'), taken('i2'), { stockItemId: 'i1', status: 'skipped' }];
    count('20');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '2 Doses of Medication A haven’t been sent. This count will replace the stock number, and they won’t be subtracted from it.',
    );
    expect(record).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(record).not.toHaveBeenCalled();
  });

  it('saves after the warning if the owner says so', async () => {
    left = [taken('i1')];
    count('20');
    fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }));

    expect(record).toHaveBeenCalledWith(20, expect.anything());
  });
});
