// The sender Edge Function (stack.md#push): called by the per-minute job over
// pg_net when the outbox has due rows, and by "Send test notification". It
// drains the outbox once and returns counts. Logs carry ids, kinds and status
// codes only (privacy-security.md#outbox-and-logs).
//
// Secrets: SEND_OUTBOX_TOKEN (the caller must send `Authorization: Bearer
// <token>`; verify_jwt is off), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT, RESEND_API_KEY. SUPABASE_URL and SUPABASE_SECRET_KEYS (or,
// until it is retired, SUPABASE_SERVICE_ROLE_KEY) are injected by Supabase.
// RESEND_BASE_URL is optional (default https://api.resend.com): set it only
// to point a local run at a mock mail server.
import { resendMailPort, supabaseOutboxStore, webPushPort } from '../_shared/adapters.ts';
import { isAuthorizedCaller, serviceKey } from '../_shared/auth.ts';
import { drainOutbox } from '../_shared/sender.ts';

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (
    !isAuthorizedCaller(request.headers.get('authorization'), Deno.env.get('SEND_OUTBOX_TOKEN'))
  ) {
    return new Response(null, { status: 401 });
  }
  try {
    const results = await drainOutbox({
      store: supabaseOutboxStore(
        env('SUPABASE_URL'),
        serviceKey((name) => Deno.env.get(name)),
      ),
      push: await webPushPort({
        publicKey: env('VAPID_PUBLIC_KEY'),
        privateKey: env('VAPID_PRIVATE_KEY'),
        subject: env('VAPID_SUBJECT'),
      }),
      mail: resendMailPort(env('RESEND_API_KEY'), Deno.env.get('RESEND_BASE_URL') || undefined),
      log: (entry) => console.log(JSON.stringify(entry)),
    });
    const sent = results.filter((r) => r.error === null).length;
    return Response.json({ sent, failed: results.length - sent });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'send-outbox failed');
    return Response.json({ error: 'send-outbox failed' }, { status: 500 });
  }
});
