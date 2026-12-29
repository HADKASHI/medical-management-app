import { useDoseScheduleVersions } from '@/features/doses/doseSchedules';
import { useRecentAsNeededDoses } from '@/features/doses/dueDoses';
import { useNow } from '@/lib/useNow';
import { runOutDate, type RunOut } from './runOutDate';
import type { StockItem } from './stockItems';

export type RunOutFor = (item: StockItem) => RunOut | undefined;

/**
 * Each item's Run-Out Date, against one clock for the whole screen. `runOut`
 * gives undefined while the Dose Schedules and As Needed Doses load or if
 * loading them failed.
 */
export function useRunOutDates(): { runOut: RunOutFor; error: Error | null } {
  const { data: schedules, error: schedulesError } = useDoseScheduleVersions();
  const { data: asNeededDoses, error: dosesError } = useRecentAsNeededDoses();
  const now = useNow();
  return {
    runOut: (item) =>
      schedules &&
      asNeededDoses &&
      runOutDate(item, schedules.get(item.id) ?? [], asNeededDoses.get(item.id) ?? [], now),
    error: schedulesError ?? dosesError,
  };
}
