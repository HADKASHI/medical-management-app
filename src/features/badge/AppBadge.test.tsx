import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppBadge } from './AppBadge';

// The count (pending Doses plus Alerts) is computed by the database's
// badge_count(), tested in supabase/tests/push/badge.test.sql.
let count: number | undefined;

vi.mock('./badge', () => ({
  useBadgeCount: () => ({ data: count }),
}));

const dose = {
  dose_id: 'd1' as string | null,
  dose_schedule_id: 's1',
  due_at: '2026-01-05T06:00:00Z',
};
let list = [dose];
let waiting: { dose: { doseScheduleId: string; dueAt: string } }[] = [];

vi.mock('@/features/doses/dueDoses', async (original) => ({
  ...(await original<object>()),
  useDoseList: () => ({ data: list }),
}));
vi.mock('@/features/doses/answers', () => ({ useAnswers: () => ({ waiting }) }));

const setAppBadge = vi.fn(async () => {});
const clearAppBadge = vi.fn(async () => {});

Object.assign(navigator, { setAppBadge, clearAppBadge });

afterEach(() => {
  vi.clearAllMocks();
  list = [dose];
  waiting = [];
});

describe('AppBadge', () => {
  it('sets the Home Screen badge to pending Doses plus Alerts when the app opens', async () => {
    count = 3;
    render(<AppBadge />);

    await waitFor(() => expect(setAppBadge).toHaveBeenCalledWith(3));
  });

  it('drops at once for a Dose answered on this device', async () => {
    count = 3;
    waiting = [{ dose: { doseScheduleId: 's1', dueAt: dose.due_at } }];
    render(<AppBadge />);

    await waitFor(() => expect(setAppBadge).toHaveBeenCalledWith(2));
  });

  it('does not drop for a Dose the server had not counted yet', async () => {
    count = 3;
    list = [{ ...dose, dose_id: null }];
    waiting = [{ dose: { doseScheduleId: 's1', dueAt: dose.due_at } }];
    render(<AppBadge />);

    await waitFor(() => expect(setAppBadge).toHaveBeenCalledWith(3));
  });

  it('clears the badge when nothing is pending', async () => {
    count = 0;
    render(<AppBadge />);

    await waitFor(() => expect(clearAppBadge).toHaveBeenCalled());
    expect(setAppBadge).not.toHaveBeenCalled();
  });

  it('leaves the badge alone until the count has loaded', () => {
    count = undefined;
    render(<AppBadge />);

    expect(setAppBadge).not.toHaveBeenCalled();
    expect(clearAppBadge).not.toHaveBeenCalled();
  });
});
