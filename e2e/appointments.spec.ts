import { randomUUID } from 'node:crypto';
import { expect, signIn, test, withDatabase } from './fixtures';
import { withInviteSender, type SentEmail } from './invite-sender';

test('an Appointment can be created, duplicated and the copy cancelled', async ({
  page,
  owner,
}) => {
  const title = `Physiotherapy ${randomUUID().slice(0, 8)}`;
  await signIn(page, owner);

  // Home's own link; the tab bar has one of the same name.
  await page.getByRole('main').getByRole('link', { name: 'Appointments' }).click();
  await page.getByRole('link', { name: 'Add Appointment' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Start', { exact: true }).fill('2030-03-12T10:00');
  await page.getByLabel('End', { exact: true }).fill('2030-03-12T10:45');
  await page.getByLabel('Provider').fill('Clinic A');
  await page.getByRole('button', { name: 'Save' }).click();

  const upcoming = page.getByRole('list', { name: 'Upcoming' });
  await expect(upcoming.getByRole('listitem', { name: title })).toHaveCount(1);
  await expect(upcoming.getByRole('listitem', { name: title })).toContainText('Scheduled');

  await upcoming.getByRole('link', { name: title }).click();
  await expect(page.getByLabel('New start')).toHaveValue('2030-03-19T10:00');
  await page.getByRole('button', { name: 'Duplicate' }).click();

  await expect(page.getByLabel('Start', { exact: true })).toHaveValue('2030-03-19T10:00');
  await expect(page.getByLabel('Provider')).toHaveValue('Clinic A');
  await page.getByRole('button', { name: 'Cancel Appointment' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();

  // The screen's back link; the tab bar has one of the same name.
  await page.getByRole('main').getByRole('link', { name: 'Appointments', exact: true }).click();
  await expect(upcoming.getByRole('listitem', { name: title })).toHaveCount(1);
  await expect(
    page.getByRole('list', { name: 'Past and cancelled' }).getByRole('listitem', { name: title }),
  ).toContainText('Cancelled');
});

/** The attached invite.ics as its properties, unfolded and unescaped (RFC 5545). */
function readInvite(email: SentEmail): Record<string, string> {
  const ics = Buffer.from(email.attachments[0]!.content, 'base64').toString('utf8');
  return Object.fromEntries(
    ics
      .replace(/\r\n /g, '')
      .split('\r\n')
      .filter((line) => line !== '')
      .map((line) => {
        const colon = line.indexOf(':');
        return [line.slice(0, colon), line.slice(colon + 1).replace(/\\([,;\\])/g, '$1')];
      }),
  );
}

test('creating, renaming and cancelling an Appointment emails its Title to the work calendar', async ({
  page,
  owner,
}) => {
  test.setTimeout(120_000); // starts the sender, which downloads its dependencies once
  const id = randomUUID().slice(0, 8);
  const title = `פיזיותרפיה, ברך; Clinic B ${id}`;
  const renamed = `Physiotherapy ${id}`;
  await signIn(page, owner);
  try {
    await page.goto('/settings');
    await page.getByLabel('Work email address').fill('user@example.com');
    await page.getByRole('button', { name: 'Save work address' }).click();
    await expect(page.getByText('Work address saved.')).toBeVisible();

    await withInviteSender(async ({ drain, emails }) => {
      // Setting the address also sent the Appointments left by earlier tests.
      await drain();
      emails.length = 0;

      await page.goto('/appointments');
      await page.getByRole('link', { name: 'Add Appointment' }).click();
      await page.getByLabel('Title').fill(title);
      await page.getByLabel('Start', { exact: true }).fill('2030-03-12T10:00');
      await page.getByLabel('End', { exact: true }).fill('2030-03-12T10:45');
      await page.getByLabel('Travel Buffer before (minutes)').fill('20');
      await page.getByLabel('Travel Buffer after (minutes)').fill('30');
      await page.getByRole('button', { name: 'Save' }).click();
      const upcoming = page.getByRole('list', { name: 'Upcoming' });
      await expect(upcoming.getByRole('listitem', { name: title })).toHaveCount(1);
      await drain();

      await upcoming.getByRole('link', { name: title }).click();
      await page.getByLabel('Title').fill(renamed);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(upcoming.getByRole('listitem', { name: renamed })).toHaveCount(1);
      await drain();

      await upcoming.getByRole('link', { name: renamed }).click();
      await page.getByRole('button', { name: 'Cancel Appointment' }).click();
      await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
      await drain();

      expect(emails.map((e) => [e.to, e.subject])).toEqual([
        [['user@example.com'], title],
        [['user@example.com'], renamed],
        [['user@example.com'], renamed],
      ]);
      expect(emails.map((e) => e.attachments[0]!.content_type)).toEqual([
        'text/calendar; charset=UTF-8; method=REQUEST',
        'text/calendar; charset=UTF-8; method=REQUEST',
        'text/calendar; charset=UTF-8; method=CANCEL',
      ]);
      const invites = emails.map(readInvite);
      // 10:00 and 10:45 Israel time (UTC+2), widened by the Travel Buffers.
      const shared = { DTSTART: '20300312T074000Z', DTEND: '20300312T091500Z' };
      expect(invites).toEqual([
        expect.objectContaining({ ...shared, METHOD: 'REQUEST', SEQUENCE: '0', SUMMARY: title }),
        expect.objectContaining({ ...shared, METHOD: 'REQUEST', SEQUENCE: '1', SUMMARY: renamed }),
        expect.objectContaining({ ...shared, METHOD: 'CANCEL', SEQUENCE: '2', SUMMARY: renamed }),
      ]);
      expect(invites[0]!.UID).toBeTruthy();
      expect(new Set(invites.map((invite) => invite.UID)).size).toBe(1);
    });
  } finally {
    await withDatabase(async (sql) => {
      await sql`update public.settings set work_calendar_email = null`;
      await sql`delete from public.outbox where kind = 'invite'`;
    });
  }
});
