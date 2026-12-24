/**
 * The owner's verification steps (IMPLEMENTATION_PLAN Phase 1, 🧪 steps 2–9), driven through the UI.
 */
import { expect, test } from '@playwright/test';
import {
  accountAction,
  accountChip,
  accountRow,
  addAccount,
  addTxn,
  expectBalance,
  expectToast,
  homeSpending,
  openAccount,
  statsTotals,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test('step 2: add the four accounts', async ({ page }) => {
  await addAccount(page, { name: 'HDFC', type: 'Bank', currency: 'INR', opening: '100,000' });
  await addAccount(page, {
    name: 'HDFC Card',
    type: 'Credit card',
    currency: 'INR',
    opening: '-5,000',
  });
  await addAccount(page, { name: 'Mashreq', type: 'Bank', currency: 'AED', opening: '2,000' });
  await addAccount(page, { name: 'Lent', type: 'Owed', currency: 'INR', opening: '0' });

  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,00,000');
  // A credit card reads what it owes as a positive amount (SPEC v0.40).
  await expect(accountRow(page, 'HDFC Card')).toContainText(/Outstanding\s*₹5,000/);
  await expect(accountRow(page, 'Mashreq')).toContainText(/AED\s?2,000/);
  // An Owed balance at 0 is settled: collapsed at the end of its group (Phase 15).
  await page.getByRole('button', { name: '1 settled' }).click();
  await expect(accountRow(page, 'Lent')).toContainText('Settled');
});

test('step 3: a ₹450 Food expense on the card', async ({ page }) => {
  await addTxn(page, { type: 'Expense', amount: '450', category: 'Food', account: 'HDFC Card' });
  await expectBalance(page, 'HDFC Card', /Outstanding\s*₹5,450/);
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹450');
});

test('step 4: ₹90,000 salary into HDFC', async ({ page }) => {
  await addTxn(page, { type: 'Income', amount: '90,000', category: 'Salary', account: 'HDFC' });
  await expectBalance(page, 'HDFC', '₹1,90,000');
  // Income is on Stats (UX_PLAN U6), not Home; Home's spending stays the same.
  await expect(await statsTotals(page)).toContainText('Income₹90,000');
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹450');
});

test('step 5: Pay card bill does not count as spending again', async ({ page }) => {
  await page.goto('/add');
  // The presets are under Transfer (UX_PLAN U7).
  await page.getByRole('radio', { name: 'Transfer' }).click();
  await page.getByRole('button', { name: 'Pay card bill' }).click();
  // The shortcut prefills a transfer for the amount owed.
  await expect(page.getByRole('radio', { name: 'Transfer' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByLabel('Amount')).toHaveValue('5450.00');
  await expect(accountChip(page, 'From')).toContainText('HDFC');
  await expect(accountChip(page, 'To')).toContainText('HDFC Card');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');

  await page.goto('/accounts');
  await expect(accountRow(page, 'HDFC Card')).toContainText(/Outstanding\s*₹0/);
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,84,550');
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹450');
});

test('step 6: Lend ₹1,000 moves money to Lent, spending unchanged', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('radio', { name: 'Transfer' }).click();
  await page.getByRole('button', { name: 'Lend' }).click();
  // It asks who (Phase 15); the From account is the last one used.
  const who = page.getByRole('dialog', { name: 'Lend to' });
  await who.getByRole('option', { name: 'Lent' }).click();
  await expect(who).toBeHidden();
  await expect(accountChip(page, 'To')).toContainText('Lent');
  await page.getByLabel('Amount').fill('1,000');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');

  await expectBalance(page, 'Lent', '₹1,000');
  await expectBalance(page, 'HDFC', '₹1,83,550');
  await page.goto('/');
  await expect(homeSpending(page)).toHaveText('₹450');
});

test('step 7: an AED expense counts in the INR totals and in its own currency', async ({
  page,
}) => {
  await addTxn(page, {
    type: 'Expense',
    amount: '50',
    category: 'Food',
    account: 'Mashreq',
    merchant: 'Carrefour',
  });
  await page.goto('/');
  // E2E rates (FX_SOURCE=fixture): 1 USD = ₹85.5 = AED 3.6725, so AED 50 = ₹1,164.06.
  await expect(homeSpending(page)).toHaveText('₹1,614');
  await expect(await statsTotals(page)).toContainText('Spending₹1,614');
  // The row keeps its own currency (Home's "By currency" breakdown left in U6).
  await page.goto('/transactions');
  await expect(page.getByRole('link').filter({ hasText: 'Carrefour' })).toContainText(/AED\s?50/);
  await expectBalance(page, 'Mashreq', 'AED');
  await expect(accountRow(page, 'Mashreq')).toContainText(/1,950/);
  await expect(accountRow(page, 'Mashreq')).toContainText('≈ ₹45,398.23');
});

test('step 8: closing Mashreq hides it from Add but keeps its history; reopening brings it back', async ({
  page,
}) => {
  await openAccount(page, 'Mashreq');
  await accountAction(page, 'Close account');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Close account' }).click();
  await expectToast(page, 'Mashreq closed');
  // The page stays, in its closed state (UX_PLAN U10.3).
  await expect(page.getByTestId('account-closed')).toContainText('Closed on');
  await expect(page.getByTestId('account-actions')).toHaveCount(0);

  await page.goto('/add');
  await accountChip(page, 'Account').click();
  const accounts = page.getByRole('dialog', { name: 'Account', exact: true });
  await expect(accounts.getByText('HDFC', { exact: true }).first()).toBeVisible();
  await expect(accounts.getByText('Mashreq', { exact: true })).toHaveCount(0);

  await page.goto('/transactions');
  await expect(page.getByText('Carrefour')).toBeVisible();

  await page.goto('/accounts');
  await page.getByText(/Closed accounts \(1\)/).click();
  await accountRow(page, 'Mashreq').click();
  await page.getByRole('button', { name: 'Reopen account' }).click();
  await expectToast(page, 'Mashreq reopened');
  await expect(page.getByTestId('account-closed')).toHaveCount(0);
  await expect(page.getByTestId('account-actions')).toBeVisible();

  await page.goto('/add');
  await accountChip(page, 'Account').click();
  await expect(
    page
      .getByRole('dialog', { name: 'Account', exact: true })
      .getByText('Mashreq', { exact: true }),
  ).toHaveCount(1);
});

test('step 9: data is still there after a reload', async ({ page }) => {
  await page.goto('/accounts');
  await page.reload();
  await expect(accountRow(page, 'HDFC')).toContainText('₹1,83,550');
  await expect(accountRow(page, 'HDFC Card')).toContainText(/Outstanding\s*₹0/);
  await expect(accountRow(page, 'Lent')).toContainText('₹1,000');
});

test('closing an account asks for confirmation and can be cancelled', async ({ page }) => {
  await openAccount(page, 'Lent');
  await accountAction(page, 'Close account');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(page.getByTestId('account-closed')).toHaveCount(0);
  await page.goto('/accounts');
  await expect(accountRow(page, 'Lent')).toBeVisible();
  await expect(page.getByText(/Closed accounts/)).toHaveCount(0);
});
