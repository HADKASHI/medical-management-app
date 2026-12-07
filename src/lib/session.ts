import type { QueryClient } from '@tanstack/react-query';
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';

const QUERY_CACHE_KEY = 'medical-management-query-cache';

/** Persists the TanStack Query cache to IndexedDB under one key. */
export function createQueryCachePersister(key: string = QUERY_CACHE_KEY): Persister {
  return {
    persistClient: (client: PersistedClient) => set(key, client),
    restoreClient: () => get<PersistedClient>(key),
    removeClient: () => del(key),
  };
}

/** The part of `supabase.auth` sign-out needs. */
export interface SignOutAuth {
  signOut(options?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error: Error | null }>;
}

/** Removes push subscriptions; needs the signed-in session (src/features/push/push.ts). */
export interface PushCleanup {
  /** This device's push_subscriptions row, and its browser subscription. */
  removeThisDevice(): Promise<void>;
  /** Every push_subscriptions row of the owner's. */
  removeAll(): Promise<void>;
}

export interface SessionDeps {
  auth: SignOutAuth;
  queryClient: QueryClient;
  persister: Persister;
  push: PushCleanup;
}

/**
 * Signs this device out and clears its cached data (privacy-security.md#sign-out).
 * First, while the session still works, it deletes this device's
 * `push_subscriptions` row; with `everywhere`, every row, and every refresh
 * token is revoked (Supabase global sign-out), so other devices must sign in
 * again. A failed push cleanup doesn't block signing out: this device's
 * browser subscription is dropped too, so its row is deleted at the next
 * send (410).
 */
export async function signOut(
  { auth, queryClient, persister, push }: SessionDeps,
  { everywhere = false }: { everywhere?: boolean } = {},
): Promise<void> {
  try {
    await (everywhere ? push.removeAll() : push.removeThisDevice());
  } catch (error) {
    console.warn('Removing push subscriptions failed', error);
  }
  queryClient.clear();
  await persister.removeClient();
  const { error } = await auth.signOut({ scope: everywhere ? 'global' : 'local' });
  if (error) throw error;
}
