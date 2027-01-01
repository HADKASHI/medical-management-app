import { randomUUID } from 'node:crypto';
import { expect, makeDoseDueNow, signIn, test } from './fixtures';

test('taking a Dose and logging a Restock move the Run-Out Date on the stock list', async ({
  page,
  owner,
}) => {
  const name = `Medication ${randomUUID().slice(0, 8)}`;
  // 1 pill, 1 a day; today's Dose is already due, so it does not count:
  // tomorrow's is covered and the day after's is the first uncovered.
  await makeDoseDueNow(owner.email, name, 1);
  await signIn(page, owner);

  await page.goto('/stock');
  const row = page.getByRole('listitem', { name });
  await expect(row.getByText(/^runs out in ~2 days/)).toBeVisible();

  await page.goto('/due-doses');
  await page.getByRole('listitem', { name }).getByRole('button', { name: 'Taken' }).click();
  await expect(page.getByRole('status')).toHaveText(new RegExp(`^${name} due .+ taken\\.$`));

  await page.goto('/stock');
  await expect(row.getByText('Out now')).toBeVisible();

  await row.getByRole('link', { name }).click();
  await page.getByLabel('Units (pill)').fill('3');
  await page.getByRole('button', { name: 'Restock' }).click();
  await expect(page.getByRole('status')).toHaveText('Restock saved.');

  // 3 pills cover the next three mornings; the fourth is the first uncovered.
  await page.getByRole('main').getByRole('link', { name: 'Stock', exact: true }).click();
  await expect(row.getByText(/^runs out in ~4 days/)).toBeVisible();
});

test('logging an As Needed Dose gives the medication a Run-Out Date', async ({ page, owner }) => {
  const name = `Medication ${randomUUID().slice(0, 8)}`;
  await signIn(page, owner);

  await page.goto('/stock/new');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Unit').fill('pill');
  await page.getByLabel('Quantity').fill('10');
  await page.getByLabel('Pattern').selectOption('as_needed');
  await page.getByRole('button', { name: 'Save' }).click();

  const row = page.getByRole('listitem', { name });
  await expect(row.getByText('No estimate yet: log Doses to get one')).toBeVisible();

  await row.getByRole('link', { name }).click();
  await page.getByLabel('Amount taken').fill('2');
  await page.getByRole('button', { name: 'Log a dose' }).click();
  await expect(page.getByText('Dose logged.')).toBeVisible();

  // 8 pills left at 2 a day, the average since the schedule started today.
  await expect(page.getByText(/^runs out in ~4 days/)).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Stock', exact: true }).click();
  await expect(row.getByText(/^runs out in ~4 days/)).toBeVisible();
});
