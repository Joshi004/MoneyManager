/** Categories (add, sub-category, rename, archive, restore) and Settings (digit grouping). */
import { expect, test } from '@playwright/test';
import { accountRow, expectToast } from './helpers';

test.describe.configure({ mode: 'serial' });

test('add a category and a sub-category, then rename', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Pets');
  await page.getByRole('dialog').getByRole('button', { name: 'Add category' }).click();
  await expectToast(page, 'Pets added');

  await page.getByRole('button', { name: /^Pets/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add sub-category' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Vet');
  await page.getByRole('dialog').getByRole('button', { name: 'Add category' }).click();
  await expectToast(page, 'Vet added');

  await page.getByRole('button', { name: /^Pets/ }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Pet care');
  await page.getByRole('dialog').getByRole('button', { name: 'Save name' }).click();
  await expectToast(page, 'Renamed');
  await expect(page.getByRole('button', { name: /^Pet care/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Vet/ })).toBeVisible();

  await page.goto('/add');
  await page.getByRole('button', { name: 'Pet care', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Vet', exact: true })).toBeVisible();
});

test('duplicate names are refused', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('food');
  await page.getByRole('dialog').getByRole('button', { name: 'Add category' }).click();
  await expect(
    page.getByRole('dialog').getByText('A category called "food" already exists'),
  ).toBeVisible();
});

test('archiving hides a category from Add; restoring brings it back', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: /^Pet care/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archive' }).click();
  await expectToast(page, 'Pet care archived');

  await page.goto('/add');
  await expect(page.getByRole('button', { name: 'Pet care', exact: true })).toHaveCount(0);

  await page.goto('/more/categories');
  await page.getByText(/Archived \(2\)/).click();
  await page.getByRole('button', { name: /^Pet care/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore from archive' }).click();
  await expectToast(page, 'Pet care restored');
  await page.goto('/add');
  await expect(page.getByRole('button', { name: 'Pet care', exact: true })).toBeVisible();
});

test('system categories are locked', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: /^Unaccounted/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/can’t be renamed or archived/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Archive' })).toHaveCount(0);
});

test('income categories are listed separately', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('radio', { name: 'Income' }).click();
  await expect(page.getByRole('button', { name: /^Salary/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Groceries/ })).toHaveCount(0);
});

test('Indian digit grouping changes how amounts are shown', async ({ page }) => {
  await page.goto('/more/settings');
  await page.getByRole('radio', { name: /Indian/ }).click();
  await expectToast(page, 'Saved');
  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,84,');

  await page.goto('/more/settings');
  await page.getByRole('radio', { name: /International/ }).click();
  await expectToast(page, 'Saved');
  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹184,');
});
