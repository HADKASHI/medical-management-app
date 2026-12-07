import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { DueDose } from '@/features/doses/dueDoses';
import { DueDosesPage } from './DueDosesPage';

const doses: DueDose[] = [
  dueDose({ id: 'd1', due_at: '2026-01-05T06:00:00Z', name: 'Medication A', amount: 1 }),
  dueDose({ id: 'd2', due_at: '2026-01-05T06:00:00Z', name: 'Medication B', amount: 2 }),
];

// The push "r1" was about Medication B only.
const pushDoses: Record<string, DueDose[]> = { r1: [doses[1]!] };

const takeDoses = vi.fn();
const setDoseStatus = vi.fn();
const snoozeDose = vi.fn();

vi.mock('@/features/doses/dueDoses', () => ({
  useDueDoses: (reminderId?: string) => ({
    data: reminderId ? (pushDoses[reminderId] ?? []) : doses,
    isPending: false,
    error: null,
  }),
  useTakeDoses: () => ({ mutate: takeDoses, isPending: false, error: null }),
  useSetDoseStatus: () => ({ mutate: setDoseStatus, isPending: false, error: null }),
  useSnoozeDose: () => ({ mutate: snoozeDose, isPending: false, error: null }),
}));

function dueDose({
  id,
  due_at,
  name,
  amount,
}: {
  id: string;
  due_at: string;
  name: string;
  amount: number;
}): DueDose {
  return { id, due_at, amount, stock_item: { name, strength: null, unit: 'pill' } };
}

function renderPage(path = '/due-doses') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <DueDosesPage />
    </MemoryRouter>,
  );
}

describe('Due Doses', () => {
  it('All taken calls the RPC with every pending Dose', () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));

    expect(takeDoses).toHaveBeenCalledWith(['d1', 'd2'], expect.anything());
  });

  it('takes or skips one Dose', () => {
    renderPage();

    const second = screen.getByRole('listitem', { name: /Medication B/ });
    expect(within(second).getByText('2 pill')).toBeInTheDocument();
    fireEvent.click(within(second).getByRole('button', { name: 'Taken' }));
    expect(setDoseStatus).toHaveBeenLastCalledWith(
      { doseId: 'd2', status: 'taken' },
      expect.anything(),
    );

    fireEvent.click(within(second).getByRole('button', { name: 'Skip' }));
    expect(setDoseStatus).toHaveBeenLastCalledWith(
      { doseId: 'd2', status: 'skipped' },
      expect.anything(),
    );
  });

  it("lists only that push's still-pending Doses when opened from a Reminder", () => {
    renderPage('/due-doses?reminder=r1');

    const list = screen.getByRole('list', { name: 'Pending Doses' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('aria-label')),
    ).toEqual(['Medication B']);

    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));
    expect(takeDoses).toHaveBeenLastCalledWith(['d2'], expect.anything());
    expect(screen.getByRole('link', { name: 'All due Doses' })).toHaveAttribute(
      'href',
      '/due-doses',
    );
  });

  it('snoozes one Dose', () => {
    renderPage();

    const first = screen.getByRole('listitem', { name: /Medication A/ });
    fireEvent.click(within(first).getByRole('button', { name: 'Snooze' }));

    expect(snoozeDose).toHaveBeenCalledWith('d1', expect.anything());
  });
});
