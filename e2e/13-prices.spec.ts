/**
 * Phase 8.1–8.2 and 8.5 (SPEC §6.6, v0.16): Update prices on the Portfolio page runs the stock
 * price and fund NAV jobs on demand, and the page warns about prices more than 3 working days old. The E2E server's fixture source (PRICE_SOURCE=fixture) prices every
 * stock at ₹200 and every fund at ₹20, dated today, so nothing reaches the internet. Uses the
 * synthetic portfolio imported by 11 and 12 (Gamma Foods: sheet price ₹150 on 2020-12-31).
 */
import { expect, test } from '@playwright/test';
import { expectToast } from './helpers';

test('Update prices fetches the latest prices, and System status lists the runs', async ({
  page,
}) => {
  await page.goto('/investments');
  // 8.5 (U12.4: flagged on the row and counted): the sheet's prices are years old.
  const gamma = page
    .getByTestId('holdings-table')
    .getByRole('row')
    .filter({ hasText: 'Gamma Foods' });
  await expect(gamma.getByTestId('price-flag')).toHaveAttribute('data-kind', 'stale');
  await expect(gamma).toContainText('⚠');
  await expect(gamma).toContainText('stale price, 31 Dec 2020');
  await expect(page.getByTestId('stale-prices')).toContainText(/\d+ prices? stale/);
  await page.getByRole('button', { name: 'Update prices' }).click();
  await expectToast(page, 'Prices updated');
  await expect(page.getByTestId('stale-prices')).toHaveCount(0);
  await expect(gamma.getByTestId('price-flag')).toHaveCount(0);
  await expect(page.getByTestId('prices-as-of')).toBeVisible();

  await page.getByTestId('holdings-table').getByRole('link', { name: 'Gamma Foods' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gamma Foods' })).toBeVisible();
  await expect(page.getByTestId('instrument-price')).toHaveText('₹200.00');

  await page.goto('/more');
  await page
    .getByRole('main')
    .getByRole('link', { name: /System status/ })
    .click();
  for (const name of ['Stock prices job', 'Fund NAVs job']) {
    const job = page.getByRole('region', { name });
    await expect(job).toContainText('On demand: Investments › Update prices');
    await expect(job.getByTestId('last-run')).toContainText('Succeeded');
    await expect(job.getByTestId('job-state')).toHaveText('OK');
  }
});
