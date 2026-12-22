/**
 * Phase 3: multi-currency (owner 🧪 steps 1, 3 and 4). Uses the accounts from 01-owner-scenario.
 * The E2E server uses fixed rates (FX_SOURCE=fixture): 1 USD = ₹85.5 = AED 3.6725.
 */
import { expect, test } from '@playwright/test';
import { expectToast, fillTxn, homeSpending, selectAccount } from './helpers';

test('🧪 3: a USD 20 spend on an INR card, ₹1,712 actually charged', async ({ page }) => {
  await page.goto('/add');
  await fillTxn(page, { type: 'Expense', amount: '', category: 'Shopping', account: 'HDFC Card' });
  await page.getByRole('button', { name: 'Paid in another currency' }).click();
  await expect(page.getByLabel('Paid in')).toHaveValue('USD');

  // The account amount is estimated from the rate…
  await page.getByLabel('Amount paid').fill('20');
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1710.00');
  await expect(page.getByTestId('amount-mode')).toContainText('Estimated');
  await expect(page.getByTestId('amount-mode')).toContainText('1 USD = 85.5 INR');

  // …until the actual charge is entered.
  await page.getByLabel('Amount', { exact: true }).fill('1712');
  await expect(page.getByTestId('amount-mode')).toContainText('Actual');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  const row = page.getByRole('link').filter({ hasText: 'USD 20.00' });
  await expect(row).toContainText('−₹1,712');
  await expect(row).not.toContainText('est.');

  // The details keep both amounts.
  await row.click();
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1712.00');
  await expect(page.getByLabel('Amount paid')).toHaveValue('20.00');
  await expect(page.getByTestId('amount-mode')).toContainText('Actual');
});

test('a foreign spend saved as an estimate is marked "est."', async ({ page }) => {
  await page.goto('/add');
  await fillTxn(page, { type: 'Expense', amount: '', category: 'Food', account: 'HDFC Card' });
  await page.getByRole('button', { name: 'Paid in another currency' }).click();
  await page.getByLabel('Paid in').selectOption('AED');
  await page.getByLabel('Amount paid').fill('10');
  // AED 10 × 85.5 / 3.6725 = ₹232.81
  await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('232.81');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');
  await page.goto('/transactions');
  await expect(page.getByRole('link').filter({ hasText: 'AED 10.00 · est.' })).toContainText(
    '−₹232.81',
  );
});

test('🧪 4: AED 1,000 from Mashreq to HDFC shows the rate obtained and is not spending', async ({
  page,
}) => {
  await page.goto('/');
  await expect(homeSpending(page)).toBeVisible();
  const spendingBefore = await homeSpending(page).textContent();

  await page.goto('/add');
  await fillTxn(page, { type: 'Transfer', amount: '1000', account: 'Mashreq' });
  await selectAccount(page.getByLabel('To', { exact: true }), 'HDFC');
  await page.getByLabel('Received').fill('23000');
  await expect(page.getByTestId('implied-rate')).toContainText('Rate obtained: 1 AED = 23 INR');
  // The AED side is valued in INR at the current rate; the difference is the conversion cost.
  await expect(page.getByTestId('base-rate')).toContainText('In INR at 1 AED = 23.2811 INR');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  await expect(page.getByRole('link').filter({ hasText: '→ ₹23,000' })).toContainText('AED');

  await page.goto('/');
  await expect(homeSpending(page)).toHaveText(spendingBefore!);
});

test('🧪 1: System status runs the exchange-rate job on demand', async ({ page }) => {
  await page.goto('/more');
  await page
    .getByRole('main')
    .getByRole('link', { name: /System status/ })
    .click();
  const job = page.getByRole('region', { name: 'Exchange rates job' });
  await expect(job).toContainText('Daily at 01:00 UTC');
  await job.getByRole('button', { name: 'Run now' }).click();
  await expectToast(page, 'Exchange rates: done');
  await expect(job.getByTestId('last-run')).toContainText('Succeeded');
  await expect(job.getByTestId('last-run')).toContainText(/Updated .* rates from fixture/);
});

test('an AED spend is valued at the current rate, or at a rate the owner enters', async ({
  page,
}) => {
  await page.goto('/add');
  await fillTxn(page, {
    type: 'Expense',
    amount: '10',
    category: 'Food',
    account: 'Mashreq',
    merchant: 'Rate test',
  });
  const line = page.getByTestId('base-rate');
  await expect(line).toContainText('In INR at 1 AED = 23.2811 INR (rate of ');

  await line.getByRole('button', { name: 'Change rate' }).click();
  await expect(page.getByText('Leave empty to use 23.2811.')).toBeVisible();
  await page.getByLabel('1 AED in INR').fill('abc');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Enter a number, e.g. 23.28')).toBeVisible();
  await page.getByLabel('1 AED in INR').fill('23');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  // The rate stays with the transaction.
  await page.goto('/transactions');
  await page.getByRole('link').filter({ hasText: 'Rate test' }).click();
  await expect(page.getByTestId('base-rate')).toContainText(
    'In INR at 1 AED = 23 INR (saved with this transaction)',
  );
});
