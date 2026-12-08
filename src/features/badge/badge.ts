import { useQuery } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';

/**
 * The Home Screen badge count: pending Doses plus Alerts in the list, counted
 * by the database's badge_count(). Dose changes invalidate ['badge'].
 */
export function useBadgeCount() {
  return useQuery({
    queryKey: ['badge'],
    queryFn: async (): Promise<number> => {
      const { data, error } = await getSupabase().rpc('badge_count');
      if (error) throw error;
      return data;
    },
  });
}
