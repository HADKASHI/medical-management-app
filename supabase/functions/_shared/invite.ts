// The Work Calendar Invite email (ADR 0001, stack.md#invite-email): turns an
// `invite` outbox row into the iMIP email proven in work Outlook (#33): a
// short text body plus `invite.ics` sent as `text/calendar; method=...`.
//
// Runtime-neutral TypeScript like ./sender.ts, so Vitest runs it in Node.
// The ICS is built by hand to RFC 5545: CRLF line ends, text escaping and
// lines folded at 75 octets. Times are UTC, so no VTIMEZONE is needed.
import type { MailMessage } from './sender.ts';

/** Resend's built-in sender (ADR 0005): the `from` address and ORGANIZER. */
export const INVITE_SENDER = 'onboarding@resend.dev';

/**
 * An `invite` row's payload, as app.invite_payload() enqueues it. It holds
 * only what is sent (privacy-security.md): the neutral title, the buffered
 * times as UTC ISO text, the work address and the iCalendar identity.
 */
export interface InvitePayload {
  /** REQUEST creates or updates the event; CANCEL removes it. */
  method: 'REQUEST' | 'CANCEL';
  /** The owner's work address: the only attendee. */
  to: string;
  /** The Appointment's invite_uid, stable for its whole life. */
  uid: string;
  /** The Appointment's invite_sequence. */
  sequence: number;
  summary: string;
  /** Appointment start minus the before Travel Buffer, e.g. 2026-03-12T07:40:00Z. */
  starts_at: string;
  /** Appointment end plus the after Travel Buffer. */
  ends_at: string;
  /** When the row was enqueued. */
  dtstamp: string;
}

const UTC_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

/** The payload if it is a well-formed invite, else null. */
export function readInvitePayload(payload: unknown): InvitePayload | null {
  const p = payload as Partial<Record<keyof InvitePayload, unknown>> | null;
  if (!p || typeof p !== 'object') return null;
  const valid =
    (p.method === 'REQUEST' || p.method === 'CANCEL') &&
    typeof p.to === 'string' &&
    typeof p.uid === 'string' &&
    typeof p.sequence === 'number' &&
    Number.isInteger(p.sequence) &&
    typeof p.summary === 'string' &&
    [p.starts_at, p.ends_at, p.dtstamp].every((t) => typeof t === 'string' && UTC_ISO.test(t));
  return valid ? (p as InvitePayload) : null;
}

/** 2026-03-12T07:40:00Z → 20260312T074000Z */
function icsTime(iso: string): string {
  const m = UTC_ISO.exec(iso);
  if (!m) throw new Error('not a UTC time');
  return `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}${m[6]}Z`;
}

/** RFC 5545 TEXT escaping. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const encoder = new TextEncoder();

/** Folds a content line at 75 octets; continuation lines start with a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > 75) {
      parts.push(current);
      current = ' ';
      octets = 1;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

/** The invite.ics text: one VEVENT, METHOD and STATUS following `method`. */
export function buildIcs(invite: InvitePayload, organizer: string = INVITE_SENDER): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'PRODID:-//medical-management-app//Work Calendar Invite//EN',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    `METHOD:${invite.method}`,
    'BEGIN:VEVENT',
    `UID:${invite.uid}`,
    `SEQUENCE:${invite.sequence}`,
    `DTSTAMP:${icsTime(invite.dtstamp)}`,
    `DTSTART:${icsTime(invite.starts_at)}`,
    `DTEND:${icsTime(invite.ends_at)}`,
    `SUMMARY:${escapeText(invite.summary)}`,
    `ORGANIZER:mailto:${organizer}`,
    `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${invite.to}`,
    `STATUS:${invite.method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** The email the mail port sends for an invite row. */
export function inviteMessage(invite: InvitePayload): MailMessage {
  return {
    to: invite.to,
    subject: invite.summary,
    text: invite.summary,
    attachments: [
      {
        filename: 'invite.ics',
        content: buildIcs(invite),
        contentType: `text/calendar; charset=UTF-8; method=${invite.method}`,
      },
    ],
  };
}
