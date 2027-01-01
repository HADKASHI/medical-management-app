// The outbox sender's core (stack.md#push, ADR 0004): claim due outbox rows,
// send each through a port, and report every result back. It holds no domain
// rules: retries, backoff and permanent failure are decided in SQL by
// record_outbox_result().
//
// Runtime-neutral TypeScript (testing.md#unit-tests-vitest): no Deno.* and no
// npm:/jsr: imports, so Vitest runs it in Node with fake ports. The real
// adapters (@negrel/webpush, Resend, supabase-js) live in ./adapters.ts.
import { inviteMessage, readInvitePayload } from './invite.ts';

/** A claimed push row's target device, as claim_outbox() returns it. */
export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  app_origin: string;
}

export type OutboxKind = 'push' | 'invite';

/** One row returned by public.claim_outbox(). */
export interface ClaimedOutboxRow {
  id: string;
  kind: OutboxKind;
  payload: unknown;
  attempts: number;
  /** The owner's subscriptions for a push row; null for other kinds. */
  subscriptions: PushSubscriptionRow[] | null;
}

/** What public.record_outbox_result() takes. error null means sent. */
export interface OutboxResult {
  outboxId: string;
  error: string | null;
  goneSubscriptionIds: string[];
  deliveredSubscriptionIds: string[];
}

export interface OutboxStore {
  claim(): Promise<ClaimedOutboxRow[]>;
  record(result: OutboxResult): Promise<void>;
}

/** A Web Push subscription in the standard PushSubscription JSON shape. */
export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushMessage {
  /** The encrypted body's plaintext: Declarative Web Push JSON. */
  payload: string;
  urgency: 'high';
  /** Seconds the push service keeps an undelivered message. */
  ttl: number;
}

/** Resolves with the push service's HTTP status; rejects on network errors. */
export interface PushPort {
  send(target: PushTarget, message: PushMessage): Promise<{ status: number }>;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  attachments?: Array<{ filename: string; content: string; contentType: string }>;
}

export interface MailPort {
  send(message: MailMessage): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** Ids, kinds and statuses only (privacy-security.md#outbox-and-logs). */
export interface LogEntry {
  outboxId: string;
  kind: OutboxKind;
  outcome: 'sent' | 'error';
  error?: string;
  statuses?: number[];
}

export interface SenderDeps {
  store: OutboxStore;
  push: PushPort;
  mail: MailPort;
  /** Per-send timeout; a send that takes longer counts as a retryable error. */
  timeoutMs?: number;
  log?: (entry: LogEntry) => void;
}

/** A push that waits longer than this is stale, unless its row says when it expires. */
export const DEFAULT_PUSH_TTL_SECONDS = 15 * 60;

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * The `push` row payload enqueued by app.enqueue_push(); claim_outbox() adds
 * the Home Screen badge count (pending Doses plus Alerts) as it is when sent.
 */
interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  badge?: number;
  /** Replaces the previous push with this tag, and alerts again. */
  tag?: string;
  /** ISO time after which it must not be sent or shown. */
  expires_at?: string;
  /** Set on a Dose Reminder, which is sent once one device accepted it. */
  dose_reminder_id?: string;
}

function readPushPayload(payload: unknown): PushPayload {
  const p = payload as Partial<Record<keyof PushPayload, unknown>> | null;
  if (!p || typeof p !== 'object' || typeof p.title !== 'string') {
    throw new InvalidPayloadError();
  }
  return {
    title: p.title,
    body: typeof p.body === 'string' ? p.body : undefined,
    url: typeof p.url === 'string' ? p.url : undefined,
    badge:
      typeof p.badge === 'number' && Number.isInteger(p.badge) && p.badge >= 0
        ? p.badge
        : undefined,
    tag: typeof p.tag === 'string' ? p.tag : undefined,
    expires_at: typeof p.expires_at === 'string' ? p.expires_at : undefined,
    dose_reminder_id: typeof p.dose_reminder_id === 'string' ? p.dose_reminder_id : undefined,
  };
}

/**
 * Declarative Web Push (WebKit, iOS 18.4+): shown without running the service
 * worker; the worker's push handler shows the same JSON on older clients.
 * `tag` is the outbox id, so a retry replaces rather than duplicates. A row
 * with its own tag (a Dose Reminder) also replaces the one before it, and
 * `renotify` makes that one alert again.
 * `app_badge` (a string in WebKit's format) sets the Home Screen badge.
 */
export function declarativePushPayload(
  outboxId: string,
  payload: PushPayload,
  appOrigin: string,
): string {
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title: payload.title,
      ...(payload.body ? { body: payload.body } : {}),
      navigate: new URL(payload.url ?? '/', appOrigin).href,
      ...(payload.tag ? { tag: payload.tag, renotify: true } : { tag: outboxId }),
      ...(payload.badge === undefined ? {} : { app_badge: String(payload.badge) }),
    },
  });
}

class InvalidPayloadError extends Error {
  constructor() {
    super('invalid payload');
  }
}

class TimeoutError extends Error {
  constructor() {
    super('timeout');
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

class ExpiredError extends Error {
  constructor() {
    super('expired');
  }
}

/** Seconds the push service may keep this push, from now. */
function ttlSeconds(payload: PushPayload): number {
  if (payload.expires_at === undefined) return DEFAULT_PUSH_TTL_SECONDS;
  const left = Math.floor((Date.parse(payload.expires_at) - Date.now()) / 1000);
  if (Number.isNaN(left)) throw new InvalidPayloadError();
  if (left <= 0) throw new ExpiredError();
  return left;
}

// Error text kept free of endpoints, keys and payload text.
function describeFailure(error: unknown): string {
  if (
    error instanceof TimeoutError ||
    error instanceof InvalidPayloadError ||
    error instanceof ExpiredError
  ) {
    return error.message;
  }
  return 'network error';
}

async function sendPush(
  row: ClaimedOutboxRow,
  deps: SenderDeps,
): Promise<OutboxResult & { statuses: number[] }> {
  const payload = readPushPayload(row.payload);
  const ttl = ttlSeconds(payload);
  const gone: string[] = [];
  const delivered: string[] = [];
  const errors: string[] = [];
  const statuses: number[] = [];

  await Promise.all(
    (row.subscriptions ?? []).map(async (sub) => {
      const message: PushMessage = {
        payload: declarativePushPayload(row.id, payload, sub.app_origin),
        urgency: 'high',
        ttl,
      };
      const target = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
      try {
        const { status } = await withTimeout(
          deps.push.send(target, message),
          deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        );
        statuses.push(status);
        if (status >= 200 && status < 300) delivered.push(sub.id);
        else if (status === 404 || status === 410) gone.push(sub.id);
        else errors.push(`push service returned ${status}`);
      } catch (error) {
        errors.push(describeFailure(error));
      }
    }),
  );

  const order = (ids: string[]) =>
    (row.subscriptions ?? []).map((s) => s.id).filter((id) => ids.includes(id));
  // A retry goes to every device again, and a Dose Reminder would alert again on
  // those that have it: one device is enough, as it repeats anyway.
  const failure = payload.dose_reminder_id && delivered.length > 0 ? undefined : errors[0];
  return {
    outboxId: row.id,
    error: failure ?? (delivered.length === 0 ? 'no push subscriptions' : null),
    goneSubscriptionIds: order(gone),
    deliveredSubscriptionIds: order(delivered),
    statuses,
  };
}

// An invite row becomes the iMIP email with its invite.ics (./invite.ts).
async function sendInvite(row: ClaimedOutboxRow, deps: SenderDeps): Promise<OutboxResult> {
  const invite = readInvitePayload(row.payload);
  if (!invite) throw new InvalidPayloadError();
  const result = await withTimeout(
    deps.mail.send(inviteMessage(invite)),
    deps.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  return {
    outboxId: row.id,
    error: result.ok ? null : result.error,
    goneSubscriptionIds: [],
    deliveredSubscriptionIds: [],
  };
}

/** Claims due rows once, sends them, and records each result. */
export async function drainOutbox(deps: SenderDeps): Promise<OutboxResult[]> {
  const rows = await deps.store.claim();
  const results: OutboxResult[] = [];
  for (const row of rows) {
    let result: OutboxResult;
    let statuses: number[] | undefined;
    try {
      if (row.kind === 'push') {
        const sent = await sendPush(row, deps);
        ({ statuses, ...result } = sent);
      } else {
        result = await sendInvite(row, deps);
      }
    } catch (error) {
      result = {
        outboxId: row.id,
        error: describeFailure(error),
        goneSubscriptionIds: [],
        deliveredSubscriptionIds: [],
      };
    }
    await deps.store.record(result);
    deps.log?.({
      outboxId: row.id,
      kind: row.kind,
      outcome: result.error === null ? 'sent' : 'error',
      ...(result.error === null ? {} : { error: result.error }),
      ...(statuses ? { statuses } : {}),
    });
    results.push(result);
  }
  return results;
}
