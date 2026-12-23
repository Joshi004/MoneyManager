/** Categories (add, sub-category, rename, archive, restore) and Settings (number format). */
import { expect, test } from '@playwright/test';
import { accountRow, expectToast, pickCategory, showAllCategories } from './helpers';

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
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expectToast(page, 'Saved');
  await expect(page.getByRole('button', { name: /^Pet care/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Vet/ })).toBeVisible();

  await page.goto('/add');
  await pickCategory(page, 'Pet care');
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
  await showAllCategories(page);
  await expect(page.getByRole('button', { name: 'Groceries', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pet care', exact: true })).toHaveCount(0);

  await page.goto('/more/categories');
  await page.getByText(/Archived \(2\)/).click();
  await page.getByRole('button', { name: /^Pet care/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore from archive' }).click();
  await expectToast(page, 'Pet care restored');
  await page.goto('/add');
  await showAllCategories(page);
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

test('the number format is Indian by default and can be switched to International', async ({
  page,
}) => {
  await page.goto('/more/settings');
  const format = page.getByRole('radiogroup', { name: 'Number format' });
  await expect(format.getByRole('radio', { name: /Indian/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(format.getByRole('radio', { name: /Indian/ })).toContainText('₹12,34,567.89');
  await expect(format.getByRole('radio', { name: /International/ })).toContainText('₹1,234,567.89');
  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,83,');

  await page.goto('/more/settings');
  await format.getByRole('radio', { name: /International/ }).click();
  await expectToast(page, 'Saved');
  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹183,');

  // Back to Indian, so the specs after this one read lakhs and crores.
  await page.goto('/more/settings');
  // The page may open with the last saved copy (still Indian): wait for the server's answer.
  await expect(format.getByRole('radio', { name: /International/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await format.getByRole('radio', { name: /Indian/ }).click();
  await expectToast(page, 'Saved');
  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,83,');
});

test('Settings are grouped: Appearance, Money, Inbox, Data, About', async ({ page }) => {
  await page.goto('/more/settings');
  const main = page.getByRole('main');
  for (const group of ['Appearance', 'Money', 'Inbox', 'Data', 'About']) {
    await expect(main.getByRole('heading', { name: group, exact: true })).toBeVisible();
  }
  const appearance = main.getByRole('region', { name: 'Appearance' });
  await expect(appearance.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
  await expect(appearance.getByRole('radiogroup', { name: 'Number format' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Money' })).toContainText('INR');
  const guide = main.getByRole('link', { name: /^iPhone Shortcut/ });
  await expect(guide).toHaveAttribute('href', /docs\/setup\/iphone-shortcut\.md$/);
  await expect(guide).toHaveAttribute('target', '_blank');
  await expect(main.getByRole('region', { name: 'About' })).toContainText('Version');

  const data = main.getByRole('region', { name: 'Data' });
  await data.getByRole('link', { name: /^Backup & export/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Backup & export' })).toBeVisible();
  await page.goBack();
  await data.getByRole('link', { name: /^System status/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'System status' })).toBeVisible();
});
