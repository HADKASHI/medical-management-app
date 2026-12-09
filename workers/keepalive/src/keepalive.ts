// The keepalive check (ADR 0003), runtime-neutral so Vitest runs it in Node.
// It runs a real query against Supabase (the heartbeat RPC, anon key only),
// and emails the owner through Resend when the query fails or the per-minute
// job's heartbeat is stale. Logs and alerts carry no URL, key or address.

/** A heartbeat older than this means pg_cron has stopped (e.g. a paused project). */
export const MAX_HEARTBEAT_AGE_SECONDS = 10 * 60;

/** Resend's built-in test sender (ADR 0005): it only delivers to the account's own address. */
const ALERT_FROM = 'onboarding@resend.dev';

export interface KeepaliveEnv {
  /** e.g. https://<project-ref>.supabase.co, set by the deploy job in ci.yml */
  SUPABASE_URL: string;
  /** Worker secret: the anon (publishable) key; never the service key */
  SUPABASE_ANON_KEY: string;
  /** Worker secret: the keepalive Worker's own Resend key; alerts are skipped without it */
  RESEND_API_KEY?: string;
  /** Worker secret: the Resend account's own address */
  ALERT_EMAIL?: string;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type KeepaliveResult =
  | { status: 'ok'; ageSeconds: number }
  | { status: 'stale'; ageSeconds: number | null }
  | { status: 'error'; error: string };

export async function runKeepalive(env: KeepaliveEnv, fetch: Fetch): Promise<KeepaliveResult> {
  const result = await checkHeartbeat(env, fetch);
  if (result.status !== 'ok') await sendAlert(env, fetch, result);
  return result;
}

// Errors become fixed strings, like the outbox sender's describeFailure: a
// thrown error's message (or a non-JSON body) may hold the Supabase URL.
async function checkHeartbeat(env: KeepaliveEnv, fetch: Fetch): Promise<KeepaliveResult> {
  let response: Response;
  try {
    response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/heartbeat_age_seconds`, {
      method: 'POST',
      headers: {
        // Publishable key on apikey only: it isn't a JWT, so not on Authorization.
        apikey: env.SUPABASE_ANON_KEY,
        'content-type': 'application/json',
      },
      body: '{}',
    });
  } catch {
    return { status: 'error', error: 'network error' };
  }
  if (!response.ok) {
    return { status: 'error', error: `heartbeat query failed (${response.status})` };
  }

  let ageSeconds: number | null;
  try {
    ageSeconds = (await response.json()) as number | null;
  } catch {
    return { status: 'error', error: 'heartbeat response unreadable' };
  }

  if (ageSeconds === null || ageSeconds > MAX_HEARTBEAT_AGE_SECONDS) {
    return { status: 'stale', ageSeconds };
  }
  return { status: 'ok', ageSeconds };
}

async function sendAlert(env: KeepaliveEnv, fetch: Fetch, result: KeepaliveResult) {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) return;

  const { subject, text } = describe(result);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from: ALERT_FROM, to: [env.ALERT_EMAIL], subject, text }),
  });
  if (!response.ok) {
    console.error(`keepalive: alert email failed with HTTP ${response.status}`);
  }
}

function describe(result: KeepaliveResult): { subject: string; text: string } {
  const advice =
    'Reminders stop while the per-minute job is not running. ' +
    'Check the Supabase project (it may be paused) and restore it from the dashboard.';
  if (result.status === 'error') {
    return {
      subject: 'Medical app: keepalive check failed',
      text: `The hourly keepalive query failed: ${result.error}\n\n${advice}`,
    };
  }
  const age =
    result.status === 'stale' && result.ageSeconds !== null
      ? `${Math.round(result.ageSeconds / 60)} minutes old`
      : 'missing';
  return {
    subject: 'Medical app: heartbeat is stale',
    text: `The per-minute job's heartbeat is ${age}.\n\n${advice}`,
  };
}
