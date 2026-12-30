import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** Whether the device says it has a connection. It can be wrong on a weak signal. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Whether a Supabase call failed before the server answered: supabase-js then
 * reports an error with no code. Database errors always carry one.
 */
export function isConnectionError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === '';
}
