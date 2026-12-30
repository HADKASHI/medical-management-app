import { QueryClient } from '@tanstack/react-query';
import { OFFLINE_ACCESS_MS, recordConnection } from './offlineAccess';
import { createQueryCachePersister } from './session';

/** The app's query client. Its cache is persisted to IndexedDB by main.tsx. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: OFFLINE_ACCESS_MS } },
});

// Every answer from the server restarts the 7 days of offline access.
queryClient.getQueryCache().subscribe((event) => {
  if (event.type === 'updated' && event.action.type === 'success' && !event.action.manual) {
    recordConnection();
  }
});

export const queryCachePersister = createQueryCachePersister();

export const PERSIST_MAX_AGE_MS = OFFLINE_ACCESS_MS;
