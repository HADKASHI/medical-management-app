import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PushCleanup } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';
import { enablePush, removeAllPush, removeThisDevicePush, type PushDeps } from './push';

function deviceLabel(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent)) return 'iPad';
  if (/Android/.test(userAgent)) return 'Android';
  if (/Mac OS X/.test(userAgent)) return 'Mac';
  if (/Windows/.test(userAgent)) return 'Windows';
  return 'Browser';
}

/** The real browser and Supabase behind push.ts. */
export function browserPushDeps(): PushDeps {
  return {
    vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY,
    origin: window.location.origin,
    label: deviceLabel(navigator.userAgent),
    requestPermission: () =>
      'Notification' in window ? Notification.requestPermission() : Promise.resolve('denied'),
    getPushManager: async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.pushManager ?? null;
    },
    rpc: (fn, args) => getSupabase().rpc(fn as never, args as never),
  };
}

export const browserPushCleanup: PushCleanup = {
  removeThisDevice: () => removeThisDevicePush(browserPushDeps()),
  removeAll: () => removeAllPush(browserPushDeps()),
};

export function useEnablePush() {
  return useMutation({ mutationFn: () => enablePush(browserPushDeps()) });
}

export function useSendTestNotification() {
  return useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc('send_test_notification');
      if (error) throw error;
    },
  });
}

const deliveryProblemsKey = ['delivery_problems'] as const;

/** How many pushes or invites permanently failed. */
export function useDeliveryProblems() {
  return useQuery({
    queryKey: deliveryProblemsKey,
    queryFn: async () => {
      const { count, error } = await getSupabase()
        .from('delivery_problems')
        .select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Dismissing the banner deletes the failed rows (privacy-security.md). */
export function useDismissDeliveryProblems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc('dismiss_delivery_problems');
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deliveryProblemsKey }),
  });
}
