/**
 * UX_PLAN U12 (SPEC §6.6 "The page", v0.42): the Investments page's segments, sorting on the Mac's
 * table and in the phone's sort sheet, a stale price flagged on its row and counted, a holding
 * without a price valued at cost; since month-end unchanged by a buy at the current price; the
 * holding page's month-end prices and realised P&L for the financial year. Runs after 11–16 (the synthetic portfolio, the fixture prices
 * and last month's stored month-end prices); every expectation is read from `GET /api/portfolio`,
 * so the order of earlier specs' instruments doesn't matter. The instruments made here keep
 * unique names for later specs.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { expectToast, selectAccount } from './helpers';

test.describe.configure({ mode: 'serial' });

interface ApiHolding {
  instrumentId: string;
  type: 'equity' | 'mf';
  name: string;
  archived: boolean;
  priceBasis: 'current' | 'month_end' | 'cost';
  price: number | null;
  sinceMonthEnd: number | null;
  realizedFy: number | null;
  position: { quantity: number; pendingBuys: number };
  valuation: {
    invested: number;
    currentValue: number;
    unrealizedPnl: number | null;
    growthBp: number | null;
  };
}
interface ApiTotals {
  currentValue: number;
  estimated: number;
  realizedFy: number | null;
}
interface ApiPortfolio {
  monthEnd: { month: string; date: string } | null;
  holdings: ApiHolding[];
  totals: { all: ApiTotals; equity: ApiTotals; mf: ApiTotals };
}

async function portfolio(request: APIRequestContext): Promise<ApiPortfolio> {
  return (await (await request.get('/api/portfolio')).json()) as ApiPortfolio;
}

/** Whole rupees in Indian grouping, as the page's totals show them (D2). */
const rupees = (minor: number) => `₹${Math.round(minor / 100).toLocaleString('en-IN')}`;

/** The rows the page lists for a type: held (units or pending buys), not archived. */
const listed = (p: ApiPortfolio, type: 'equity' | 'mf') =>
  p.holdings.filter(
    (h) =>
      h.type === type && !h.archived && (h.position.quantity > 0 || h.position.pendingBuys > 0),
  );

/** The page's sort: unknown figures last both ways, ties by name. */
function sortedNames(
  rows: ApiHolding[],
  value: (h: ApiHolding) => number | null,
  dir: 'asc' | 'desc',
): string[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows]
    .sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va === null || vb === null) {
        if (va === vb) return a.name.localeCompare(b.name);
        return va === null ? 1 : -1;
      }
      return (va - vb) * sign || a.name.localeCompare(b.name);
    })
    .map((h) => h.name);
}

const tableNames = (page: Page) =>
  page.getByTestId('holding-table-row').getByRole('link').allTextContents();

/** A local date `days` before today, YYYY-MM-DD. */
function daysAgo(days: number): string {
  const d = new Date();
  const then = new Date(d.getFullYear(), d.getMonth(), d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${then.getFullYear()}-${pad(then.getMonth() + 1)}-${pad(then.getDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "12 Dec", with the year when it isn't this year's (the page's `dayMonth`). */
function dayMonth(date: string): string {
  const label = `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
  return date.slice(0, 4) === String(new Date().getFullYear())
    ? label
    : `${label} ${date.slice(0, 4)}`;
}

/** A stock with an opening position (and optionally a current price) made through the API. */
async function stock(
  request: APIRequestContext,
  data: { name: string; symbol: string; sector: string },
  opening: { date: string; quantity: number; price: number },
  price: { date: string; price: number } | null,
) {
  const res = await request.post('/api/instruments', {
    data: { type: 'equity', platform: 'Broker', ...data },
  });
  expect(res.status(), await res.text()).toBe(201);
  const detail = (await res.json()) as {
    instrument: { id: string };
    folioNumbers: Record<string, string | null>;
  };
  const folioId = Object.keys(detail.folioNumbers)[0];
  const opened = await request.post('/api/trades', {
    data: { kind: 'opening', folioId, ...opening },
  });
  expect(opened.status(), await opened.text()).toBe(201);
  if (price) {
    const priced = await request.put(`/api/instruments/${detail.instrument.id}/price`, {
      data: price,
    });
    expect(priced.ok(), await priced.text()).toBe(true);
  }
}

test('the segments filter the table and the figures, and survive a reload', async ({ page }) => {
  const api = await portfolio(page.request);
  await page.goto('/investments');
  const show = page.getByRole('radiogroup', { name: 'Show' });
  await show.getByRole('radio', { name: 'Mutual funds' }).click();
  await expect(page).toHaveURL(/\/investments\?type=mf$/);

  const funds = listed(api, 'mf').map((h) => h.name);
  expect(funds.length).toBeGreaterThan(0);
  await expect(page.getByTestId('holding-table-row')).toHaveCount(funds.length);
  expect((await tableNames(page)).sort()).toEqual([...funds].sort());
  await expect(page.getByTestId('portfolio-total')).toContainText(
    rupees(api.totals.mf.currentValue),
  );
  // Only the funds' allocation.
  await expect(page.getByTestId('allocation-fund-category')).toBeVisible();
  await expect(page.getByTestId('allocation-sector')).toHaveCount(0);

  await page.reload();
  await expect(show.getByRole('radio', { name: 'Mutual funds' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByTestId('holding-table-row')).toHaveCount(funds.length);

  await show.getByRole('radio', { name: 'All' }).click();
  await expect(page).toHaveURL(/\/investments$/);
  await expect(page.getByTestId('portfolio-total')).toContainText(
    rupees(api.totals.all.currentValue),
  );
  await expect(page.getByTestId('holding-table-row')).toHaveCount(
    listed(api, 'equity').length + funds.length,
  );
});

test('a fund leads with its fund house’s logo, or initials; stocks have none', async ({ page }) => {
  // One fund renamed in the response only, so the database keeps its names for later specs.
  let renamed = '';
  await page.route('**/api/portfolio', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as ApiPortfolio;
    renamed = listed(body, 'mf')[0]!.instrumentId;
    for (const h of body.holdings) {
      if (h.instrumentId === renamed) h.name = 'Axis Example Fund';
      else if (h.type === 'mf') h.name = 'Nowhere Gilt Fund';
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/investments?type=mf');
  const rows = page.getByTestId('holding-table-row');
  const known = rows.filter({ hasText: 'Axis Example Fund' }).getByTestId('institution-logo');
  await expect(known).toHaveAttribute('data-institution', 'axis');
  await expect(known).toHaveAttribute('data-look', 'logo');
  await page.getByRole('radio', { name: 'Stocks' }).click();
  await expect(rows.first()).toBeVisible();
  await expect(rows.getByTestId('institution-logo')).toHaveCount(0);

  // The holding's own page, with its real name: initials.
  await page.goto(`/investments/${renamed}`);
  await expect(page.getByRole('main').getByTestId('institution-logo')).toHaveAttribute(
    'data-look',
    'monogram',
  );
});

test('the Mac’s table sorts by its headers; the totals row matches the header', async ({
  page,
}) => {
  const api = await portfolio(page.request);
  const stocks = listed(api, 'equity');
  await page.goto('/investments?type=equity');
  await expect(page.getByTestId('holding-table-row')).toHaveCount(stocks.length);

  // Value, biggest first, by default.
  expect(await tableNames(page)).toEqual(
    sortedNames(stocks, (h) => h.valuation.currentValue, 'desc'),
  );

  const pnl = page.getByRole('columnheader', { name: 'P&L', exact: true });
  await pnl.getByRole('button').click();
  await expect(page).toHaveURL(/sort=pnl(&|$)/);
  await expect(pnl).toHaveAttribute('aria-sort', 'descending');
  expect(await tableNames(page)).toEqual(
    sortedNames(stocks, (h) => h.valuation.unrealizedPnl, 'desc'),
  );
  await pnl.getByRole('button').click();
  await expect(pnl).toHaveAttribute('aria-sort', 'ascending');
  expect(await tableNames(page)).toEqual(
    sortedNames(stocks, (h) => h.valuation.unrealizedPnl, 'asc'),
  );

  const value = page.getByRole('columnheader', { name: 'Value', exact: true });
  await value.getByRole('button').click();
  await expect(value).toHaveAttribute('aria-sort', 'descending');
  await expect(pnl).not.toHaveAttribute('aria-sort', /.+/);
  await expect(page).toHaveURL(/\/investments\?type=equity$/);

  // The totals row and the header show the same current value.
  const total = rupees(api.totals.equity.currentValue);
  await expect(page.getByTestId('holdings-total-value')).toContainText(total);
  await expect(page.getByTestId('portfolio-total')).toContainText(total);
});

test('the phone sorts through the sort sheet and fits the screen', async ({ page }) => {
  const api = await portfolio(page.request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/investments?type=equity');
  await page.getByRole('button', { name: 'Sort: Value' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sort holdings' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'P&L %', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/sort=pnl_pct/);
  await expect(page.getByRole('button', { name: 'Sort: P&L %' })).toBeVisible();

  const first = sortedNames(listed(api, 'equity'), (h) => h.valuation.growthBp, 'desc')[0]!;
  await expect(page.getByTestId('holding-row').first()).toContainText(first);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  // The realised figure opens its sheet: the financial year, the calendar year, all time.
  await page.getByTestId('realised-fy').click();
  const realised = page.getByRole('dialog', { name: 'Realised P&L' });
  await expect(realised).toContainText('This financial year (FY ');
  await expect(realised).toContainText('All time');
  await page.keyboard.press('Escape');
  await expect(realised).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('a stale price is flagged and counted; a holding without a price counts at cost', async ({
  page,
}) => {
  const priceDate = daysAgo(10);
  await stock(
    page.request,
    { name: 'Stale Metals', symbol: 'STALEMET', sector: 'Metals' },
    { date: daysAgo(40), quantity: 10_000, price: 100_0000 },
    { date: priceDate, price: 110_0000 },
  );
  await page.goto('/investments?type=equity');
  const stale = page
    .getByTestId('holdings-table')
    .getByRole('row')
    .filter({ hasText: 'Stale Metals' });
  await expect(stale).toContainText('⚠');
  await expect(stale).toContainText(`stale price, ${dayMonth(priceDate)}`);
  await expect(stale).toContainText('STALEMET · Metals · Broker');
  await expect(page.getByTestId('stale-prices')).toContainText(/\d+ prices? stale/);
  // The count sorts the list by price date, oldest first.
  await page.getByTestId('stale-prices').click();
  await expect(page).toHaveURL(/sort=price_date/);

  // 5 shares at ₹300 and no price: valued at cost, labelled, counted.
  await stock(
    page.request,
    { name: 'Costly Labs', symbol: 'COSTLYLAB', sector: 'Pharma' },
    { date: daysAgo(5), quantity: 5_000, price: 300_0000 },
    null,
  );
  const api = await portfolio(page.request);
  const costly = api.holdings.find((h) => h.name === 'Costly Labs')!;
  expect(costly.priceBasis).toBe('cost');
  expect(costly.valuation.currentValue).toBe(1_500_00);
  expect(costly.valuation.currentValue).toBe(costly.valuation.invested);

  await page.goto('/investments');
  const row = page
    .getByTestId('holdings-table')
    .getByRole('row')
    .filter({ hasText: 'Costly Labs' });
  await expect(row.getByTestId('price-flag')).toHaveText('at cost');
  await expect(row).toContainText('₹1,500');
  await expect(page.getByTestId('estimated-count')).toContainText(
    `${api.totals.all.estimated} holding`,
  );
  await expect(page.getByTestId('portfolio-notes')).toContainText('Costly Labs (at cost)');
  await expect(page.getByTestId('portfolio-total')).toContainText(
    rupees(api.totals.all.currentValue),
  );

  // Net worth counts it at its estimate and says so.
  await page.goto('/net-worth');
  await expect(page.getByTestId('net-worth-notes')).toContainText('valued at an estimate');
});

const holding = (p: ApiPortfolio, name: string) => p.holdings.find((h) => h.name === name)!;

/** Rupees and paise as typed into the form, e.g. "1000.00". */
const typed = (minor: number) => (minor / 100).toFixed(2);

/** Exact rupees in Indian grouping, as the holding page shows them ("₹1,234.50"). */
const exact = (minor: number) =>
  `₹${(Math.abs(minor) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function openHolding(page: Page, name: string) {
  await page.goto('/investments');
  await page.getByTestId('holdings-table').getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('a buy at the current price leaves since month-end as it was; invested grows by it', async ({
  page,
}) => {
  const before = await portfolio(page.request);
  expect(before.monthEnd, 'last month has stored month-end prices (16-month-prices)').not.toBe(
    null,
  );
  const alpha = holding(before, 'Alpha Mills');
  expect(alpha.price).not.toBeNull();
  expect(alpha.sinceMonthEnd).not.toBeNull();
  // 5 shares at the current price (× 10⁴), in paise.
  const amount = (5 * alpha.price!) / 100;
  expect(Number.isInteger(amount)).toBe(true);

  await page.goto('/investments?type=equity');
  const row = page.getByTestId('holding-table-row').filter({ hasText: 'Alpha Mills' });
  const since = (await row.getByTestId('holding-since').textContent())!;
  // The Mac's figures name the reference month-end.
  await expect(page.getByTestId('portfolio-total')).toContainText(
    `Since ${dayMonth(before.monthEnd!.date)}`,
  );

  await openHolding(page, 'Alpha Mills');
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await page.getByLabel('Amount', { exact: true }).fill(typed(amount));
  await page.getByLabel('Shares').fill('5');
  await selectAccount(page, 'Paid from', 'Broker Bank');
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');
  await expect(page.getByRole('heading', { level: 1, name: 'Alpha Mills' })).toBeVisible();

  const after = holding(await portfolio(page.request), 'Alpha Mills');
  expect(after.valuation.invested - alpha.valuation.invested).toBe(amount);
  expect(after.sinceMonthEnd).toBe(alpha.sinceMonthEnd);
  await page.goto('/investments?type=equity');
  await expect(
    page
      .getByTestId('holding-table-row')
      .filter({ hasText: 'Alpha Mills' })
      .getByTestId('holding-since'),
  ).toHaveText(since);
});

test('the holding page: month-end prices, and a sale’s realised P&L for the financial year', async ({
  page,
}) => {
  // Gamma Foods' price for last month was entered by hand in 16-month-prices.
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const lastLabel = last.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  await openHolding(page, 'Gamma Foods');
  const prices = page.getByTestId('month-end-prices');
  await expect(prices).toBeVisible();
  const lastRow = prices.getByRole('listitem').filter({ hasText: lastLabel });
  await expect(lastRow).toContainText('₹210.00');
  await expect(lastRow).toContainText('entered by you');

  // Redeem 2 Alpha Mills shares at the current price: realised P&L for the FY.
  const before = await portfolio(page.request);
  const alpha = holding(before, 'Alpha Mills');
  await openHolding(page, 'Alpha Mills');
  await page.getByRole('link', { name: 'Redeem', exact: true }).click();
  await page.getByLabel('Amount', { exact: true }).fill(typed((2 * alpha.price!) / 100));
  await page.getByLabel('Shares').fill('2');
  await selectAccount(page, 'Received in', 'Broker Bank');
  await page.getByRole('button', { name: 'Add redemption' }).click();
  await expectToast(page, 'Added');
  await expect(page.getByRole('heading', { level: 1, name: 'Alpha Mills' })).toBeVisible();

  const after = await portfolio(page.request);
  const sold = holding(after, 'Alpha Mills');
  const realised = sold.realizedFy! - (alpha.realizedFy ?? 0);
  expect(realised).not.toBe(0);
  await expect(page.getByTestId('instrument-realised-fy')).toContainText(exact(sold.realizedFy!));
  // The header's Realised this FY grew by the same amount.
  expect(after.totals.all.realizedFy! - before.totals.all.realizedFy!).toBe(realised);
  await page.goto('/investments');
  await expect(page.getByTestId('realised-fy')).toContainText(
    `₹${Math.round(Math.abs(after.totals.all.realizedFy!) / 100).toLocaleString('en-IN')}`,
  );
});

test('the holding page fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/investments');
  await page.getByTestId('holding-row').filter({ hasText: 'Gamma Foods' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gamma Foods' })).toBeVisible();
  await expect(page.getByTestId('instrument-summary')).toBeVisible();
  await expect(page.getByTestId('month-end-prices')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1280, height: 720 });
});
