import { randomUUID } from 'node:crypto';
import { expect, backdateScheduleAndTick, makeDoseDueNow, signIn, test } from './fixtures';

test('a Dose made due by app.tick() is taken from Due Doses, and stock goes down', async ({
  page,
  owner,
}) => {
  const name = `Medication ${randomUUID().slice(0, 8)}`;
  await makeDoseDueNow(owner.email, name);
  await signIn(page, owner);

  // Home's own link; the tab bar has one of the same name.
  await page.getByRole('main').getByRole('link', { name: 'Due Doses' }).click();
  const row = page.getByRole('listitem', { name });
  await expect(row.getByText('1 pill')).toBeVisible();
  await row.getByRole('button', { name: 'Taken' }).click();
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${name} due .+ taken\\.$`));
  await expect(row).toHaveCount(0);

  await page.goto('/stock');
  await expect(page.getByRole('listitem', { name }).getByText('9 pill')).toBeVisible();
});

test('a supply created with its Dose Schedule is taken from Due Doses, and stock goes down', async ({
  page,
  owner,
}) => {
  const name = `Supply ${randomUUID().slice(0, 8)}`;
  await signIn(page, owner);

  await page.goto('/stock/new');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Kind').selectOption('supply');
  await page.getByLabel('Unit').fill('strip');
  await page.getByLabel('Quantity').fill('10');
  await page.getByLabel('Pattern').selectOption('daily');
  const now = new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Jerusalem',
    hour: '2-digit',
    minute: '2-digit',
  });
  await page.getByLabel('Time').fill(now);
  await page.getByLabel('Amount').fill('2');
  await page.getByRole('button', { name: 'Save' }).click();

  const item = page.getByRole('listitem', { name });
  await expect(item.getByText('10 strip')).toBeVisible();
  await backdateScheduleAndTick(name);

  await page.goto('/due-doses');
  const row = page.getByRole('listitem', { name });
  await expect(row.getByText('2 strip')).toBeVisible();
  await row.getByRole('button', { name: 'Taken' }).click();
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${name} due .+ taken\\.$`));

  await page.goto('/stock');
  await expect(item.getByText('8 strip')).toBeVisible();
});
