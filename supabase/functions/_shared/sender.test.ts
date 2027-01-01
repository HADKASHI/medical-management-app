import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  drainOutbox,
  DEFAULT_PUSH_TTL_SECONDS,
  type ClaimedOutboxRow,
  type MailMessage,
  type MailPort,
  type OutboxResult,
  type OutboxStore,
  type PushMessage,
  type PushPort,
  type PushTarget,
} from './sender';

const deviceA = {
  id: 'sub-a',
  endpoint: 'https://push.example.com/device-a',
  p256dh: 'p256dh-a',
  auth: 'auth-a',
  app_origin: 'https://app.example.com',
};
const deviceB = { ...deviceA, id: 'sub-b', endpoint: 'https://push.example.com/device-b' };

function pushRow(overrides: Partial<ClaimedOutboxRow> = {}): ClaimedOutboxRow {
  return {
    id: 'outbox-1',
    kind: 'push',
    payload: { title: 'Medication A due', url: '/due-doses' },
    attempts: 1,
    subscriptions: [deviceA, deviceB],
    ...overrides,
  };
}

function fakeStore(rows: ClaimedOutboxRow[]) {
  const recorded: OutboxResult[] = [];
  const store: OutboxStore = {
    claim: async () => rows,
    record: async (result) => void recorded.push(result),
  };
  return { store, recorded };
}

type PushScript = number | 'timeout' | 'network';

/** Answers each endpoint with its scripted status, a hang, or a network error. */
function fakePush(script: Record<string, PushScript> = {}) {
  const sent: Array<{ target: PushTarget; message: PushMessage }> = [];
  const port: PushPort = {
    send: (target, message) => {
      sent.push({ target, message });
      const answer = script[target.endpoint] ?? 201;
      if (answer === 'timeout') return new Promise(() => {});
      if (answer === 'network') return Promise.reject(new Error('connection reset'));
      return Promise.resolve({ status: answer });
    },
  };
  return { port, sent };
}

function fakeMail(result: Awaited<ReturnType<MailPort['send']>> = { ok: true }) {
  const sent: MailMessage[] = [];
  const port: MailPort = {
    send: async (message) => {
      sent.push(message);
      return result;
    },
  };
  return { port, sent };
}

async function drain(rows: ClaimedOutboxRow[], script: Record<string, PushScript> = {}) {
  const { store, recorded } = fakeStore(rows);
  const push = fakePush(script);
  const mail = fakeMail();
  await drainOutbox({ store, push: push.port, mail: mail.port, timeoutMs: 20 });
  return { recorded, push, mail };
}

describe('drainOutbox: push', () => {
  it('the sender sends to every subscription', async () => {
    const { recorded, push } = await drain([pushRow()]);

    expect(push.sent.map((s) => s.target)).toEqual([
      { endpoint: deviceA.endpoint, keys: { p256dh: 'p256dh-a', auth: 'auth-a' } },
      { endpoint: deviceB.endpoint, keys: { p256dh: 'p256dh-a', auth: 'auth-a' } },
    ]);
    expect(recorded).toEqual([
      {
        outboxId: 'outbox-1',
        error: null,
        goneSubscriptionIds: [],
        deliveredSubscriptionIds: ['sub-a', 'sub-b'],
      },
    ]);
  });

  it('the payload is Declarative Web Push with Urgency high and a short TTL', async () => {
    const { push } = await drain([
      pushRow({ payload: { title: 'Medication A due', body: 'Morning', url: '/due-doses' } }),
    ]);

    const { message } = push.sent[0]!;
    expect(JSON.parse(message.payload)).toEqual({
      web_push: 8030,
      notification: {
        title: 'Medication A due',
        body: 'Morning',
        navigate: 'https://app.example.com/due-doses',
        tag: 'outbox-1',
      },
    });
    expect(message.urgency).toBe('high');
    expect(message.ttl).toBe(DEFAULT_PUSH_TTL_SECONDS);
    expect(DEFAULT_PUSH_TTL_SECONDS).toBeLessThanOrEqual(30 * 60);
  });

  describe('a Dose Reminder: a push with a tag, an expiry and its id', () => {
    const reminder = (overrides: Partial<ClaimedOutboxRow> = {}) =>
      pushRow({
        payload: {
          title: 'Medication A due',
          url: '/due-doses',
          tag: 'dose-reminder',
          expires_at: '2026-01-05T06:09:00+00:00',
          dose_reminder_id: 'reminder-1',
        },
        ...overrides,
      });

    afterEach(() => void vi.useRealTimers());
    function at(time: string) {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });
    }

    it('replaces the previous one and alerts again', async () => {
      at('2026-01-05T06:00:00Z');
      const { push } = await drain([reminder()]);

      expect(JSON.parse(push.sent[0]!.message.payload)).toMatchObject({
        notification: { tag: 'dose-reminder', renotify: true },
      });
    });

    it('expires at the same moment however late the attempt', async () => {
      at('2026-01-05T06:00:00Z');
      expect((await drain([reminder()])).push.sent[0]!.message.ttl).toBe(540);
      at('2026-01-05T06:07:30Z');
      expect((await drain([reminder()])).push.sent[0]!.message.ttl).toBe(90);
    });

    it('is not sent once it has expired', async () => {
      at('2026-01-05T06:09:00Z');
      const { push, recorded } = await drain([reminder()]);

      expect(push.sent).toEqual([]);
      expect(recorded[0]).toMatchObject({ error: 'expired', deliveredSubscriptionIds: [] });
    });

    it('counts as sent once one device accepted it', async () => {
      at('2026-01-05T06:00:00Z');
      const { recorded } = await drain([reminder()], { [deviceB.endpoint]: 500 });

      expect(recorded[0]).toMatchObject({ error: null, deliveredSubscriptionIds: ['sub-a'] });
    });

    it('is retried when no device accepted it', async () => {
      at('2026-01-05T06:00:00Z');
      const { recorded } = await drain([reminder()], {
        [deviceA.endpoint]: 410,
        [deviceB.endpoint]: 500,
      });

      expect(recorded[0]!.error).toBe('push service returned 500');
    });
  });

  it('the push updates the Home Screen badge to the count claimed with it', async () => {
    const { push } = await drain([
      pushRow({ payload: { title: 'Medication A due', url: '/due-doses', badge: 3 } }),
    ]);

    const sent = JSON.parse(push.sent[0]!.message.payload) as {
      notification: { app_badge?: unknown };
    };
    expect(sent.notification.app_badge).toBe('3');
  });

  it('a 404 or 410 deletes the subscription', async () => {
    const { recorded } = await drain([pushRow()], {
      [deviceA.endpoint]: 404,
      [deviceB.endpoint]: 410,
    });

    expect(recorded[0]).toMatchObject({ goneSubscriptionIds: ['sub-a', 'sub-b'] });
    // Nothing reached a device, so the row is retried and eventually reported.
    expect(recorded[0]!.error).toBe('no push subscriptions');
  });

  it('a gone device does not fail the push when another device got it', async () => {
    const { recorded } = await drain([pushRow()], { [deviceA.endpoint]: 410 });

    expect(recorded[0]).toEqual({
      outboxId: 'outbox-1',
      error: null,
      goneSubscriptionIds: ['sub-a'],
      deliveredSubscriptionIds: ['sub-b'],
    });
  });

  it('a 500 or timeout retries', async () => {
    for (const answer of [500, 'timeout', 'network'] as const) {
      const { recorded } = await drain([pushRow()], { [deviceA.endpoint]: answer });

      expect(recorded[0]!.error).toMatch(answer === 500 ? /500/ : /timeout|network/);
      expect(recorded[0]!.goneSubscriptionIds).toEqual([]);
      expect(recorded[0]!.deliveredSubscriptionIds).toEqual(['sub-b']);
    }
  });

  it('a push with no subscriptions is reported as an error', async () => {
    const { recorded, push } = await drain([pushRow({ subscriptions: [] })]);

    expect(push.sent).toEqual([]);
    expect(recorded[0]!.error).toBe('no push subscriptions');
  });

  it('every claimed row gets a result, even when one throws unexpectedly', async () => {
    const { recorded } = await drain([
      pushRow({ id: 'outbox-1', payload: null }),
      pushRow({ id: 'outbox-2' }),
    ]);

    expect(recorded.map((r) => [r.outboxId, r.error === null])).toEqual([
      ['outbox-1', false],
      ['outbox-2', true],
    ]);
  });
});

describe('drainOutbox: invite', () => {
  // The ICS itself is covered in ./invite.test.ts.
  const invite = {
    method: 'REQUEST',
    to: 'user@example.com',
    uid: 'invite-uid-1',
    sequence: 0,
    summary: 'Physiotherapy',
    starts_at: '2026-03-12T07:40:00Z',
    ends_at: '2026-03-12T09:15:00Z',
    dtstamp: '2026-03-10T07:00:00Z',
  };

  it('sends an invite row through the mail port', async () => {
    const { recorded, mail, push } = await drain([
      { id: 'outbox-3', kind: 'invite', payload: invite, attempts: 1, subscriptions: null },
    ]);

    expect(mail.sent.map((m) => m.to)).toEqual(['user@example.com']);
    expect(push.sent).toEqual([]);
    expect(recorded[0]).toMatchObject({ outboxId: 'outbox-3', error: null });
  });

  it('a mail failure is recorded for retry', async () => {
    const { store, recorded } = fakeStore([
      { id: 'outbox-3', kind: 'invite', payload: invite, attempts: 1, subscriptions: null },
    ]);
    const mail = fakeMail({ ok: false, error: 'mail service returned 503' });

    await drainOutbox({ store, push: fakePush().port, mail: mail.port });

    expect(recorded[0]!.error).toBe('mail service returned 503');
  });
});

describe('drainOutbox: logs', () => {
  it('logs ids, kinds and statuses only, never payload text or endpoints', async () => {
    const { store } = fakeStore([pushRow()]);
    const lines: string[] = [];

    await drainOutbox({
      store,
      push: fakePush({ [deviceA.endpoint]: 500 }).port,
      mail: fakeMail().port,
      log: (entry) => void lines.push(JSON.stringify(entry)),
    });

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toMatch(/Medication|push\.example\.com|p256dh|auth-a/);
    }
  });
});
