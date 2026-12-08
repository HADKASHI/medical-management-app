import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DueDosesPage } from '@/pages/DueDosesPage';
import { OfflineGuard } from './OfflineGuard';

const takeDoses = vi.fn();

vi.mock('@/features/doses/dueDoses', () => ({
  useDueDoses: () => ({
    data: [
      {
        id: 'd1',
        due_at: '2026-01-05T06:00:00Z',
        amount: 1,
        stock_item: { name: 'Medication A', strength: null, unit: 'pill' },
      },
    ],
    isPending: false,
    error: null,
  }),
  useTakeDoses: () => ({ mutate: takeDoses, isPending: false, error: null }),
  useSetDoseStatus: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useSnoozeDose: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}));

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
}

function renderPage() {
  render(
    <MemoryRouter>
      <OfflineGuard>
        <DueDosesPage />
      </OfflineGuard>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OfflineGuard', () => {
  it('shows no banner and leaves write actions enabled while online', () => {
    setOnline(true);
    renderPage();

    expect(screen.queryByText(/offline/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All taken' })).toBeEnabled();
  });

  it('shows the Offline banner and disables write actions while offline', () => {
    setOnline(false);
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Offline');
    expect(screen.getByRole('button', { name: 'All taken' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Taken' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Snooze' })).toBeDisabled();
    expect(screen.getByText('Medication A')).toBeInTheDocument();
  });

  it('follows the connection as it drops and comes back', () => {
    setOnline(true);
    renderPage();

    setOnline(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('Offline');
    expect(screen.getByRole('button', { name: 'All taken' })).toBeDisabled();

    setOnline(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));
    expect(takeDoses).toHaveBeenCalledWith(['d1'], expect.anything());
  });
});
