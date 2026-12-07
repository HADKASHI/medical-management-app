import { describe, expect, it } from 'vitest';
import { buildIcs, type InvitePayload } from './invite';
import { drainOutbox, type ClaimedOutboxRow, type MailMessage, type OutboxResult } from './sender';

/** An invite row's payload as app.invite_payload() enqueues it. */
const request: InvitePayload = {
  method: 'REQUEST',
  to: 'user@example.com',
  uid: '6f1c1f8e-3f0a-4d38-9b52-0d4c5e0a7b11',
  sequence: 0,
  summary: 'Personal appointment',
  starts_at: '2026-03-12T07:40:00Z',
  ends_at: '2026-03-12T09:15:00Z',
  dtstamp: '2026-03-10T07:00:00Z',
};

async function sendInvite(payload: unknown) {
  const recorded: OutboxResult[] = [];
  const sent: MailMessage[] = [];
  const row: ClaimedOutboxRow = {
    id: 'outbox-3',
    kind: 'invite',
    payload,
    attempts: 1,
    subscriptions: null,
  };
  await drainOutbox({
    store: { claim: async () => [row], record: async (r) => void recorded.push(r) },
    push: { send: () => Promise.reject(new Error('no push expected')) },
    mail: {
      send: async (message) => {
        sent.push(message);
        return { ok: true };
      },
    },
  });
  return { recorded, sent };
}

describe('Work Calendar Invite email', () => {
  it('the ICS has METHOD:REQUEST, the UID, SEQUENCE 0, the neutral title and buffered times, and no location or description', async () => {
    const { sent, recorded } = await sendInvite(request);

    expect(recorded[0]).toMatchObject({ outboxId: 'outbox-3', error: null });
    expect(sent).toHaveLength(1);
    const message = sent[0]!;
    expect(message.to).toBe('user@example.com');
    expect(message.subject).toBe('Personal appointment');
    expect(message.attachments).toHaveLength(1);
    const ics = message.attachments![0]!;
    expect(ics.filename).toBe('invite.ics');
    expect(ics.contentType).toBe('text/calendar; charset=UTF-8; method=REQUEST');
    expect(ics.content).toBe(
      [
        'BEGIN:VCALENDAR',
        'PRODID:-//medical-management-app//Work Calendar Invite//EN',
        'VERSION:2.0',
        'CALSCALE:GREGORIAN',
        'METHOD:REQUEST',
        'BEGIN:VEVENT',
        'UID:6f1c1f8e-3f0a-4d38-9b52-0d4c5e0a7b11',
        'SEQUENCE:0',
        'DTSTAMP:20260310T070000Z',
        'DTSTART:20260312T074000Z',
        'DTEND:20260312T091500Z',
        'SUMMARY:Personal appointment',
        'ORGANIZER:mailto:onboarding@resend.dev',
        'ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:user@e',
        ' xample.com',
        'STATUS:CONFIRMED',
        'TRANSP:OPAQUE',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
    expect(ics.content).not.toMatch(/LOCATION|DESCRIPTION/);
  });

  it('an invite row that is not an invite payload is recorded as an error, not sent', async () => {
    const { sent, recorded } = await sendInvite({ to: 'user@example.com' });

    expect(sent).toEqual([]);
    expect(recorded[0]!.error).toBe('invalid payload');
  });
});

describe('buildIcs', () => {
  it('escapes text values', () => {
    const ics = buildIcs({ ...request, summary: 'A, B; C\\D\nE' });

    expect(ics).toContain('\r\nSUMMARY:A\\, B\\; C\\\\D\\nE\r\n');
  });

  it('folds lines at 75 octets without splitting a character', () => {
    const ics = buildIcs({ ...request, summary: 'é'.repeat(60) });
    const lines = ics.split('\r\n');

    for (const line of lines) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    const start = lines.findIndex((l) => l.startsWith('SUMMARY:'));
    // 'SUMMARY:' is 8 octets, then 33 two-octet characters fill 74 of 75.
    expect(lines[start]).toBe('SUMMARY:' + 'é'.repeat(33));
    expect(lines[start + 1]).toBe(' ' + 'é'.repeat(27));
  });
});
