import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase';
import { invalidateDoseSchedules, type DoseScheduleInput } from '@/features/doses/doseSchedules';

export type StockItem = Database['public']['Tables']['stock_items']['Row'];
export type StockItemKind = Database['public']['Enums']['stock_item_kind'];

type StockItemFields = Pick<
  StockItem,
  'name' | 'strength' | 'unit' | 'low_stock_threshold' | 'pack_size'
>;

/** A Stock Item's own values, as the edit form starts from them. */
export type StockItemValues = StockItemFields & Pick<StockItem, 'kind' | 'quantity'>;

/**
 * The fields the owner enters when creating a Stock Item. A medication comes
 * with its first Dose Schedule; a supply has none.
 */
export type StockItemInput = StockItemFields &
  Pick<StockItem, 'quantity'> &
  ({ kind: 'medication'; schedule: DoseScheduleInput } | { kind: 'supply'; schedule?: never });

/**
 * The fields the owner edits later. Quantity is not among them: it changes
 * only through a taken Dose, a Restock or a Stock Count. Nor is Kind, which is
 * chosen once, at creation.
 */
export type StockItemEdit = StockItemFields;

const stockItemsKey = ['stock_items'] as const;

/** Every Stock Item, active and Archived, by name. */
export function useStockItems() {
  return useQuery({
    queryKey: stockItemsKey,
    queryFn: async () => {
      const { data, error } = await getSupabase().from('stock_items').select('*').order('name');
      if (error) throw error;
      return data;
    },
  });
}

/** The RPC arguments for the fields that creating and editing share. */
function fieldArgs(fields: StockItemFields) {
  return {
    name: fields.name,
    unit: fields.unit,
    strength: fields.strength ?? undefined,
    low_stock_threshold: fields.low_stock_threshold,
    pack_size: fields.pack_size ?? undefined,
  };
}

/** The RPC arguments for a new medication's first Dose Schedule. */
function scheduleArgs(schedule: DoseScheduleInput) {
  return {
    pattern: schedule.pattern,
    times: schedule.times,
    weekdays: schedule.weekdays ?? undefined,
    interval_days: schedule.interval_days ?? undefined,
    effective_from: schedule.effective_from ?? undefined,
  };
}

/**
 * Creates a Stock Item, or edits the one with `id`. A medication's first Dose
 * Schedule is saved in the same call, so neither is saved without the other.
 */
export function useSaveStockItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      save: { id: string; input: StockItemEdit } | { id?: undefined; input: StockItemInput },
    ) => {
      const supabase = getSupabase();
      const { error } =
        save.id === undefined
          ? await supabase.rpc('create_stock_item', {
              ...fieldArgs(save.input),
              kind: save.input.kind,
              quantity: save.input.quantity,
              ...(save.input.schedule && scheduleArgs(save.input.schedule)),
            })
          : await supabase.rpc('update_stock_item', {
              stock_item_id: save.id,
              ...fieldArgs(save.input),
            });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: stockItemsKey }),
        invalidateDoseSchedules(queryClient),
      ]),
  });
}

/** Archives a Stock Item: it keeps its row and history and leaves daily views. */
export function useArchiveStockItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().rpc('archive_stock_item', { stock_item_id: id });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockItemsKey }),
  });
}
