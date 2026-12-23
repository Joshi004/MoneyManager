/**
 * Phase U3 Session C: category icons and colours (SPEC §6.2, v0.30, v0.32) and institution logos
 * (§6.1, D7). Rows lead with the category's icon; accounts show their logo, a monogram or a type
 * icon; the account form suggests institutions.
 */
import { expect, test } from '@playwright/test';
import { accountRow, addAccount, addTxn, expectToast } from './helpers';

test.describe.configure({ mode: 'serial' });

test("a category's icon and colour follow into its transaction rows", async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: /^Entertainment/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Music', exact: true }).check();
  await dialog.getByRole('radio', { name: 'Colour 3', exact: true }).check();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expectToast(page, 'Saved');
  const row = page.getByRole('button', { name: /^Entertainment/ });
  await expect(row.getByTestId('category-icon')).toHaveAttribute('data-icon', 'music');
  await expect(row.getByTestId('category-icon')).toHaveAttribute('data-color', 'c3');

  await addAccount(page, { name: 'E2E Style Bank', type: 'Bank', currency: 'INR', opening: '0' });
  await addTxn(page, {
    type: 'Expense',
    amount: '450',
    category: 'Entertainment',
    account: 'E2E Style Bank',
    merchant: 'E2E Concert',
  });
  await page.goto('/transactions');
  const txn = page.getByRole('link').filter({ hasText: 'E2E Concert' });
  await expect(txn.getByTestId('category-icon')).toHaveAttribute('data-icon', 'music');
  await expect(txn.getByTestId('category-icon')).toHaveAttribute('data-color', 'c3');
});

test("a sub-category has its own icon and its parent's colour", async ({ page }) => {
  await page.goto('/more/categories');
  await expect(
    page.getByRole('button', { name: /^Fuel/ }).getByTestId('category-icon'),
  ).toHaveAttribute('data-color', 'c8');
  await page.getByRole('button', { name: /^Fuel/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Uses the colour of Transport.')).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Colour' })).toHaveCount(0);
  await expect(dialog.getByRole('radio', { name: 'Fuel', exact: true })).toBeChecked();
});

test('a new category gets an icon suggested from its name', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('E2E Pets');
  await expect(dialog.getByRole('radio', { name: 'Dog', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expectToast(page, 'E2E Pets added');
  await expect(
    page.getByRole('button', { name: /^E2E Pets/ }).getByTestId('category-icon'),
  ).toHaveAttribute('data-icon', 'dog');
});

test('accounts show a logo or monogram, and cash a type icon', async ({ page }) => {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('E2E HDFC');
  await dialog.getByLabel('Institution').fill('HDFC Bank Ltd');
  await dialog.getByLabel('Opening balance').fill('0');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'E2E HDFC added');
  const hdfc = accountRow(page, 'E2E HDFC').getByTestId('institution-logo');
  await expect(hdfc).toHaveAttribute('data-institution', 'hdfc');
  // The bundled file, as an image of its own that really loads (not base64 in the JavaScript).
  await expect(hdfc).toHaveAttribute('data-look', 'logo');
  await expect(hdfc.locator('img')).toHaveAttribute('src', /\/institutions\/hdfc[^/]*\.png/);
  await expect
    .poll(() => hdfc.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(128);

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('E2E Coop');
  await dialog.getByLabel('Institution').fill('Nowhere Coop');
  await dialog.getByLabel('Opening balance').fill('0');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'E2E Coop added');
  const coop = accountRow(page, 'E2E Coop').getByTestId('institution-logo');
  await expect(coop).toHaveAttribute('data-look', 'monogram');
  await expect(coop).not.toHaveAttribute('data-institution');
  await expect(coop).toHaveText('NC');

  await addAccount(page, { name: 'E2E Purse', type: 'Cash', currency: 'INR', opening: '0' });
  await expect(accountRow(page, 'E2E Purse').getByTestId('institution-logo')).toHaveAttribute(
    'data-look',
    'type',
  );
});

test("the form's Institution suggests the registry and keeps free text", async ({ page }) => {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('E2E Fund');
  await dialog.getByLabel('Institution').fill('axis mu');
  await page.getByRole('option', { name: 'Axis Mutual Fund' }).click();
  await expect(dialog.getByLabel('Institution')).toHaveValue('Axis Mutual Fund');
  await dialog.getByLabel('Opening balance').fill('0');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'E2E Fund added');
  await expect(accountRow(page, 'E2E Fund')).toContainText('Axis Mutual Fund');
  const fund = accountRow(page, 'E2E Fund').getByTestId('institution-logo');
  await expect(fund).toHaveAttribute('data-institution', 'axismf');
  // No file of its own: the bank's mark, which the fund house shares.
  await expect(fund.locator('img')).toHaveAttribute('src', /\/institutions\/axis[^/]*\.png/);
});
