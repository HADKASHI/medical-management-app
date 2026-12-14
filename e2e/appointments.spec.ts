import { randomUUID } from 'node:crypto';
import { expect, signIn, test, withDatabase } from './fixtures';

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

test('creating an Appointment shows it and leaves an invite row in the outbox', async ({
  page,
  owner,
}) => {
  const title = `Physiotherapy ${randomUUID().slice(0, 8)}`;
  await signIn(page, owner);
  try {
    await page.goto('/settings');
    await page.getByLabel('Work email address').fill('user@example.com');
    await page.getByRole('button', { name: 'Save work address' }).click();
    await expect(page.getByText('Work address saved.')).toBeVisible();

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

    const invites = await withDatabase(
      (sql) => sql`
        select o.payload from public.outbox o
        join public.appointments a on a.invite_uid = o.payload ->> 'uid'
        where o.kind = 'invite' and a.title = ${title}`,
    );
    expect(invites.map((row) => row.payload)).toEqual([
      expect.objectContaining({
        method: 'REQUEST',
        to: 'user@example.com',
        sequence: 0,
        summary: 'Personal appointment',
        // 10:00 and 10:45 Israel time (UTC+2), widened by the Travel Buffers.
        starts_at: '2030-03-12T07:40:00Z',
        ends_at: '2030-03-12T09:15:00Z',
      }),
    ]);
  } finally {
    await withDatabase(async (sql) => {
      await sql`update public.settings set work_calendar_email = null`;
      await sql`delete from public.outbox where kind = 'invite'`;
    });
  }
});
