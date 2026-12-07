import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppBadge } from './AppBadge';

// The count (pending Doses plus Alerts) is computed by the database's
// badge_count(), tested in supabase/tests/push/badge.test.sql.
let count: number | undefined;

vi.mock('./badge', () => ({
  useBadgeCount: () => ({ data: count }),
}));

const setAppBadge = vi.fn(async () => {});
const clearAppBadge = vi.fn(async () => {});

Object.assign(navigator, { setAppBadge, clearAppBadge });

afterEach(() => {
  vi.clearAllMocks();
});

describe('AppBadge', () => {
  it('sets the Home Screen badge to pending Doses plus Alerts when the app opens', async () => {
    count = 3;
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
