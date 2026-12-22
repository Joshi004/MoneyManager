/**
 * Phase 8.7c (SPEC §6.4, v0.21): month-end prices in the month-close checklist (U14). 07 locked last month
 * before 09 imported the synthetic history (its accounts are still open) and 11 and 12 the
 * synthetic portfolio (holdings since 2020), so unlocking and closing it again values those
 * holdings at month-end prices. The E2E server's fixture source (PRICE_SOURCE=fixture) prices
 * every stock at ₹200 and every fund at ₹20 on the month's last day. Gamma Foods: 20 shares,
 * untouched by the other specs. Also 8.7d: the Reports chart label.
 */
import { expect, test } from '@playwright/test';
import { expectToast, lockMonth } from './helpers';

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const LAST = `${lastMonthDate.getFullYear()}-${pad(lastMonthDate.getMonth() + 1)}`;
const LAST_LABEL = lastMonthDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

test('closing a month fetches its month-end prices, takes the owner’s, and stores Asset Value', async ({
  page,
}) => {
  await page.goto(`/months/${LAST}`);
  await page.getByRole('button', { name: 'Unlock month' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason').fill('Add month-end prices');
  await dialog.getByRole('button', { name: 'Unlock month' }).click();
  await expectToast(page, `${LAST_LABEL} unlocked`);

  await page.goto(`/months/${LAST}/close`);
  await expect(page.getByRole('heading', { name: 'Prices', exact: true })).toBeVisible();
  // Opening the checklist fetches what's missing; the fetched prices fold away.
  const fetched = page.getByText(/^\d+ prices fetched$/);
  await expect(fetched).toBeVisible();
  await fetched.click();
  const gamma = page.getByTestId('month-price-row').filter({ hasText: 'Gamma Foods' });
  await expect(gamma).toContainText('₹200.00');
  await expect(gamma).toContainText('fetched');
  await expect(gamma).toContainText('20 units');
  await expect(gamma).toContainText('Value ₹4,000');
  await expect(page.getByTestId('month-price-row').filter({ hasText: 'Fund One' })).toContainText(
    '₹20.00',
  );
  await expect(page.getByRole('button', { name: 'Fetch again' })).toBeDisabled();

  // The owner's price replaces the fetched one: the value and the market gain follow the typing,
  // Enter saves it.
  const gain = page.getByTestId('market-gain-so-far');
  const before = await gain.textContent();
  await gamma.getByRole('button', { name: /^Change/ }).click();
  await gamma.getByLabel('Gamma Foods').fill('210');
  await expect(gamma).toContainText('Value ₹4,200');
  await expect(gain).not.toHaveText(before!);
  await gamma.getByLabel('Gamma Foods').press('Enter');
  await expect(gamma).toContainText('entered by you');
  // The accounts 09 imported are open at last month's end too: their balances match.
  await page.getByRole('button', { name: 'All remaining match' }).click();
  await expectToast(page, /balances? match/);

  await page.getByText('Sheet figures', { exact: true }).click();
  await expect(page.getByTestId('asset-value')).toContainText('Holdings ₹');
  await expect(page.getByTestId('asset-value')).toContainText('other assets ₹0');
  await lockMonth(page, LAST_LABEL);

  // The locked month keeps the figures.
  await expect(page).toHaveURL(new RegExp(`/months/${LAST}$`));
  await expect(page.getByTestId('asset-value')).toContainText('Holdings ₹');

  // 8.7d: Stats (was Reports) shows Total Cash + Asset Value as net worth.
  await page.goto('/stats');
  const card = page.getByTestId('chart-net-worth');
  await expect(card.getByRole('heading', { name: 'Net worth', exact: true })).toBeVisible();
  await expect(card).toContainText('Total Cash');
  await page.goto(`/months/${LAST}`);

  // Unlocked again, the owner's price is still there.
  await page.getByRole('button', { name: 'Unlock month' }).click();
  await dialog.getByLabel('Reason').fill('Check the stored price');
  await dialog.getByRole('button', { name: 'Unlock month' }).click();
  await expectToast(page, `${LAST_LABEL} unlocked`);
  await page.goto(`/months/${LAST}/close`);
  await page.getByText(/^\d+ prices/).click();
  await expect(gamma).toContainText('₹210.00');
  await expect(gamma).toContainText('entered by you');
});
