/** Add/edit/delete, validation, refunds, filters and search, through the UI. */
import { expect, test } from '@playwright/test';
import {
  accountChip,
  accountRow,
  addTxn,
  expectToast,
  fillTxn,
  filterBy,
  homeSpending,
  pickCategory,
  selectAccount,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test('the form explains what is missing', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Enter an amount')).toBeVisible();
  await expect(page.getByText('Choose a category')).toBeVisible();

  await page.getByLabel('Amount').fill('12.345');
  await pickCategory(page, 'Food');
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
  // Home is in INR (U6): ₹450 plus the AED 50 Carrefour expense (₹1,164.06 at E2E rates), shown
  // in whole rupees (D2).
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹1,614');

  await page.goto('/add');
  await fillTxn(page, {
    type: 'Expense',
    amount: '200',
    category: 'Food › Food delivery',
    account: 'HDFC',
    merchant: 'Swiggy',
  });
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹1,814');
  // Food's row holds its sub-category: ₹1,814.06 reads ₹1,814.
  const food = page.locator('[data-testid="budget-row"][data-category="Food"]');
  await expect(food).toContainText('₹1,814');
  // Its sheet splits it: Food delivery ₹200, and Food's own rows as Other.
  await food.getByRole('button', { name: 'Open Food' }).click();
  const subs = page.getByTestId('category-sheet').getByTestId('sub-categories');
  await expect(subs.getByRole('listitem').filter({ hasText: 'Food delivery' })).toContainText(
    '₹200',
  );
  await expect(subs.getByRole('listitem').filter({ hasText: 'Other' })).toContainText('₹1,614');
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
  await expect(homeSpending(page)).toHaveText('₹1,764');
});

test('search and filters narrow the list', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByLabel('Search merchant or note').fill('swig');
  await expect(page.getByRole('link', { name: /Swiggy/ })).toHaveCount(2);
  await expect(page.getByText('Carrefour')).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('Carrefour')).toBeVisible();

  await filterBy(page, 'Type', 'Transfer');
  await expect(page.getByRole('link', { name: /Card payment/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Lent/ })).toBeVisible();
  await expect(page.getByText('Carrefour')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await filterBy(page, 'Account', 'Mashreq');
  await expect(page.getByText('Carrefour')).toBeVisible();
  await expect(page.getByText('Swiggy')).toHaveCount(0);
});

test('a transaction can be edited', async ({ page }) => {
  await page.goto('/transactions?q=Swiggy%20refund');
  await page.getByRole('link', { name: /Swiggy refund/ }).click();
  await expect(page.getByRole('heading', { name: 'Edit refund' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('50.00');
  await page.getByLabel('Amount').fill('100');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');

  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹1,714');
});

test('deleting asks first, then removes the transaction from totals', async ({ page }) => {
  await page.goto('/transactions?q=Swiggy%20refund');
  await page.getByRole('link', { name: /Swiggy refund/ }).click();
  // Delete is in Edit's ⋯ menu (UX_PLAN U7).
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete transaction' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Edit refund' })).toBeVisible();

  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete transaction' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expectToast(page, 'Deleted');

  await page.goto('/transactions?q=Swiggy%20refund');
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹1,814');
});

test('transfers offer accounts in any currency; a different one asks for the amount received', async ({
  page,
}) => {
  await page.goto('/add');
  await fillTxn(page, { type: 'Transfer', amount: '1', account: 'HDFC' });
  await accountChip(page, 'To').click();
  const to = page.getByRole('dialog', { name: 'To', exact: true });
  await expect(to.getByText('HDFC Card', { exact: true })).toHaveCount(1);
  await expect(to.getByText('Mashreq', { exact: true })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(to).toBeHidden();
  await expect(page.getByLabel('Received')).toBeHidden();
  await selectAccount(page, 'To', 'Mashreq');
  await expect(page.getByLabel('Received')).toBeVisible();
});

test('Get repaid moves money back from Lent', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('radio', { name: 'Transfer' }).click();
  await page.getByRole('button', { name: 'Get repaid' }).click();
  // The only one who owes: no question, and all of it to start with (Phase 15).
  await expect(page.getByLabel('Amount')).toHaveValue(/^1,?000(\.00)?$/);
  await page.getByLabel('Amount').fill('400');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');
  await page.goto('/accounts');
  await expect(accountRow(page, 'Lent')).toContainText('₹600');
});
