/**
 * Phase 6: Reports and trends (SPEC §6.9) and exports (§6.10). Uses the synthetic history import
 * (scripts/import/fixtures, months in 2019; re-running it is idempotent), so the periods here
 * are custom ones in 2019. All figures are synthetic (R10).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { homeSpending } from './helpers';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  execFileSync(
    'pnpm',
    [
      'import:history',
      '--persist-to',
      join('apps', 'api', '.wrangler', 'e2e-state'),
      '--config',
      join('scripts', 'import', 'fixtures', 'import-config.json'),
      '--out',
      mkdtempSync(join(tmpdir(), 'mm-e2e-import-')),
    ],
    { cwd: process.cwd(), stdio: 'pipe', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } },
  );
});

// The fixture's months: January and February 2019, April (with March, skipped by the sheet) and
// June (with May, a placeholder row).
const PERIOD_2019 = '/stats?period=custom&from=2019-01&to=2019-06';

/** Open a chart's Table view and return the table. */
async function chartTable(page: Page, testId: string): Promise<Locator> {
  const card = page.getByTestId(testId);
  await card.getByRole('button', { name: 'Table' }).click();
  return card.getByTestId('chart-table');
}

const row = (table: Locator, name: string | RegExp) =>
  table.getByRole('row').filter({ has: table.page().getByRole('rowheader', { name }) });

/** Read a downloaded file started by `click`. */
async function download(page: Page, click: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: file.suggestedFilename(), text: readFileSync((await file.path())!, 'utf8') };
}

/** A minimal CSV reader for the tests (RFC 4180 quotes, CRLF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && body[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else cell += ch;
  }
  return rows;
}

test('the period selector and the imported months’ figures, a combined month folded in', async ({
  page,
}) => {
  await page.goto('/stats');
  await expect(page.getByLabel('Period')).toHaveValue('12m');
  await page.getByLabel('Period').selectOption('custom');
  await page.getByLabel('From month').fill('2019-01');
  await page.getByLabel('To month').fill('2019-06');
  await expect(page).toHaveURL(/period=custom/);
  await expect(page.getByTestId('report-period')).toHaveText(/Jan 2019 – Jun 2019/);

  const table = await chartTable(page, 'chart-income-spending');
  // January: Fixed Income 90,000; spending = Counted Expense 10,500. February: 91,500 income,
  // spending = Counted 3,500 + Extracted 1,000.
  await expect(row(table, /Jan 2019 · imported/)).toContainText('₹90,000');
  await expect(row(table, /Jan 2019 · imported/)).toContainText('₹10,500');
  await expect(row(table, /Feb 2019 · imported/)).toContainText('₹91,500');
  await expect(row(table, /Feb 2019 · imported/)).toContainText('₹4,500');
  // March was skipped: its spending counts in April (Counted Expense 2,800).
  await expect(row(table, /Apr 2019 · imported/)).toContainText('₹2,800');
  await expect(page.getByText('Mar 2019 is combined with Apr 2019')).toBeVisible();

  // The same figures as the imported month's own page.
  await page.goto('/months/2019-04');
  await expect(page.getByTestId('imported-unaccounted')).toBeVisible();
  const pageUnaccounted = (await page.getByTestId('imported-unaccounted').textContent())!;
  await page.goto(PERIOD_2019);
  const unaccounted = await chartTable(page, 'chart-unaccounted');
  const aprilUnexplained = row(unaccounted, /Apr 2019 · imported/)
    .getByRole('cell')
    .nth(1);
  await expect(aprilUnexplained).toHaveText(pageUnaccounted.match(/[-−]?₹[\d,.]+/)![0]!);
});

test('a live month in the chart table equals Home', async ({ page }) => {
  // A live expense this month (through the API, so this file also runs on its own).
  const today = new Date().toLocaleDateString('en-CA');
  const account = await page.request.post('/api/accounts', {
    data: {
      name: 'Reports live',
      type: 'bank',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${today.slice(0, 7)}-01`,
    },
  });
  expect(account.ok()).toBe(true);
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const created = await page.request.post('/api/transactions', {
    data: {
      type: 'expense',
      accountId: ((await account.json()) as { id: string }).id,
      amount: 123_45,
      categoryId: categories.find((c) => c.name === 'Food')!.id,
      date: today,
    },
  });
  expect(created.ok()).toBe(true);

  // Home's total (no limits yet in this run: the month's whole spending, U6).
  await page.goto('/');
  await expect(homeSpending(page)).toBeVisible();
  const spent = (await homeSpending(page).textContent())!.trim();
  await page.goto('/stats');
  const table = await chartTable(page, 'chart-income-spending');
  await expect(row(table, /so far/)).toContainText(spent);
});

test('the biggest category opens exactly its transactions', async ({ page }) => {
  await page.goto('/stats?period=custom&from=2019-02&to=2019-02');
  const first = page.getByTestId('category-breakdown').getByRole('link').first();
  // February: Groceries 1,900 is the largest (Food 1,100, Gifts & donations 1,000, Other 800).
  await expect(first).toContainText('Groceries');
  await expect(first).toContainText('₹1,900');
  await first.click();
  await expect(page).toHaveURL(/from=2019-02-01&to=2019-02-28&kind=spending&categoryId=/);
  await expect(page.getByTestId('range-chip')).toContainText('1 Feb 2019 – 28 Feb 2019');
  await expect(page.getByText('1 transaction', { exact: true })).toBeVisible();
  await expect(page.getByText('Weekly shop')).toBeVisible();
  // Clearing the range goes back to the month picker.
  await page.getByRole('button', { name: 'Back to months' }).click();
  await expect(page.getByTestId('range-chip')).toBeHidden();
});

test('a bar opens its month: the selection panel links to the spending', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const card = page.getByTestId('chart-income-spending');
  const bars = card.locator('.recharts-bar-rectangle');
  await expect(bars.first()).toBeVisible();
  await bars.first().click();
  const panel = card.getByTestId('selection-panel');
  await expect(panel).toContainText('Jan 2019');
  await panel.getByRole('link', { name: /Spending/ }).click();
  await expect(page).toHaveURL(/from=2019-01-01&to=2019-01-31&kind=spending/);
});

test('a label lists its transactions; an account filter shows its balance', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const trip = page.getByTestId('label-list').getByRole('link', { name: /Island trip/ });
  await expect(trip).toContainText('₹2,160');
  await trip.click();
  await expect(page).toHaveURL(/label=/);
  await expect(page.getByText('2 transactions', { exact: true })).toBeVisible();

  await page.goto(PERIOD_2019);
  await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Fixture Bank A' });
  await expect(page.getByText(/hidden while a filter is set/)).toBeVisible();
  await expect(page.getByTestId('chart-income-spending')).toBeHidden();
  const balance = await chartTable(page, 'chart-balance');
  await expect(row(balance, 'Jan 2019')).toContainText('₹1,20,000');
  await expect(row(balance, 'Feb 2019')).toContainText('₹1,10,000');
});

test('the AED view converts each month at its own month-end rate', async ({ page }) => {
  await page.goto(PERIOD_2019);
  await page.getByLabel('Currency').selectOption('AED');
  await expect(page.getByTestId('report-period')).toContainText('in AED');
  const table = await chartTable(page, 'chart-total-cash');
  // February's Total Cash 2,00,000 at the sheet's 22.5 → AED 8,888.89.
  await expect(row(table, /Feb 2019/)).toContainText('8,888.89');
});

test('money axes read in lakhs and crores, and the summary tiles in whole rupees', async ({
  page,
}) => {
  await page.goto(PERIOD_2019);
  // Total Cash peaks near ₹3,80,000 in 2019: round steps of ₹1L (not ₹95K, ₹1.9L, ₹2.9L).
  const axis = page
    .getByRole('region', { name: 'Total Cash and net worth' })
    .getByRole('application');
  await expect(axis).toContainText(/₹0\s*₹1L\s*₹2L\s*₹3L\s*₹4L/);
  await expect(page.getByTestId('report-totals')).not.toContainText(/₹[\d,]+\.\d/);
});

test('CSV exports: monthly summaries and a transactions range', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const months = await download(page, () =>
    page.getByRole('button', { name: /Monthly summaries/ }).click(),
  );
  expect(months.name).toBe('moneymanager-months-2019-01_2019-06.csv');
  expect(months.text.startsWith('\uFEFF')).toBe(true);
  const rows = parseCsv(months.text);
  expect(rows[0]!.slice(0, 6)).toEqual([
    'Month',
    'Kind',
    'Status',
    'Combined into',
    'Income',
    'Spending',
  ]);
  const jan = rows.find((r) => r[0] === '2019-01')!;
  expect(jan.slice(1, 6)).toEqual(['imported', 'locked', '', '90000.00', '10500.00']);
  expect(rows.find((r) => r[0] === '2019-03')![3]).toBe('2019-04');

  await page.goto('/transactions?from=2019-04-01&to=2019-04-30&kind=spending');
  await expect(page.getByTestId('range-chip')).toBeVisible();
  const txns = await download(page, () => page.getByRole('button', { name: 'Export CSV' }).click());
  expect(txns.name).toBe('moneymanager-transactions-2019-04-01_2019-04-30.csv');
  const t = parseCsv(txns.text);
  expect(t[0]![0]).toBe('Date');
  const cafe = t.find((r) => r[15] === 'Beach cafe')!;
  expect(cafe[0]).toBe('2019-04-02');
  expect(cafe[16]).toBe('Island trip');
  expect(cafe[10]).toBe('540.00');
  expect(t.every((r, i) => i === 0 || /^\d{4}-\d{2}-\d{2}$/.test(r[0]!))).toBe(true);
});

test('Download backup saves every table', async ({ page }) => {
  await page.goto('/more');
  await page
    .getByRole('main')
    .getByRole('link', { name: /Backup & export/ })
    .click();
  const backup = await download(page, () =>
    page.getByRole('button', { name: 'Download backup' }).click(),
  );
  expect(backup.name).toMatch(/^moneymanager-backup-\d{4}-\d{2}-\d{2}\.sql$/);
  expect(backup.text).toContain('PRAGMA defer_foreign_keys = TRUE;');
  for (const table of [
    'settings',
    'categories',
    'accounts',
    'transactions',
    'month_closes',
    'labels',
    'report_rates',
  ]) {
    expect(backup.text).toMatch(new RegExp(`^-- ${table}: \\d+ rows?$`, 'm'));
  }
  expect(backup.text).toContain('INSERT INTO "transactions"');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Stats (was Reports) fits the screen and is reachable from More', async ({ page }) => {
    await page.goto('/more');
    await page.getByRole('link', { name: /^Stats/ }).click();
    await expect(page).toHaveURL(/\/stats$/);
    await page.getByLabel('Period').selectOption('all');
    await expect(page.getByTestId('chart-total-cash')).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
  });
});
