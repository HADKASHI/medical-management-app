import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';
import { DEFAULT_LEAD_DAYS, type LeadDays } from './leadDays';

export interface Settings {
  authorization_lead_days: LeadDays;
  /** "HH:MM:SS", Asia/Jerusalem wall clock */
  daily_alert_time: string;
  /** Where Work Calendar Invites go; null sends none. */
  work_calendar_email: string | null;
}

export const DEFAULT_DAILY_ALERT_TIME = '09:00:00';

const settingsKey = ['settings'] as const;

/** The app-wide settings; the defaults while no row is saved yet. */
export function useSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: async (): Promise<Settings> => {
      const { data, error } = await getSupabase()
        .from('settings')
        .select('authorization_lead_days, daily_alert_time, work_calendar_email')
        .maybeSingle();
      if (error) throw error;
      return {
        authorization_lead_days:
          (data?.authorization_lead_days as LeadDays | undefined) ?? DEFAULT_LEAD_DAYS,
        daily_alert_time: data?.daily_alert_time ?? DEFAULT_DAILY_ALERT_TIME,
        work_calendar_email: data?.work_calendar_email ?? null,
      };
    },
  });
}

/** Saves the Authorization lead times, creating the settings row on first save. */
export function useSaveLeadDays() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (days: LeadDays) => {
      const { error } = await getSupabase()
        .from('settings')
        .upsert({ authorization_lead_days: days }, { onConflict: 'owner_id' });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsKey });
      // The Alerts list reads the lead times.
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });
}

/** Saves the Daily Alert Time ("HH:MM"), creating the settings row on first save. */
export function useSaveDailyAlertTime() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (time: string) => {
      const { error } = await getSupabase()
        .from('settings')
        .upsert({ daily_alert_time: time }, { onConflict: 'owner_id' });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsKey });
    },
  });
}

/** Saves the work address for Work Calendar Invites; null turns invites off. */
export function useSaveWorkCalendarEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (address: string | null) => {
      const { error } = await getSupabase()
        .from('settings')
        .upsert({ work_calendar_email: address }, { onConflict: 'owner_id' });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: settingsKey }),
  });
}
