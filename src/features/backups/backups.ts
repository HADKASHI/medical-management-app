import { useMutation, useQuery } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';

/**
 * When the daily backup job last succeeded (record_backup()), as an ISO
 * timestamp; null if it never has.
 */
export function useLastBackup() {
  return useQuery({
    queryKey: ['last-backup'],
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await getSupabase().rpc('last_backup_at');
      if (error) throw error;
      return data ?? null;
    },
  });
}

/** Fetches the Data Export: one JSON document with every domain table. */
export function useExportAllData() {
  return useMutation({
    mutationFn: async (): Promise<unknown> => {
      const { data, error } = await getSupabase().rpc('export_all_data');
      if (error) throw error;
      return data;
    },
  });
}
