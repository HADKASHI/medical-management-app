import { useDoseScheduleVersions } from '@/features/doses/doseSchedules';
import { useNow } from '@/lib/useNow';
import { runOutDate, type RunOut } from './runOutDate';
import type { StockItem } from './stockItems';

export type RunOutFor = (item: StockItem) => RunOut | undefined;

/**
 * Each item's Run-Out Date, against one clock for the whole screen. `runOut`
 * gives undefined while the Dose Schedules load or if loading them failed.
 */
export function useRunOutDates(): { runOut: RunOutFor; error: Error | null } {
  const { data: schedules, error } = useDoseScheduleVersions();
  const now = useNow();
  return {
    runOut: (item) => schedules && runOutDate(item, schedules.get(item.id) ?? [], now),
    error,
  };
}
