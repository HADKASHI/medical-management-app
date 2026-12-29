import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import type { Database } from '@/lib/database.types';
import { AS_NEEDED_WINDOW_DAYS, type AsNeededDose } from '@/features/stock/runOutDate';
import { getSupabase } from '@/lib/supabase';

export type DoseStatus = Database['public']['Enums']['dose_status'];

/** A pending Dose as Due Doses lists it. */
export type DueDose = {
  id: string;
  due_at: string | null;
  amount: number;
  stock_item: { name: string; strength: string | null; unit: string };
};

const dueDosesKey = ['due_doses'] as const;
const stockItemsKey = ['stock_items'] as const;
const badgeKey = ['badge'] as const;
const asNeededDosesKey = ['as_needed_doses'] as const;

/**
 * Every pending Dose, earliest first; with `reminderId` (a Dose Reminder push),
 * only that push's Doses that are still pending.
 */
export function useDueDoses(reminderId?: string) {
  return useQuery({
    queryKey: [...dueDosesKey, reminderId ?? 'all'],
    queryFn: async (): Promise<DueDose[]> => {
      const columns = 'id, due_at, amount, stock_item:stock_items!inner (name, strength, unit)';
      const doses = getSupabase().from('doses');
      const query = reminderId
        ? doses
            .select(`${columns}, dose_reminder_doses!inner (dose_reminder_id)`)
            .eq('dose_reminder_doses.dose_reminder_id', reminderId)
        : doses.select(columns);
      const { data, error } = await query
        .eq('status', 'pending')
        .order('due_at', { ascending: true })
        .order('id', { ascending: true });
      if (error) throw error;
      return data.map(({ id, due_at, amount, stock_item }) => ({ id, due_at, amount, stock_item }));
    },
  });
}

/**
 * Taken As Needed Doses recent enough for the Run-Out Date, grouped by Stock
 * Item. Reads a day extra: the Run-Out Date itself cuts the window by date.
 */
export function useRecentAsNeededDoses() {
  return useQuery({
    queryKey: asNeededDosesKey,
    queryFn: async (): Promise<Map<string, AsNeededDose[]>> => {
      const since = subDays(new Date(), AS_NEEDED_WINDOW_DAYS + 1).toISOString();
      const { data, error } = await getSupabase()
        .from('doses')
        .select('stock_item_id, taken_at, amount')
        .is('dose_schedule_id', null)
        .eq('status', 'taken')
        .gte('taken_at', since);
      if (error) throw error;
      const byItem = new Map<string, AsNeededDose[]>();
      for (const { stock_item_id, taken_at, amount } of data) {
        if (taken_at === null) continue;
        byItem.set(stock_item_id, [...(byItem.get(stock_item_id) ?? []), { taken_at, amount }]);
      }
      return byItem;
    },
  });
}

/** Dose status, stock and As Needed use change together, so all are refreshed. */
function useDoseMutation<TInput>(mutationFn: (input: TInput) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: dueDosesKey }),
        queryClient.invalidateQueries({ queryKey: stockItemsKey }),
        queryClient.invalidateQueries({ queryKey: badgeKey }),
        queryClient.invalidateQueries({ queryKey: asNeededDosesKey }),
      ]),
  });
}

/** Marks one Dose taken, skipped, or pending again; quantity follows in the same transaction. */
export function useSetDoseStatus() {
  return useDoseMutation(async ({ doseId, status }: { doseId: string; status: DoseStatus }) => {
    const { error } = await getSupabase().rpc('set_dose_status', { dose_id: doseId, status });
    if (error) throw error;
  });
}

/** Snooze: the Dose's next push goes 30 minutes from now, replacing a pending re-send. */
export function useSnoozeDose() {
  return useDoseMutation(async (doseId: string) => {
    const { error } = await getSupabase().rpc('snooze_dose', { dose_id: doseId });
    if (error) throw error;
  });
}

/** "All taken": takes every listed pending Dose in one transaction. */
export function useTakeDoses() {
  return useDoseMutation(async (doseIds: string[]) => {
    const { error } = await getSupabase().rpc('take_doses', { dose_ids: doseIds });
    if (error) throw error;
  });
}

/** Logs an As Needed Dose: created as taken, now, and subtracted from quantity. */
export function useLogAsNeededDose(stockItemId: string) {
  return useDoseMutation(async (amount: number) => {
    const { error } = await getSupabase().rpc('log_as_needed_dose', {
      stock_item_id: stockItemId,
      amount,
    });
    if (error) throw error;
  });
}
