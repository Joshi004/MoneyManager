/**
 * Stats (SPEC §6.9; Phase 6 Reports, rebuilt in UX_PLAN U13) and exports (§6.10). Uses the
 * synthetic history import (scripts/import/fixtures, months in 2019; re-running it is
 * idempotent), so the periods here are custom ones in 2019. All figures are synthetic (R10).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  bridgeValue,
  filterBy,
  filterChip,
  homeSpending,
  openStatsMonth,
  statsPeriod,
  statsSelection,
  type BridgeRow,
} from './helpers';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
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
  await expect(page.getByRole('radio', { name: '12M' })).toBeChecked();
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  const custom = page.getByRole('dialog', { name: 'Custom period' });
  await custom.getByLabel('From month').fill('2019-01');
  await custom.getByLabel('To month').fill('2019-06');
  await custom.getByRole('button', { name: 'Show' }).click();
  await expect(custom).toBeHidden();
  await expect(page).toHaveURL(/period=custom&from=2019-01&to=2019-06/);
  await expect(page.getByTestId('report-period')).toHaveText(/Jan 2019 – Jun 2019/);
  // Custom is set: no preset is checked, and the chip reads the months.
  await expect(
    page.getByRole('radiogroup', { name: 'Period' }).getByRole('radio', { checked: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Jan 2019 – Jun 2019' })).toBeVisible();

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
  const first = page.getByTestId('category-breakdown').getByRole('button').first();
  // February: Groceries 1,900 is the largest (Food 1,100, Gifts & donations 1,000, Other 800).
  await expect(first).toContainText('Groceries');
  await expect(first).toContainText('₹1,900');
  await first.click();
  await expect(page).toHaveURL(/cat=/);
  await expect(page.getByRole('region', { name: 'Groceries', exact: true })).toBeVisible();
  await statsSelection(page).getByRole('link', { name: 'View transactions' }).click();
  await expect(page).toHaveURL(/from=2019-02-01&to=2019-02-28&kind=spending&categoryId=/);
  await expect(page.getByTestId('range-chip')).toContainText('1 Feb 2019 – 28 Feb 2019');
  await expect(page.getByText('1 transaction', { exact: true })).toBeVisible();
  await expect(page.getByText('Weekly shop')).toBeVisible();
  // Clearing the range goes back to the month picker.
  await page.getByRole('button', { name: 'Back to months' }).click();
  await expect(page.getByTestId('range-chip')).toBeHidden();
});

test('a bar opens its month: its sheet links to the spending', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const card = page.getByTestId('chart-income-spending');
  const bars = card.locator('.recharts-bar-rectangle');
  await expect(bars.first()).toBeVisible();
  // January is imported: totals only, so no link to its (empty) income list.
  await bars.first().click();
  await expect(page).toHaveURL(/month=2019-01/);
  await expect(statsSelection(page)).toContainText('Jan 2019');
  await expect(statsSelection(page)).toContainText('Imported · totals only');
  await expect(statsSelection(page).getByRole('link', { name: 'View income' })).toHaveCount(0);
  await expect(statsSelection(page).getByRole('link', { name: 'Open Jan 2019' })).toBeVisible();
  // Another bar replaces the month shown. (Bars: Jan–Jun income, then spending.)
  await bars.nth(1).click();
  await expect(statsSelection(page)).toContainText('Feb 2019');
  await expect(card.getByTestId('chart-readout')).toContainText('Feb 2019');
  await statsSelection(page).getByRole('link', { name: 'View transactions' }).click();
  await expect(page).toHaveURL(/from=2019-02-01&to=2019-02-28&kind=spending/);
});

test('a label lists its transactions; an account filter shows its balance', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const trip = page.getByTestId('label-list').getByRole('link', { name: /Island trip/ });
  await expect(trip).toContainText('₹2,160');
  await trip.click();
  await expect(page).toHaveURL(/label=/);
  await expect(page.getByText('2 transactions', { exact: true })).toBeVisible();

  await page.goto(PERIOD_2019);
  await filterBy(page, 'Account', 'Fixture Bank A');
  await expect(page).toHaveURL(/accountId=/);
  await expect(page.getByText(/hidden while a filter is set/)).toBeVisible();
  await expect(page.getByTestId('chart-income-spending')).toBeHidden();
  const balance = await chartTable(page, 'chart-balance');
  await expect(row(balance, 'Jan 2019')).toContainText('₹1,20,000');
  await expect(row(balance, 'Feb 2019')).toContainText('₹1,10,000');
});

test('the AED view converts each month at its own month-end rate', async ({ page }) => {
  await page.goto(PERIOD_2019);
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: 'Currency: INR' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Currency' });
  await sheet.getByRole('button', { name: 'AED', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/currency=AED/);
  await expect(page.getByTestId('report-period')).toContainText('in AED');
  const table = await chartTable(page, 'chart-net-worth');
  // February's Total Cash 2,00,000 at the sheet's 22.5 → AED 8,888.89.
  await expect(row(table, /Feb 2019/)).toContainText('8,888.89');
});

test('money axes read in lakhs and crores, and the summary tiles in whole rupees', async ({
  page,
}) => {
  await page.goto(PERIOD_2019);
  // Net worth and Total Cash run between about ₹1L and ₹4L in 2019: round steps of ₹1L (not
  // ₹95K, ₹1.9L, ₹2.9L).
  const axis = page.getByTestId('chart-net-worth').getByRole('application').first();
  await expect(axis).toContainText(/₹1L\s*₹2L\s*₹3L\s*₹4L$/);
  await expect(page.getByTestId('report-totals')).not.toContainText(/₹[\d,]+\.\d/);
});

test('CSV exports: monthly summaries and a transactions range', async ({ page }) => {
  await page.goto(PERIOD_2019);
  const months = await download(page, async () => {
    await page.getByRole('button', { name: 'Stats options' }).click();
    await page.getByRole('menuitem', { name: 'Export monthly summaries (CSV)' }).click();
  });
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

test('key figures compare with the previous period', async ({ page }) => {
  await page.goto('/stats?period=custom&from=2019-02&to=2019-02');
  const totals = page.getByTestId('report-totals');
  // February's income 91,500 against January's 90,000: up 1.7 %.
  await expect(totals).toContainText('Income₹91,500');
  await expect(totals).toContainText('▲ up 1.7 % vs Jan 2019');
  await expect(totals).toContainText(/Spending₹4,500/);
});

test('a period switch keeps the filters', async ({ page }) => {
  await page.goto(PERIOD_2019);
  await filterBy(page, 'Category', 'Food');
  await expect(page).toHaveURL(/categoryId=/);
  await statsPeriod(page, '3M');
  await expect(page).toHaveURL(/period=3m/);
  await expect(page).toHaveURL(/categoryId=/);
  await expect(page).not.toHaveURL(/from=|to=/);
  await expect(page.getByRole('radio', { name: '3M' })).toBeChecked();
  await expect(filterChip(page, 'Category')).toHaveText('Category: Food');
});

test('an old /reports link opens the same view', async ({ page }) => {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
    parentId: string | null;
  }[];
  const food = categories.find((c) => c.name === 'Food' && c.parentId === null)!;
  await page.goto(`/reports?period=year&categoryId=${food.id}`);
  await expect(page).toHaveURL(new RegExp(`/stats\\?period=year&categoryId=${food.id}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  // The old "This year" is YTD.
  await expect(page.getByRole('radio', { name: 'YTD' })).toBeChecked();
  await expect(filterChip(page, 'Category')).toHaveText('Category: Food');
});

test('Back closes the month’s pane and keeps the page where it was', async ({ page }) => {
  await page.goto(PERIOD_2019);
  await openStatsMonth(page, 'chart-income-spending', /^Feb 2019/);
  await expect(page).toHaveURL(/month=2019-02/);
  await expect(page.getByRole('region', { name: 'Feb 2019', exact: true })).toBeVisible();
  const before = await page.evaluate(() => window.scrollY);
  await page.goBack();
  await expect(statsSelection(page)).toBeHidden();
  await expect(page).not.toHaveURL(/month=/);
  await expect(page).toHaveURL(/\/stats\?period=custom&from=2019-01&to=2019-06$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  const after = await page.evaluate(() => window.scrollY);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
});

test('the pane stays open while clicking through months; one Back closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(PERIOD_2019);
  await openStatsMonth(page, 'chart-income-spending', /^Jan 2019/);
  await expect(page.getByRole('region', { name: 'Jan 2019', exact: true })).toBeVisible();
  // The pane is in the page, not over it: the table stays clickable.
  await page
    .getByTestId('chart-income-spending')
    .getByTestId('chart-table')
    .getByRole('button', { name: /^Feb 2019/ })
    .click();
  await expect(page.getByRole('region', { name: 'Feb 2019', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/month=2019-02/);
  // Esc closes it too; Back here: the switch replaced the entry, so one Back closes the pane.
  await page.goBack();
  await expect(statsSelection(page)).toBeHidden();
  await expect(page).toHaveURL(/\/stats\?period=custom&from=2019-01&to=2019-06$/);
  await openStatsMonth(page, 'chart-income-spending', /^Apr 2019/);
  await expect(statsSelection(page)).toContainText('With Mar 2019 (combined)');
  await page.keyboard.press('Escape');
  await expect(statsSelection(page)).toBeHidden();
});

test('by keyboard: Tab passes the chart to its readout, Enter opens the month, Esc closes it', async ({
  page,
}) => {
  await page.goto(PERIOD_2019);
  const card = page.getByTestId('chart-income-spending');
  const chart = card.getByRole('application').first();
  const readout = card.getByTestId('chart-readout');
  await expect(readout).toContainText('Jun 2019');
  await card.getByRole('button', { name: 'Table', exact: true }).focus();
  // Tab on through the card; on the chart, its arrow keys move its own focus, then Tab leaves it.
  let passedChart = false;
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    if (await chart.evaluate((el) => el === document.activeElement)) {
      passedChart = true;
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
    }
    if (await readout.evaluate((el) => el === document.activeElement)) break;
  }
  expect(passedChart).toBe(true);
  await expect(readout).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/month=2019-0\d/);
  await expect(statsSelection(page)).toBeVisible();
  // The pane's Close is reachable too; Esc closes the pane from anywhere on the page.
  await expect(statsSelection(page).getByRole('button', { name: 'Close' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(statsSelection(page)).toBeHidden();
  await expect(page).not.toHaveURL(/month=/);
});

test('Where it went → a category → its sub-categories and merchants → a merchant → its transactions', async ({
  page,
}) => {
  // This month (the 2019 history has no merchants): a Food sub-category at a merchant, and Food
  // itself, on an account of its own.
  const today = new Date().toLocaleDateString('en-CA');
  const account = await page.request.post('/api/accounts', {
    data: {
      name: 'Stats drill',
      type: 'bank',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${today.slice(0, 7)}-01`,
    },
  });
  expect(account.ok()).toBe(true);
  const accountId = ((await account.json()) as { id: string }).id;
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
    parentId: string | null;
  }[];
  const food = categories.find((c) => c.name === 'Food' && c.parentId === null)!;
  const sub = categories.find((c) => c.parentId === food.id)!;
  for (const [categoryId, amount, merchant] of [
    [sub.id, 456_00, 'Fixture Bistro'],
    [food.id, 200_00, null],
  ] as const) {
    const created = await page.request.post('/api/transactions', {
      data: { type: 'expense', accountId, amount, categoryId, merchant, date: today },
    });
    expect(created.ok(), await created.text()).toBe(true);
  }

  await page.goto('/stats?period=1m');
  await page
    .getByTestId('category-breakdown')
    .getByRole('button', { name: /^Food\b/ })
    .click();
  await expect(page).toHaveURL(/cat=/);
  const sheet = statsSelection(page);
  await expect(sheet.getByTestId('category-subs')).toContainText(sub.name);
  await expect(sheet.getByTestId('category-subs')).toContainText('Food › Other');
  await sheet
    .getByTestId('category-merchants')
    .getByRole('button', { name: /Fixture Bistro/ })
    .click();
  await expect(page).toHaveURL(/merchant=Fixture/);
  // The path leads to the merchant, the sheet's title.
  const path = sheet.getByRole('navigation', { name: 'Drill path' });
  await expect(path).toContainText('Food');
  await expect(path).not.toContainText('Fixture Bistro');
  await expect(sheet.getByRole('heading', { name: 'Fixture Bistro', exact: true })).toBeVisible();
  await expect(sheet.getByTestId('merchant-figures')).toContainText('₹456');
  await sheet.getByRole('link', { name: 'View transactions' }).click();
  await expect(page).toHaveURL(/\/transactions\?.*merchant=Fixture/);
  await expect(page).toHaveURL(/categoryId=/);
  await expect(page.getByText('Fixture Bistro').first()).toBeVisible();
  // Back: the merchant's sheet again, where the drill left it.
  await page.goBack();
  await expect(statsSelection(page).getByTestId('merchant-figures')).toBeVisible();
  // A breadcrumb steps back to the category.
  await statsSelection(page)
    .getByRole('navigation', { name: 'Drill path' })
    .getByRole('button', { name: 'Food' })
    .click();
  await expect(page).not.toHaveURL(/merchant=/);
  await expect(statsSelection(page).getByTestId('category-subs')).toBeVisible();
});

test('Explain change opens the month’s waterfall; Back steps out a level at a time', async ({
  page,
}) => {
  await page.goto(PERIOD_2019);
  await openStatsMonth(page, 'chart-net-worth', /^Feb 2019/);
  const sheet = statsSelection(page);
  // An imported month: totals only, no link to an income list.
  await expect(sheet).toContainText('Imported · totals only');
  await expect(sheet.getByRole('link', { name: 'View income' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Explain change' }).click();
  await expect(page).toHaveURL(/month=2019-02&explain=1/);
  await expect(sheet.getByTestId('nw-bridge')).toBeVisible();
  for (const r of ['saved', 'market', 'unaccounted'] as const) {
    await expect(sheet.getByTestId(`nw-bridge-${r}`)).toBeVisible();
  }
  // Imported: the sheet holds currency moves inside Unaccounted.
  await expect(sheet.getByTestId('nw-bridge-currency')).toContainText('not available');
  // The parts add up: opening + parts (+ Other) = closing, within a rupee a row.
  const rows: BridgeRow[] = ['saved', 'market', 'unaccounted'];
  if ((await sheet.getByTestId('nw-bridge-other').count()) > 0) rows.push('other');
  let sum = (await bridgeValue(sheet, 'opening'))!;
  for (const r of rows) sum += (await bridgeValue(sheet, r)) ?? 0;
  expect(Math.abs(sum - (await bridgeValue(sheet, 'closing'))!)).toBeLessThanOrEqual(rows.length);

  await sheet.getByTestId('nw-bridge-saved').click();
  await expect(page).toHaveURL(/part=saved/);
  await expect(sheet.getByTestId('nw-part')).toBeVisible();
  await expect(sheet.getByRole('navigation', { name: 'Drill path' })).toContainText(
    'Net worth change',
  );
  await expect(sheet.getByRole('heading', { name: 'Saved', exact: true })).toBeVisible();

  await page.goBack();
  await expect(sheet.getByTestId('nw-bridge')).toBeVisible();
  await page.goBack();
  await expect(sheet.getByTestId('month-figures')).toBeVisible();
  await page.goBack();
  await expect(statsSelection(page)).toBeHidden();
  await expect(page).toHaveURL(/\/stats\?period=custom&from=2019-01&to=2019-06$/);
});

test('Where it went by month stacks the categories', async ({ page }) => {
  await page.goto(`${PERIOD_2019}&where=months`);
  await expect(page.getByRole('radio', { name: 'By month' })).toBeChecked();
  await expect(page.getByTestId('chart-category-trend')).toBeVisible();
  const table = await chartTable(page, 'card-where-it-went');
  await expect(table.getByRole('columnheader', { name: 'Groceries' })).toBeVisible();
  await expect(row(table, /Feb 2019/)).toContainText('₹1,900');
  // Every 2019 month here has spending from the import's transactions, so each sheet links to
  // them; a month without any has no View transactions (month-detail's rule, unit-checked).
  await page.getByRole('radio', { name: 'Ranked' }).click();
  await expect(page).not.toHaveURL(/where=/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Stats (was Reports) fits the screen and is reachable from More', async ({ page }) => {
    await page.goto('/more');
    await page.getByRole('link', { name: /^Stats/ }).click();
    await expect(page).toHaveURL(/\/stats$/);
    await page.getByRole('radio', { name: 'All' }).click();
    await expect(page).toHaveURL(/period=all/);
    await expect(page.getByTestId('chart-net-worth')).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
  });
});

test.describe('on a phone, by touch', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true });

  test('a tapped bar opens its month’s sheet; Back returns to it, then closes it', async ({
    page,
  }) => {
    await page.goto('/more');
    await page.getByRole('link', { name: /^Stats/ }).click();
    await expect(page).toHaveURL(/\/stats$/);
    await page.goto(PERIOD_2019);
    const bars = page.getByTestId('chart-income-spending').locator('.recharts-bar-rectangle');
    await expect(bars.first()).toBeVisible();
    await bars.first().tap();
    const sheet = page.getByRole('dialog', { name: 'Jan 2019' });
    await expect(sheet).toBeVisible();
    // The links come right under the figures, within the sheet's half height.
    await sheet.getByRole('link', { name: 'View transactions' }).tap();
    await expect(page).toHaveURL(/\/transactions\?from=2019-01-01/);
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Jan 2019' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Jan 2019' })).toBeHidden();
    await expect(page).toHaveURL(/\/stats\?period=custom&from=2019-01&to=2019-06$/);
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
  });
});
