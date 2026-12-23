/**
 * Phase 5: the history import (SPEC §6.5). Imports the synthetic fixtures
 * (scripts/import/fixtures, months in 2019) into the end-to-end database, then checks the
 * imported months, a combined month, unlock and lock, and the imported transactions.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { accountRow, expectToast, filterBy, unlockMonth } from './helpers';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  // The same database `wrangler dev` serves (playwright.config.ts → apps/api/scripts/e2e-server.ts).
  execFileSync(
    'pnpm',
    [
      'import:history',
      '--persist-to',
      join('apps', 'api', '.wrangler', process.env.E2E_STATE ?? 'e2e-state'),
      '--config',
      join('scripts', 'import', 'fixtures', 'import-config.json'),
      '--out',
      mkdtempSync(join(tmpdir(), 'mm-e2e-import-')),
    ],
    { cwd: process.cwd(), stdio: 'pipe', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } },
  );
});

test('imported months sit in one folded group; a skipped month is combined', async ({ page }) => {
  await page.goto('/months');
  // Every imported month is in one group, folded, named by its years.
  const group = page.getByTestId('months-imported');
  await expect(group.getByText('2019 · imported', { exact: true })).toBeVisible();
  const april = group
    .getByRole('link')
    .filter({ has: page.getByText('April 2019', { exact: true }) });
  await expect(april).toBeHidden();
  await group.getByText('2019 · imported', { exact: true }).click();
  await expect(april).toBeVisible();
  // A locked imported month needs nothing: no status, its month-end net worth.
  await expect(april.getByTestId('month-status')).toHaveCount(0);
  await expect(april).toContainText('₹');
  const march = group
    .getByRole('link')
    .filter({ has: page.getByText('March 2019', { exact: true }) });
  await expect(march.getByText('Combined with April 2019')).toBeVisible();

  await march.click();
  await expect(page.getByTestId('combined-into')).toBeVisible();
  await page.getByTestId('combined-into').getByRole('link', { name: 'April 2019' }).click();
  await expect(page).toHaveURL(/\/months\/2019-04$/);
  await expect(page.getByText('Imported from the cash sheet · locked')).toBeVisible();
  await expect(page.getByTestId('combined-from')).toContainText('March 2019');
  await expect(page.getByTestId('imported-deficit')).toBeVisible();
  await expect(page.getByTestId('imported-unaccounted')).toBeVisible();
  await expect(page.getByText('Spending by category')).toBeVisible();
});

test('unlocking and locking an imported month keeps the sheet’s figures', async ({ page }) => {
  await page.goto('/months/2019-04');
  const deficit = page.getByTestId('imported-deficit');
  const before = await deficit.textContent();

  await unlockMonth(page, 'April 2019', 'Check a category');
  await expect(page.getByText('Imported from the cash sheet · unlocked for edits')).toBeVisible();
  await expect(deficit).toHaveText(before!);

  await page.getByRole('button', { name: 'Lock month' }).click();
  await expectToast(page, 'April 2019 locked');
  await expect(page.getByText('Imported from the cash sheet · locked')).toBeVisible();
  await expect(deficit).toHaveText(before!);
  await expect(page.getByText('Check a category')).toBeVisible();
});

test('imported transactions carry the marker and the trip label', async ({ page }) => {
  await page.goto('/transactions');
  await filterBy(page, 'Label', 'Island trip');
  await expect(page.getByText('2 transactions', { exact: true })).toBeVisible();
  const cafe = page.getByRole('link').filter({ hasText: 'Beach cafe' });
  await expect(cafe.getByTestId('txn-imported')).toBeVisible();
  await expect(cafe.getByTestId('txn-label')).toHaveText('Island trip');
});

test('the imported-expenses ledger shows no balance and isn’t offered for new entries', async ({
  page,
}) => {
  await page.goto('/accounts');
  await page.getByText(/^Closed accounts/).click();
  const ledger = accountRow(page, 'Imported expenses');
  await expect(ledger).toBeVisible();
  await expect(ledger).not.toContainText('₹');

  await page.goto('/add');
  const options = await page
    .getByLabel('Account', { exact: true })
    .locator('option')
    .allTextContents();
  expect(options.join('|')).not.toContain('Imported expenses');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the months list and an imported month fit the screen', async ({ page }) => {
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto('/months');
    await page.getByText('2019 · imported', { exact: true }).click();
    await expect(page.getByRole('link', { name: /^April 2019/ })).toBeVisible();
    expect(await fits()).toBe(true);
    await page.goto('/months/2019-04');
    await expect(page.getByTestId('imported-deficit')).toBeVisible();
    expect(await fits()).toBe(true);
    await expect(page.getByRole('button', { name: 'More actions' })).toBeVisible();
  });
});
