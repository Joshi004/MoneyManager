/**
 * Phase 7.6: investments, redemptions and dividends (SPEC §6.6, v0.12). Imports the synthetic
 * portfolio fixture (scripts/import/fixtures/portfolio.xlsx: Alpha Mills holds 12 shares with
 * Broker; Fund Two sits in an active and an inactive folio) into the end-to-end database, then
 * records a buy, a fund buy with pending units, a sell and a dividend through the form.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  addAccount,
  chooseType,
  expectBalance,
  expectToast,
  homeSpent,
  pickCategory,
  selectAccount,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  execFileSync(
    'pnpm',
    [
      'import:portfolio',
      '--persist-to',
      join('apps', 'api', '.wrangler', process.env.E2E_STATE ?? 'e2e-state'),
      '--config',
      join('scripts', 'import', 'fixtures', 'portfolio-config.json'),
      '--out',
      mkdtempSync(join(tmpdir(), 'mm-e2e-portfolio-')),
    ],
    { cwd: process.cwd(), stdio: 'pipe', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } },
  );
});

/** The holding picker's option for an instrument and platform. */
async function chooseHolding(page: Page, label: string) {
  await page.getByLabel('Holding').selectOption({ label });
}

async function openForm(page: Page, type: 'Investment' | 'Redemption' | 'Income') {
  await page.goto('/add');
  // Buy and Sell investment are in More (UX_PLAN U7); the type then shows as a fourth segment.
  await chooseType(page, type);
  if (type !== 'Income') {
    const label = type === 'Investment' ? 'Invest' : 'Redeem';
    await expect(page.getByRole('radio', { name: label, exact: true })).toBeChecked();
  }
}

test('a share buy: the holding grows, the bank pays, spending stays the same', async ({ page }) => {
  await addAccount(page, { name: 'Broker Bank', type: 'Bank', currency: 'INR', opening: '50000' });
  await page.goto('/');
  const spendingBefore = await homeSpent(page);

  await openForm(page, 'Investment');
  await page.getByLabel('Amount', { exact: true }).fill('1020');
  await chooseHolding(page, 'Alpha Mills · Broker');
  await expect(page.getByTestId('held')).toHaveText('Held now: 12 shares');
  await page.getByLabel('Shares').fill('10');
  await page.getByLabel('Charges').fill('20');
  await selectAccount(page, 'Paid from', 'Broker Bank');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');

  await expectBalance(page, 'Broker Bank', '₹48,980');
  await page.goto('/');
  expect(await homeSpent(page)).toBe(spendingBefore);

  // The holding now has 22 shares, and the list shows the buy.
  await openForm(page, 'Investment');
  await chooseHolding(page, 'Alpha Mills · Broker');
  await expect(page.getByTestId('held')).toHaveText('Held now: 22 shares');
  await page.goto('/transactions');
  const row = page.getByRole('link').filter({ hasText: 'Alpha Mills' }).first();
  // The table's Category and Account columns (one subtitle line on a phone).
  await expect(row).toContainText('Buy · Broker');
  await expect(row.getByTestId('row-account')).toContainText('Broker Bank');
  await expect(row).toContainText('10 shares');
});

test('a fund buy can wait for its units; they are entered later', async ({ page }) => {
  await openForm(page, 'Investment');
  // No new money into an inactive folio: it isn't offered.
  const holding = page.getByLabel('Holding');
  await expect(holding.locator('option', { hasText: 'Fund Two · Old app' })).toHaveCount(0);
  await page.getByLabel('Amount', { exact: true }).fill('5000');
  await chooseHolding(page, 'Fund Two · Platform A');
  await selectAccount(page, 'Paid from', 'Broker Bank');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  const row = page.getByRole('link').filter({ hasText: 'Fund Two' }).first();
  await expect(row).toContainText('units pending');
  await row.click();
  await page.getByLabel('Units').fill('123.456');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');
  await expect(page.getByRole('link').filter({ hasText: 'Fund Two' }).first()).toContainText(
    '123.456 units',
  );
});

test('a sell larger than the holding is refused', async ({ page }) => {
  await openForm(page, 'Redemption');
  await page.getByLabel('Amount', { exact: true }).fill('5000');
  await chooseHolding(page, 'Alpha Mills · Broker');
  await page.getByLabel('Shares').fill('30');
  await selectAccount(page, 'Received in', 'Broker Bank');
  await page.getByRole('button', { name: 'Add redemption' }).click();
  await expect(
    page.getByText(/That's more than the 22 units held in Alpha Mills \(Broker\)/),
  ).toBeVisible();
});

test('a dividend is income linked to its instrument, not spending', async ({ page }) => {
  await page.goto('/');
  const spendingBefore = await homeSpent(page);
  await openForm(page, 'Income');
  await page.getByLabel('Amount', { exact: true }).fill('45');
  await pickCategory(page, 'Dividend');
  await page.getByLabel('Paid by').selectOption({ label: 'Alpha Mills' });
  await selectAccount(page, 'Account', 'Broker Bank');
  await page.getByRole('button', { name: 'Add income' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  const row = page.getByRole('link').filter({ hasText: 'Dividend' }).first();
  await expect(row).toContainText('Alpha Mills');
  await expect(row).toContainText('+₹45');
  await page.goto('/');
  expect(await homeSpent(page)).toBe(spendingBefore);
});
