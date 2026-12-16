import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Database } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase';
import { todayInApp } from '@/lib/time';
import type { ScheduleVersion } from '@/features/stock/runOutDate';

export type DoseSchedulePattern = Database['public']['Enums']['dose_schedule_pattern'];

/** One Dose Time: an Asia/Jerusalem wall-clock time ("08:00") and the Units taken then. */
export type DoseTimeInput = { time_of_day: string; amount: number };

/** What the owner enters to save a new version of a medication's Dose Schedule. */
export type DoseScheduleInput = {
  pattern: DoseSchedulePattern;
  times: DoseTimeInput[];
  /** 0 = Sunday … 6 = Saturday; only for `weekdays`. */
  weekdays: number[] | null;
  /** Only for `every_n_days`, counted from effective_from. */
  interval_days: number | null;
  /** First day of the new version; null = today. */
  effective_from: string | null;
};

const schedulesKey = ['dose_schedule'] as const;
const scheduleKey = (stockItemId: string) => [...schedulesKey, stockItemId] as const;
const scheduleVersionsKey = ['dose_schedule_versions'] as const;

/**
 * Refetch Dose Schedules after a save: one Stock Item's current version (or
 * every item's when no id is given) and the versions behind the Run-Out Date.
 */
export function invalidateDoseSchedules(queryClient: QueryClient, stockItemId?: string) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: stockItemId ? scheduleKey(stockItemId) : schedulesKey,
    }),
    queryClient.invalidateQueries({ queryKey: scheduleVersionsKey }),
  ]);
}

/**
 * Every Dose Schedule version not yet ended (the current one and any future
 * ones) with its Dose Times, grouped by Stock Item. Feeds the Run-Out Date.
 */
export function useDoseScheduleVersions() {
  return useQuery({
    queryKey: scheduleVersionsKey,
    queryFn: async (): Promise<Map<string, ScheduleVersion[]>> => {
      const { data, error } = await getSupabase()
        .from('dose_schedules')
        .select(
          'stock_item_id, pattern, weekdays, interval_days, effective_from, effective_to, created_at, dose_times (time_of_day, amount)',
        )
        .or(`effective_to.is.null,effective_to.gt.${todayInApp()}`)
        .order('effective_from');
      if (error) throw error;
      const byItem = new Map<string, ScheduleVersion[]>();
      for (const { stock_item_id, ...version } of data) {
        byItem.set(stock_item_id, [...(byItem.get(stock_item_id) ?? []), version]);
      }
      return byItem;
    },
  });
}

/** The current version of a Stock Item's Dose Schedule, or null if it has none. */
export function useCurrentDoseSchedule(stockItemId: string) {
  return useQuery({
    queryKey: scheduleKey(stockItemId),
    queryFn: async (): Promise<DoseScheduleInput | null> => {
      const { data, error } = await getSupabase()
        .from('dose_schedules')
        .select('pattern, weekdays, interval_days, dose_times (time_of_day, amount)')
        .eq('stock_item_id', stockItemId)
        .is('effective_to', null)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        pattern: data.pattern,
        weekdays: data.weekdays,
        interval_days: data.interval_days,
        effective_from: null,
        times: data.dose_times
          .map((t) => ({ time_of_day: t.time_of_day.slice(0, 5), amount: t.amount }))
          .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      };
    },
  });
}

/** Saves a new version of a Stock Item's Dose Schedule, ending the current one. */
export function useSaveDoseSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      stockItemId,
      input,
    }: {
      stockItemId: string;
      input: DoseScheduleInput;
    }) => {
      const { error } = await getSupabase().rpc('save_dose_schedule', {
        stock_item_id: stockItemId,
        pattern: input.pattern,
        times: input.times,
        weekdays: input.weekdays ?? undefined,
        interval_days: input.interval_days ?? undefined,
        effective_from: input.effective_from ?? undefined,
      });
      if (error) throw error;
    },
    onSuccess: (_data, { stockItemId }) => invalidateDoseSchedules(queryClient, stockItemId),
  });
}
