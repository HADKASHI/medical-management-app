import { randomUUID } from 'node:crypto';
import { expect, makeDoseDueNow, signIn, test, withDatabase } from './fixtures';

test('a Dose taken offline waits, survives a reload, and is sent once the connection returns', async ({
  page,
  context,
  owner,
}) => {
  const name = `Medication ${randomUUID().slice(0, 8)}`;
  await makeDoseDueNow(owner.email, name);
  await signIn(page, owner);
  await page.getByRole('main').getByRole('link', { name: 'Due Doses' }).click();
  const due = page.getByRole('list', { name: 'Pending Doses' }).getByRole('listitem', { name });
  await expect(due).toBeVisible();
  // The service worker serves the app from here on, and the list is saved.
  await page.waitForFunction('navigator.serviceWorker.controller !== null');
  await page.waitForTimeout(1_500);

  await context.setOffline(true);
  await due.getByRole('button', { name: 'Taken' }).click();
  const tappedBy = new Date();
  await expect(due).toHaveCount(0);
  const waiting = page.getByRole('list', { name: 'Waiting to send' });
  await expect(waiting).toContainText(new RegExp(`${name} due .*, taken`));
  await expect(page.getByText('1 waiting to send.')).toBeVisible();

  await page.reload();
  await expect(waiting).toContainText(new RegExp(`${name} due .*, taken`));
  await expect(due).toHaveCount(0);
  await page.getByRole('link', { name: 'Stock', exact: true }).click();
  const stock = page.getByRole('listitem', { name });
  await expect(stock).toContainText('10 pill');
  await expect(stock).toContainText('1 pill waiting to be subtracted');

  await context.setOffline(false);
  await expect(stock).toContainText('9 pill');
  await expect(stock).not.toContainText('waiting');

  const doses = await withDatabase(
    (sql) => sql`
      select d.status, d.taken_at, d.status_changed_at
      from public.doses d join public.stock_items s on s.id = d.stock_item_id
      where s.name = ${name}
    `,
  );
  expect(doses).toHaveLength(1);
  expect(doses[0]!.status).toBe('taken');
  expect(+doses[0]!.taken_at).toBeLessThanOrEqual(+tappedBy);
  expect(+doses[0]!.status_changed_at).toBeGreaterThan(+tappedBy);
});
