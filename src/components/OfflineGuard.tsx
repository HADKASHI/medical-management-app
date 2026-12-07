import { useSyncExternalStore, type ReactNode } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * The app is read-only offline (stack.md#frontend): the last-fetched data
 * stays visible under an "Offline" banner, and every form control is disabled
 * because every change needs the network. There is no offline write queue.
 * Links keep working, so cached screens can still be browsed.
 */
export function OfflineGuard({ children }: { children: ReactNode }) {
  const online = useOnline();
  return (
    <>
      {!online && (
        <div role="status" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          Offline: showing saved data. Changes need a connection.
        </div>
      )}
      <fieldset disabled={!online} className="contents">
        {children}
      </fieldset>
    </>
  );
}
