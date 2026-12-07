import { useEffect } from 'react';
import { updateBadge } from '@/sw/handlers';
import { useBadgeCount } from './badge';

/**
 * Keeps the Home Screen badge at pending Doses plus Alerts while the app is
 * open; each push updates it in between (alert-rules.md#cross-cutting-rules).
 */
export function AppBadge() {
  const { data: count } = useBadgeCount();

  useEffect(() => {
    if (count !== undefined) void updateBadge(navigator, count);
  }, [count]);

  return null;
}
