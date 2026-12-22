/** Phase 5: labels on transactions (SPEC §6.2). Synthetic data only. */
import { expect, test } from '@playwright/test';
import { addAccount, expectToast, fillTxn, openDetails } from './helpers';

test.describe.configure({ mode: 'serial' });

test('add an expense with a new label, see it on the row and filter by it', async ({ page }) => {
  await addAccount(page, {
    name: 'Trip wallet',
    type: 'Wallet',
    currency: 'INR',
    opening: '5,000',
  });

  await page.goto('/add');
  await fillTxn(page, { type: 'Expense', amount: '300', category: 'Food', account: 'Trip wallet' });
  // Labels are in Details (UX_PLAN U7).
  await openDetails(page);
  await page.getByLabel('Add a label').fill('Beach trip');
  await page.getByRole('button', { name: 'New' }).click();
  await expect(page.getByRole('button', { name: 'Remove label Beach trip' })).toBeVisible();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  // A second expense without the label.
  await page.goto('/add');
  await fillTxn(page, { type: 'Expense', amount: '120', category: 'Food', account: 'Trip wallet' });
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  const tagged = page.getByRole('link').filter({ hasText: '₹300' });
  await expect(tagged.getByTestId('txn-label')).toHaveText('Beach trip');

  await page.getByLabel('Label', { exact: true }).selectOption({ label: 'Beach trip' });
  await expect(page).toHaveURL(/label=/);
  await expect(page.getByText('All months with the label “Beach trip”')).toBeVisible();
  await expect(page.getByText('1 transaction', { exact: true })).toBeVisible();
  await expect(page.getByRole('link').filter({ hasText: '₹120' })).toBeHidden();
});

test('typing an existing label picks it, and removing it updates the filter', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('link').filter({ hasText: '₹120' }).click();
  await openDetails(page);
  await page.getByLabel('Add a label').fill('beach TRIP');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove label Beach trip' })).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');

  await page.goto('/transactions');
  await page.getByLabel('Label', { exact: true }).selectOption({ label: 'Beach trip' });
  await expect(page.getByText('2 transactions', { exact: true })).toBeVisible();

  await page.getByRole('link').filter({ hasText: '₹300' }).click();
  // A transaction with labels opens with Details open.
  await expect(page.getByTestId('details')).toHaveAttribute('open', '');
  await page.getByRole('button', { name: 'Remove label Beach trip' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');

  await page.goto('/transactions');
  await page.getByLabel('Label', { exact: true }).selectOption({ label: 'Beach trip' });
  await expect(page.getByText('1 transaction', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/label=/);
});
