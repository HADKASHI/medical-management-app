import { randomUUID } from 'node:crypto';
import { expect, signIn, test } from './fixtures';

test('a new medication is created with its Dose Schedule and gets a Run-Out Date', async ({
  page,
  owner,
}) => {
  const name = `Medication ${randomUUID().slice(0, 8)}`;
  await signIn(page, owner);

  await page.goto('/stock/new');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Unit').fill('pill');
  await page.getByLabel('Quantity').fill('30');
  // Saving with no pattern stays on the form, at the Pattern field.
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('Pattern')).toBeFocused();
  await expect(page).toHaveURL(/\/stock\/new$/);

  await page.getByLabel('Pattern').selectOption('daily');
  await page.getByLabel('Time').fill('08:00');
  await page.getByLabel('Amount').fill('1');
  await page.getByRole('button', { name: 'Save' }).click();

  // 30 pills at one a day: about a month, whatever the time of day now.
  const row = page.getByRole('listitem', { name });
  await expect(row.getByText(/^runs out in ~\d+ days/)).toBeVisible();
  await expect(row.getByText('Not scheduled')).toHaveCount(0);

  await row.getByRole('link', { name }).click();
  await expect(page.getByLabel('Pattern')).toHaveValue('daily');
  await expect(page.getByLabel('Time')).toHaveValue('08:00');
});
