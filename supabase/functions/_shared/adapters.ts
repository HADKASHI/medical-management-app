// Thin Deno adapters behind the sender core's ports (./sender.ts): Web Push
// through @negrel/webpush, email through the Resend HTTP API, and the outbox
// RPCs through supabase-js with the service-role key. Not unit-tested
// (testing.md#unit-tests-vitest); the logic they serve is in ./sender.ts.
import * as webpush from 'jsr:@negrel/webpush@0.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import type {
  ClaimedOutboxRow,
  MailPort,
  OutboxResult,
  OutboxStore,
  PushPort,
} from './sender.ts';
import { vapidJwks } from './vapid.ts';

/** Resend's built-in sender (ADR 0005). */
const RESEND_FROM = 'onboarding@resend.dev';

export async function webPushPort(env: {
  publicKey: string;
  privateKey: string;
  subject: string;
}): Promise<PushPort> {
  const vapidKeys = await webpush.importVapidKeys(vapidJwks(env.publicKey, env.privateKey));
  const server = await webpush.ApplicationServer.new({
    contactInformation: env.subject,
    vapidKeys,
  });
  return {
    async send(target, message) {
      try {
        await server.subscribe(target).pushTextMessage(message.payload, {
          urgency: webpush.Urgency.High,
          ttl: message.ttl,
        });
        return { status: 201 };
      } catch (error) {
        if (error instanceof webpush.PushMessageError) return { status: error.response.status };
        throw error;
      }
    },
  };
}

function toBase64(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function resendMailPort(apiKey: string): MailPort {
  return {
    async send(message) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          attachments: message.attachments?.map((a) => ({
            filename: a.filename,
            content: toBase64(a.content),
            content_type: a.contentType,
          })),
        }),
      });
      await response.body?.cancel();
      return response.ok
        ? { ok: true }
        : { ok: false, error: `mail service returned ${response.status}` };
    },
  };
}

export function supabaseOutboxStore(url: string, serviceRoleKey: string): OutboxStore {
  const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  return {
    async claim() {
      const { data, error } = await supabase.rpc('claim_outbox');
      if (error) throw new Error(`claim_outbox failed: ${error.code}`);
      return (data ?? []) as ClaimedOutboxRow[];
    },
    async record(result: OutboxResult) {
      const { error } = await supabase.rpc('record_outbox_result', {
        outbox_id: result.outboxId,
        error: result.error,
        gone_subscription_ids: result.goneSubscriptionIds,
        delivered_subscription_ids: result.deliveredSubscriptionIds,
      });
      if (error) throw new Error(`record_outbox_result failed: ${error.code}`);
    },
  };
}
