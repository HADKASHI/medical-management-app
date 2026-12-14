import { randomUUID } from 'node:crypto';
import { expect, makeDoseDueNow, signIn, test } from './fixtures';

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
  await expect(page.getByRole('status')).toHaveText(`${name} taken.`);
  await expect(row).toHaveCount(0);

  await page.goto('/stock');
  await expect(page.getByRole('listitem', { name }).getByText('9 pill')).toBeVisible();
});
