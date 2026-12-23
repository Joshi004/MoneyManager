/**
 * Phase 7.7: the portfolio screen (SPEC §6.6 "Portfolio screen", v0.13). Imports the synthetic
 * portfolio fixture (scripts/import/fixtures/portfolio.xlsx; a re-run after 11-investments adds
 * nothing), then checks a holding the earlier spec leaves alone (Gamma Foods: 20 shares at an
 * average of 128, priced 150), adds an instrument and invests in it from its page, edits the price,
 * records a split, enters a pending fund buy's units, and checks Home, the phone layout and the CSV.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { addAccount, expectToast, selectAccount } from './helpers';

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

/** The date after today (a split's ex-date after today's buy). */
function tomorrow(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

async function openHolding(page: Page, name: string) {
  await page.goto('/investments');
  await page.getByTestId('holdings-table').getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('the portfolio lists holdings with the sheet’s columns; a holding’s page matches', async ({
  page,
}) => {
  await page.goto('/investments');
  await expect(page.getByTestId('portfolio-total')).toContainText('Current value');
  // The totals shown are the API's (calculated by packages/core).
  const api = (await (await page.request.get('/api/portfolio')).json()) as {
    totals: { all: { currentValue: number } };
  };
  const cv = api.totals.all.currentValue;
  // Totals show whole rupees in Indian grouping (D2).
  const rupees = Math.round(cv / 100).toLocaleString('en-IN');
  await expect(page.getByTestId('portfolio-total')).toContainText(`₹${rupees}`);

  const gamma = page
    .getByTestId('holdings-table')
    .getByRole('row')
    .filter({ hasText: 'Gamma Foods' });
  await expect(gamma).toContainText('FMCG');
  await expect(gamma).toContainText('₹128.00');
  await expect(gamma).toContainText('₹3,000');
  await expect(gamma).toContainText('+₹440');

  // Allocation sits under the table (UX_PLAN U12.5): by type, stocks by sector, funds by category.
  await expect(page.getByTestId('allocation-type')).toContainText('Stocks');
  await expect(page.getByTestId('allocation-sector')).toContainText('FMCG');
  await expect(page.getByTestId('allocation-fund-category')).toBeVisible();

  await openHolding(page, 'Gamma Foods');
  await expect(page.getByTestId('instrument-quantity')).toHaveText('20');
  await expect(page.getByTestId('instrument-average')).toHaveText('₹128.00');
  await expect(page.getByTestId('instrument-price')).toHaveText('₹150.00');
  await expect(page.getByTestId('trade-row').first()).toContainText('Imported');
});

test('add an instrument, invest from its page, edit the price, record a split', async ({
  page,
}) => {
  await addAccount(page, {
    name: 'Portfolio Bank',
    type: 'Bank',
    currency: 'INR',
    opening: '50000',
  });

  await page.goto('/investments');
  // The empty list offers a second one once it has loaded; the page's own comes first.
  await page.getByRole('button', { name: 'Add instrument' }).first().click();
  const instrumentDialog = page.getByRole('dialog', { name: 'Add instrument' });
  await page.getByLabel('Name').fill('Delta Power');
  await page.getByLabel('NSE symbol').fill('delta');
  await page.getByLabel('Sector', { exact: true }).selectOption('Power');
  await page.getByLabel('Held on (platform)').fill('Broker');
  await instrumentDialog.getByRole('button', { name: 'Add instrument' }).click();
  await expectToast(page, 'Delta Power added');
  await expect(page.getByRole('heading', { level: 1, name: 'Delta Power' })).toBeVisible();
  await expect(page.getByText('NSE: DELTA')).toBeVisible();

  // Invest: the form opens with the holding chosen, and comes back here.
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await expect(page.getByLabel('Holding')).toHaveValue(/.+/);
  await expect(page.getByLabel('Holding').locator('option:checked')).toHaveText(
    'Delta Power · Broker',
  );
  await page.getByLabel('Amount', { exact: true }).fill('1000');
  await page.getByLabel('Shares').fill('10');
  await selectAccount(page, 'Paid from', 'Portfolio Bank');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');
  await expect(page.getByRole('heading', { level: 1, name: 'Delta Power' })).toBeVisible();
  await expect(page.getByTestId('instrument-quantity')).toHaveText('10');
  await expect(page.getByTestId('instrument-average')).toHaveText('₹100.00');
  await expect(page.getByTestId('trade-row').first()).toContainText('Transaction');

  // A manual price values the holding.
  await page.getByRole('button', { name: 'Edit price' }).click();
  await page.getByLabel('Price (INR)').fill('120');
  await page.getByRole('button', { name: 'Save price' }).click();
  await expectToast(page, 'Price saved');
  await expect(page.getByTestId('instrument-price')).toHaveText('₹120.00');
  await expect(page.getByTestId('instrument-summary')).toContainText('₹1,200');

  // A 1 → 2 split doubles the shares and halves the average; the cost stays.
  await page.getByRole('button', { name: 'Add trade' }).click();
  await page.getByRole('radio', { name: 'Split' }).click();
  await page.getByLabel('Ex-date').fill(tomorrow());
  await page.getByLabel('From').fill('1');
  await page.getByLabel('To', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Add split' }).click();
  await expectToast(page, 'Split added');
  await expect(page.getByTestId('instrument-quantity')).toHaveText('20');
  await expect(page.getByTestId('instrument-average')).toHaveText('₹50.00');
  await expect(page.getByTestId('instrument-summary')).toContainText('₹2,400');
  const split = page.getByTestId('trade-row').filter({ hasText: 'Split 1 → 2' });
  await expect(split).toContainText('Added here');
  await expect(split).toContainText('+10');

  // It is still held, so it can't be archived yet.
  await expect(page.getByRole('button', { name: 'Archive' })).toBeDisabled();
});

test('a pending fund buy’s units are entered on the fund’s page', async ({ page }) => {
  await openHolding(page, 'Fund One');
  await expect(page.getByTestId('instrument-quantity')).toHaveText('100.5');
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await page.getByLabel('Amount', { exact: true }).fill('2000');
  await selectAccount(page, 'Paid from', 'Portfolio Bank');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');

  await expect(page.getByTestId('instrument-quantity')).toContainText('+ 1 pending');
  const pending = page.getByTestId('trade-row').filter({ hasText: 'units pending' });
  await pending.getByLabel('Units allotted').fill('80');
  await pending.getByRole('button', { name: 'Enter units' }).click();
  await expectToast(page, 'Units saved');
  await expect(page.getByTestId('instrument-quantity')).toHaveText('180.5');
});

test('Net worth links to Investments; the phone layout fits; the CSV names the holding', async ({
  page,
}) => {
  // Net worth's Stocks row opens Investments at its type (UX_PLAN U11.3).
  await page.goto('/net-worth');
  await expect(page.getByTestId('nw-class-stocks')).toContainText('Invested');
  await page.getByTestId('nw-class-stocks').getByRole('link').click();
  await expect(page).toHaveURL(/\/investments\?type=equity$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/investments');
  await expect(page.getByTestId('holding-row').filter({ hasText: 'Gamma Foods' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByTestId('holding-row').filter({ hasText: 'Delta Power' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.goto('/transactions');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  const csv = readFileSync((await file.path())!, 'utf8');
  expect(csv).toContain(',Labels,Instrument,Platform,Quantity,Charges,Source,');
  expect(csv).toMatch(/,Delta Power,Broker,10,,manual,/);
});
