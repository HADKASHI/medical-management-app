import {
  createClient,
  isAuthRetryableFetchError,
  type SupabaseClient,
} from '@supabase/supabase-js';
import type { Database } from './database.types';
import { rememberAccess } from './offlineAccess';

let client: SupabaseClient<Database> | undefined;

/**
 * The app's Supabase client, created on first use from the build-time env
 * (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; see `.env.example`). The
 * session (refresh token) is kept in the PWA's storage, so it stays signed in.
 */
export function getSupabase(): SupabaseClient<Database> {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set');
    }
    client = createClient<Database>(url, key);
  }
  return client;
}

/**
 * Where the signed-in user stands on the way to an aal2 session. `unreachable`:
 * there is a saved session, but it has expired and can't be renewed without a
 * connection.
 */
export type AuthStep = 'password' | 'totp' | 'enrol' | 'done' | 'unreachable';

/** Reads the step from the saved session; a done one is remembered for offline access. */
export async function currentAuthStep(): Promise<AuthStep> {
  const supabase = getSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (isAuthRetryableFetchError(sessionError)) return 'unreachable';
  if (!sessionData.session) return 'password';
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return 'password';
  if (data.currentLevel === 'aal2') {
    rememberAccess(sessionData.session.user.id);
    return 'done';
  }
  return data.nextLevel === 'aal2' ? 'totp' : 'enrol';
}
