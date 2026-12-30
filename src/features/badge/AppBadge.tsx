import { useEffect } from 'react';
import { updateBadge } from '@/sw/handlers';
import { useAnswers } from '@/features/doses/answers';
import { isAnswerTo, useDoseList } from '@/features/doses/dueDoses';
import { useBadgeCount } from './badge';

/**
 * Keeps the Home Screen badge at pending Doses plus Alerts while the app is
 * open; each push updates it in between (alert-rules.md#cross-cutting-rules).
 * A Dose answered on this device leaves it at once, before the server knows.
 */
export function AppBadge() {
  const { data: counted } = useBadgeCount();
  const { data: list = [] } = useDoseList();
  const { waiting } = useAnswers();
  // The server's count holds the Doses that have a row and are still pending.
  const answered = list.filter(
    (dose) => dose.dose_id !== null && waiting.some((answer) => isAnswerTo(answer, dose)),
  ).length;
  const count = counted === undefined ? undefined : Math.max(0, counted - answered);

  useEffect(() => {
    if (count !== undefined) void updateBadge(navigator, count);
  }, [count]);

  return null;
}
