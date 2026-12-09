// Who may call send-outbox, and which key it uses for the database.
//
// The function is deployed with verify_jwt = false (supabase/config.toml):
// Supabase is retiring the legacy anon JWT that the gateway check needs. The
// per-minute job sends `Authorization: Bearer <SEND_OUTBOX_TOKEN>` from
// app.sender_config instead, and the function checks it here.

/** True when the header is exactly `Bearer <token>` and a token is configured. */
export function isAuthorizedCaller(header: string | null, token: string | undefined): boolean {
  if (!token || header === null) return false;
  return constantTimeEqual(header, `Bearer ${token}`);
}

function constantTimeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * The key send-outbox uses to reach the database: the project's default
 * secret key (`SUPABASE_SECRET_KEYS`, injected by Supabase), else the legacy
 * service role key until Supabase retires it.
 */
export function serviceKey(get: (name: string) => string | undefined): string {
  const secretKeys = get('SUPABASE_SECRET_KEYS');
  if (secretKeys) {
    try {
      const key = (JSON.parse(secretKeys) as Record<string, unknown>)['default'];
      if (typeof key === 'string' && key) return key;
    } catch {
      // Malformed: fall through to the legacy key.
    }
  }
  const legacy = get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error('no Supabase secret key is set');
}
