import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import type { Database } from '@/lib/database.types';
import { AS_NEEDED_WINDOW_DAYS, type AsNeededDose } from '@/features/stock/runOutDate';
import { getSupabase } from '@/lib/supabase';
import type { Answer } from './answerQueue';

export type DoseStatus = Database['public']['Enums']['dose_status'];

/**
 * A Dose as due_doses() lists it: pending, or due in the next 7 days, in which
 * case it has no row yet and `dose_id` is null.
 */
export type ListedDose = Omit<
  Database['public']['Functions']['due_doses']['Returns'][number],
  'dose_id' | 'strength'
> & { dose_id: string | null; strength: string | null };

const dueDosesKey = ['due_doses'] as const;
const doseListKey = [...dueDosesKey, 'list'] as const;
const stockItemsKey = ['stock_items'] as const;
const badgeKey = ['badge'] as const;
const asNeededDosesKey = ['as_needed_doses'] as const;

/**
 * Pending Doses and those due in the next 7 days, earliest first. Kept on the
 * device, so Due Doses can list what comes due while it is offline.
 */
export function useDoseList() {
  return useQuery({
    queryKey: doseListKey,
    queryFn: async (): Promise<ListedDose[]> => {
      const { data, error } = await getSupabase().rpc('due_doses');
      if (error) throw error;
      return data;
    },
  });
}

/** The Doses a Dose Reminder push was about, by id. */
export function useReminderDoseIds(reminderId: string | undefined) {
  return useQuery({
    queryKey: [...dueDosesKey, 'reminder', reminderId],
    enabled: reminderId !== undefined,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await getSupabase()
        .from('dose_reminder_doses')
        .select('dose_id')
        .eq('dose_reminder_id', reminderId!);
      if (error) throw error;
      return data.map((row) => row.dose_id);
    },
  });
}

/** Whether an Answer is about this Dose. */
export function isAnswerTo(answer: Answer, dose: ListedDose): boolean {
  return (
    answer.dose?.doseScheduleId === dose.dose_schedule_id &&
    Date.parse(answer.dose.dueAt) === Date.parse(dose.due_at)
  );
}

/**
 * The listed Doses that wait for an Answer now: due (a Dose with a row always
 * is), still within the Confirmation Window, and not answered on this device.
 */
export function dueNow(list: ListedDose[], waiting: Answer[], now: Date): ListedDose[] {
  return list.filter(
    (dose) =>
      (dose.dose_id !== null || Date.parse(dose.due_at) <= +now) &&
      +now < Date.parse(dose.window_ends_at) &&
      !waiting.some((answer) => isAnswerTo(answer, dose)),
  );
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

/**
 * Shows a handled Answer at once: its Dose leaves the saved list, or its As
 * Needed Dose joins the recent ones. Then everything it changes is refetched.
 */
export async function applyAnswer(queryClient: QueryClient, answer: Answer): Promise<void> {
  if (answer.dose) {
    await queryClient.cancelQueries({ queryKey: doseListKey });
    queryClient.setQueryData<ListedDose[]>(doseListKey, (list) =>
      list?.filter((dose) => !isAnswerTo(answer, dose)),
    );
  } else {
    await queryClient.cancelQueries({ queryKey: asNeededDosesKey });
    queryClient.setQueryData<Map<string, AsNeededDose[]>>(asNeededDosesKey, (byItem) => {
      if (!byItem) return byItem;
      const taken = { taken_at: answer.tappedAt, amount: answer.amount };
      return new Map(byItem).set(answer.stockItemId, [
        ...(byItem.get(answer.stockItemId) ?? []),
        taken,
      ]);
    });
  }
  void invalidateDoses(queryClient);
}

/** Dose status, stock and As Needed use change together, so all are refetched. */
function invalidateDoses(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: dueDosesKey }),
    queryClient.invalidateQueries({ queryKey: stockItemsKey }),
    queryClient.invalidateQueries({ queryKey: badgeKey }),
    queryClient.invalidateQueries({ queryKey: asNeededDosesKey }),
  ]);
}

/** Snooze: the Dose's next push goes 30 minutes from now, replacing a pending re-send. */
export function useSnoozeDose() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (doseId: string) => {
      const { error } = await getSupabase().rpc('snooze_dose', { dose_id: doseId });
      if (error) throw error;
    },
    onSuccess: () => invalidateDoses(queryClient),
  });
}
