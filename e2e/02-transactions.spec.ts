/** Add/edit/delete, validation, refunds, filters and search, through the UI. */
import { expect, test } from '@playwright/test';
import { addTxn, expectToast, fillTxn, currencyTotals } from './helpers';

test.describe.configure({ mode: 'serial' });

test('the form explains what is missing', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Enter an amount')).toBeVisible();
  await expect(page.getByText('Choose a category')).toBeVisible();

  await page.getByLabel('Amount').fill('12.345');
  await page.getByRole('button', { name: 'Food', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('INR allows at most 2 decimal places')).toBeVisible();
});

test("a date before the account's opening date is rejected with a clear message", async ({
  page,
}) => {
  await page.goto('/add');
  await fillTxn(page, {
    type: 'Expense',
    amount: '10',
    category: 'Food',
    account: 'HDFC',
    date: '2020-01-01',
  });
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText(/The date is before HDFC's opening date/)).toBeVisible();
});

test('sub-categories can be picked and roll up into the parent on Home', async ({ page }) => {
  await page.goto('/');
  const before = await (await currencyTotals(page, 'INR')).textContent();
  expect(before).toContain('Spending₹450');

  await page.goto('/add');
  await fillTxn(page, {
    type: 'Expense',
    amount: '200',
    category: 'Food',
    account: 'HDFC',
    merchant: 'Swiggy',
  });
  await page.getByRole('button', { name: 'Food delivery', exact: true }).click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/');
  await expect(await currencyTotals(page, 'INR')).toContainText('Spending₹650');
  // The breakdown is in INR: ₹650 plus the AED 50 Carrefour expense (₹1,164.06 at E2E rates).
  // Category totals show whole rupees (D2): ₹1,814.06 reads ₹1,814.
  await expect(page.getByRole('link', { name: /^Food\s*₹1,814$/ })).toBeVisible();
});

test('a refund reduces spending', async ({ page }) => {
  await addTxn(page, {
    type: 'Refund',
    amount: '50',
    category: 'Food',
    account: 'HDFC',
    merchant: 'Swiggy refund',
  });
  await page.goto('/');
  await expect(await currencyTotals(page, 'INR')).toContainText('Spending₹600');
});

test('search and filters narrow the list', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByLabel('Search merchant or note').fill('swig');
  await expect(page.getByRole('link', { name: /Swiggy/ })).toHaveCount(2);
  await expect(page.getByText('Carrefour')).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('Carrefour')).toBeVisible();

  await page.getByLabel('Type', { exact: true }).selectOption('transfer');
  await expect(page.getByRole('link', { name: /Card payment/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Lent/ })).toBeVisible();
  await expect(page.getByText('Carrefour')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Mashreq' });
  await expect(page.getByText('Carrefour')).toBeVisible();
  await expect(page.getByText('Swiggy')).toHaveCount(0);
});

test('a transaction can be edited', async ({ page }) => {
  await page.goto('/transactions?q=Swiggy%20refund');
  await page.getByRole('link', { name: /Swiggy refund/ }).click();
  await expect(page.getByRole('heading', { name: 'Edit transaction' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('50.00');
  await page.getByLabel('Amount').fill('100');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');

  await page.goto('/');
  await expect(await currencyTotals(page, 'INR')).toContainText('Spending₹550');
});

test('deleting asks first, then removes the transaction from totals', async ({ page }) => {
  await page.goto('/transactions?q=Swiggy%20refund');
  await page.getByRole('link', { name: /Swiggy refund/ }).click();
  await page.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Edit transaction' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete transaction' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expectToast(page, 'Deleted');

  await page.goto('/transactions?q=Swiggy%20refund');
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();
  await page.goto('/');
  await expect(await currencyTotals(page, 'INR')).toContainText('Spending₹650');
});

test('transfers offer accounts in any currency; a different one asks for the amount received', async ({
  page,
}) => {
  await page.goto('/add');
  await fillTxn(page, { type: 'Transfer', amount: '1', account: 'HDFC' });
  const to = page.getByLabel('To', { exact: true });
  await expect(to.locator('option', { hasText: 'HDFC Card' })).toHaveCount(1);
  await expect(to.locator('option', { hasText: 'Mashreq' })).toHaveCount(1);
  await expect(page.getByLabel('Received')).toBeHidden();
  await fillTxn(page, { type: 'Transfer', amount: '1', to: 'Mashreq' });
  await expect(page.getByLabel('Received')).toBeVisible();
});

test('Get repaid moves money back from Lent', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('button', { name: 'Get repaid' }).click();
  await page.getByLabel('Amount').fill('400');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');
  await page.goto('/accounts');
  await expect(
    page.getByRole('button').filter({ has: page.getByText('Lent', { exact: true }) }),
  ).toContainText('₹600');
});
