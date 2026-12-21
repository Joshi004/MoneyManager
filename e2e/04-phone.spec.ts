/** The same app at iPhone size: navigation by the bottom tab bar, add flow, account sheet. */
import { expect, test } from '@playwright/test';
import { expectToast, inrSpending, currencyTotals } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('bottom tab bar navigates; sidebar is hidden', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toBeVisible();
  await expect(page.locator('aside')).toBeHidden();

  await nav.getByRole('link', { name: 'Transactions' }).click();
  await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
  await nav.getByRole('link', { name: 'Inbox' }).click();
  await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
  // Accounts moved from the tab bar to More (Phase 9b).
  await page.getByRole('link', { name: /^Accounts/ }).click();
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});

test('add an expense from the tab bar on a phone', async ({ page }) => {
  await page.goto('/');
  const before = await inrSpending(page);

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Add' }).click();
  await expect(page.getByLabel('Amount')).toHaveAttribute('inputmode', 'decimal');
  await page.getByLabel('Amount').fill('100');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click();
  const save = page.getByRole('button', { name: 'Add expense' });
  await expect(save).toBeInViewport();
  await save.click();
  await expectToast(page, 'Added');
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(await currencyTotals(page, 'INR')).toContainText(
    `Spending₹${(before + 100).toLocaleString('en-US')}`,
  );
});

test('the account form opens and works on a phone', async ({ page }) => {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Name').fill('Paytm');
  await dialog.getByLabel('Type').selectOption({ label: 'Wallet' });
  await dialog.getByLabel('Opening balance').fill('250');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'Paytm added');
  await expect(
    page.getByRole('button').filter({ has: page.getByText('Paytm', { exact: true }) }),
  ).toContainText('₹250');
});
