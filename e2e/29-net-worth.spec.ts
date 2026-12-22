/**
 * UX_PLAN U11 (SPEC §6.6, §6.9, v0.41): the Net worth page's bridge, its drill, History with a
 * month's waterfall, the Mac's month table and the composition's links. Runs after 16, which
 * leaves last month (LAST) open with its snapshots and month-end prices; this spec locks the two
 * months before this one through the API (as the Close Month wizard would, at the expected
 * balances and the fixture's prices) and unlocks them again at the end, so the database is as it
 * found it. Synthetic data only.
 */
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import {
  bridgeValue,
  classValue,
  expectToast,
  netWorthFigure,
  openAccount,
  rupees,
  type BridgeRow,
} from './helpers';

test.describe.configure({ mode: 'serial' });

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const CURRENT = monthOf(now);
const lastDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const LAST = monthOf(lastDate);
const BEFORE = monthOf(new Date(now.getFullYear(), now.getMonth() - 2, 1));
const LAST_LABEL = lastDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const LAST_NAME = LAST_LABEL.split(' ')[0]!;
const LAST_SHORT = `${SHORT[lastDate.getMonth()]} ${lastDate.getFullYear()}`;
const TODAY = now.toLocaleDateString('en-CA');
const GOLD = 'NW Bridge Gold';

interface MonthDetail {
  status: 'open' | 'locked';
  canLock: boolean;
  lockBlockers: string[];
  tally: {
    missingSnapshots: string[];
    missingRates: string[];
    accounts: { accountId: string; expected: number }[];
  } | null;
}

/** Months this spec locked, unlocked again in afterAll. */
const locked: string[] = [];

/** Lock a month as the Close Month wizard would: prices, rates, the expected balances, lock. */
async function lockViaApi(request: APIRequestContext, month: string) {
  const get = async () => (await (await request.get(`/api/months/${month}`)).json()) as MonthDetail;
  let detail = await get();
  if (detail.status === 'locked') return;
  // Month-end prices from the fixture source (every stock ₹200, every fund ₹20).
  for (const type of ['equity', 'mf']) {
    for (let i = 0; i < 10; i++) {
      const res = await request.post(`/api/months/${month}/prices/fetch?type=${type}`);
      expect(res.status(), await res.text()).toBe(200);
      if (((await res.json()) as { remaining: number }).remaining === 0) break;
    }
  }
  detail = await get();
  if (detail.tally && detail.tally.missingRates.length > 0) {
    const res = await request.put(`/api/months/${month}/rates`, {
      // 1 unit = ₹22.50, scaled by 10¹⁰.
      data: {
        rates: detail.tally.missingRates.map((currency) => ({
          currency,
          closingRate: 225_000_000_000,
        })),
      },
    });
    expect(res.status(), await res.text()).toBe(200);
    detail = await get();
  }
  const missing = new Set(detail.tally?.missingSnapshots ?? []);
  if (missing.size > 0) {
    const balances = detail
      .tally!.accounts.filter((a) => missing.has(a.accountId))
      .map((a) => ({ accountId: a.accountId, balance: a.expected }));
    const res = await request.put(`/api/months/${month}/snapshots`, { data: { balances } });
    expect(res.status(), await res.text()).toBe(200);
  }
  const res = await request.post(`/api/months/${month}/lock`, { data: {} });
  expect(res.status(), await res.text()).toBe(200);
  locked.push(month);
}

test.afterAll(async ({ request }) => {
  for (const month of [...locked].reverse()) {
    const res = await request.post(`/api/months/${month}/unlock`, {
      data: { reason: 'E2E: back as 16 left it' },
    });
    expect(res.status(), await res.text()).toBe(200);
  }
});

/**
 * Every row of a waterfall (page or sheet), in whole rupees; absent rows are null. The waterfall
 * shows once both the month's tally and the stored month-ends have loaded (before that the card
 * is a skeleton or says the opening is missing), so wait for it before counting rows. Pair with
 * `netWorthFigure` (which loads the page without the cached data) to read the server's figures.
 */
async function bridge(scope: Page | Locator) {
  const waterfall = scope.getByTestId('nw-bridge');
  await expect(waterfall.getByTestId('nw-bridge-opening')).toBeVisible();
  await expect(waterfall.getByTestId('nw-bridge-closing')).toBeVisible();
  const out: Partial<Record<BridgeRow, number | null>> = {};
  for (const row of [
    'opening',
    'saved',
    'market',
    'currency',
    'unaccounted',
    'other',
    'closing',
  ] as const) {
    const present =
      (await scope.getByTestId('nw-bridge').getByTestId(`nw-bridge-${row}`).count()) > 0;
    out[row] = present ? await bridgeValue(scope, row) : null;
  }
  return out;
}

/** The parts add up from the opening to the closing (each row rounded to whole rupees). */
function expectAddsUp(b: Partial<Record<BridgeRow, number | null>>) {
  const parts = (['saved', 'market', 'currency', 'unaccounted', 'other'] as const).reduce(
    (sum, k) => sum + (b[k] ?? 0),
    0,
  );
  expect(b.opening).not.toBeNull();
  expect(b.closing).not.toBeNull();
  expect(Math.abs(b.opening! + parts - b.closing!)).toBeLessThanOrEqual(6);
}

test('last month not closed: Why it changed says so and links to its close', async ({ page }) => {
  await page.goto('/net-worth');
  const pending = page.getByTestId('nw-bridge-pending');
  await expect(pending).toContainText(`${LAST_LABEL} isn’t closed yet`);
  await expect(pending.getByRole('link', { name: `Close ${LAST_NAME}` })).toHaveAttribute(
    'href',
    `/months/${LAST}/close`,
  );
  await expect(page.getByTestId('nw-bridge')).toHaveCount(0);
});

test('closed, the bridge runs from last month-end to today and adds up', async ({
  page,
  request,
}) => {
  await lockViaApi(request, BEFORE);
  await lockViaApi(request, LAST);
  const total = await netWorthFigure(page);
  await expect(page.getByTestId('nw-bridge-sentence')).toBeVisible();
  const b = await bridge(page);
  expect(b.saved).not.toBeNull();
  expect(b.market).not.toBeNull();
  expect(b.currency).not.toBeNull();
  expect(b.unaccounted).not.toBeNull();
  expect(b.closing).toBe(total);
  await expect(page.getByTestId('nw-bridge-closing')).toContainText('Today');
  expectAddsUp(b);
});

test('a new other asset lands in Other changes; its Update value moves Market, not Saved', async ({
  page,
}) => {
  const nw0 = await netWorthFigure(page);
  const before = await bridge(page);
  const res = await page.request.post('/api/accounts', {
    data: {
      name: GOLD,
      type: 'other',
      currency: 'INR',
      openingBalance: 40_000_00,
      openingDate: TODAY,
    },
  });
  expect(res.status()).toBe(201);

  const nw1 = await netWorthFigure(page);
  const added = await bridge(page);
  const other1 = await classValue(page, 'other');
  expect(nw1).toBe(nw0 + 40_000);
  expect(added.saved).toBe(before.saved);
  expect(Math.abs(added.market! - before.market!)).toBeLessThanOrEqual(1);
  expect(Math.abs((added.other ?? 0) - (before.other ?? 0) - 40_000)).toBeLessThanOrEqual(1);
  expectAddsUp(added);

  // Gold is worth ₹5,000 more (U10's account page): a value change, so Market moves.
  await openAccount(page, GOLD);
  await page.getByTestId('account-actions').getByRole('button', { name: 'Update value' }).click();
  const dialog = page.getByRole('dialog', { name: `Update value: ${GOLD}` });
  await dialog.getByLabel('Balance').fill('45000');
  await dialog.getByLabel('Reason').fill('Gold rate today');
  await dialog.getByRole('button', { name: 'Update value' }).click();
  await expectToast(page, `${GOLD} updated`);

  const nw2 = await netWorthFigure(page);
  const moved = await bridge(page);
  expect(nw2).toBe(nw1 + 5_000);
  expect(await classValue(page, 'other')).toBe(other1 + 5_000);
  expect(moved.saved).toBe(added.saved);
  expect(Math.abs(moved.market! - added.market! - 5_000)).toBeLessThanOrEqual(1);
  expect(Math.abs((moved.other ?? 0) - (added.other ?? 0))).toBeLessThanOrEqual(1);
  expectAddsUp(moved);
});

test('a bar opens its part; the drill leads to the transactions and Back comes home', async ({
  page,
}) => {
  await page.goto('/net-worth');
  await page.getByTestId('nw-bridge').getByTestId('nw-bridge-saved').click();
  const sheet = page.getByRole('dialog', { name: 'Saved' });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/[?&]part=saved/);
  await expect(sheet.getByTestId('nw-part')).toContainText('Income');
  await expect(sheet.getByTestId('nw-part')).toContainText('Spending');
  await sheet.getByRole('button', { name: 'View transactions' }).click();
  await expect(page).toHaveURL(new RegExp(`/transactions\\?month=${CURRENT}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/net-worth$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('History: a month from the table opens its waterfall, a bar its part, Back closes it', async ({
  page,
}) => {
  await page.goto('/net-worth');
  const history = page.getByTestId('nw-history');
  await expect(history.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(history.getByTestId('nw-history-readout')).toContainText('so far');
  await history.getByRole('button', { name: 'Table' }).click();
  await history.getByRole('button', { name: LAST_SHORT, exact: true }).click();

  const sheet = page.getByRole('dialog', { name: LAST_LABEL });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]month=${LAST}`));
  const b = await bridge(sheet);
  expectAddsUp(b);
  await expect(sheet.getByTestId('nw-bridge-closing')).toContainText(
    `${new Date(now.getFullYear(), now.getMonth(), 0).getDate()} ${SHORT[lastDate.getMonth()]}`,
  );

  // A bar replaces the waterfall with its part; the chevron goes back to the month.
  await sheet.getByTestId('nw-bridge').getByTestId('nw-bridge-market').click();
  const part = page.getByRole('dialog', { name: 'Market' });
  await expect(part.getByTestId('nw-part')).toBeVisible();
  await expect(page).toHaveURL(/[?&]part=market/);
  await part.getByRole('button', { name: LAST_LABEL }).click();
  await expect(sheet.getByTestId('nw-bridge')).toBeVisible();

  // Back closes the sheet and stays on Net worth.
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/net-worth$/);
});

test('an imported month: Currency is not available; 1Y keeps 2019 out of the table', async ({
  page,
}) => {
  // An imported month whose opening month-end is stored too (from the synthetic 2019 sheet).
  const items = (await (await page.request.get('/api/months')).json()) as {
    month: string;
    kind: string;
    combinedInto: string | null;
    headline: unknown;
  }[];
  const byMonth = new Map(items.map((i) => [i.month, i]));
  const opening = (m: string) => {
    let [y, mo] = m.split('-').map(Number) as [number, number];
    for (;;) {
      mo -= 1;
      if (mo === 0) [y, mo] = [y - 1, 12];
      const prev = `${y}-${pad(mo)}`;
      if (byMonth.get(prev)?.combinedInto !== m) return prev;
    }
  };
  const imported = items.find(
    (i) => i.kind === 'snapshot_only' && i.headline && byMonth.get(opening(i.month))?.headline,
  );
  expect(imported, 'an imported month with a stored opening').toBeTruthy();

  await page.goto(`/net-worth?month=${imported!.month}`);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Imported from your sheet')).toBeVisible();
  await expect(sheet.getByTestId('nw-bridge-currency')).toContainText('not available');
  expect(await bridgeValue(sheet, 'currency')).toBeNull();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/net-worth$/);

  const table = page.getByTestId('nw-month-table');
  await expect(table.getByTestId(`nw-month-${imported!.month}`)).toHaveCount(1);
  await page
    .getByRole('radiogroup', { name: 'History range' })
    .getByRole('radio', { name: '1Y' })
    .click();
  await expect(page).toHaveURL(/[?&]range=1y/);
  await expect(table.getByTestId(`nw-month-${imported!.month}`)).toHaveCount(0);
  await expect(table.getByTestId(`nw-month-${LAST}`)).toHaveCount(1);

  // A month that isn't one closes itself.
  await page.goto('/net-worth?month=2099-01');
  await expect(page).toHaveURL(/\/net-worth$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the composition opens Investments by type and Accounts at the group', async ({ page }) => {
  await page.goto('/net-worth');
  await page.getByTestId('nw-class-stocks').click();
  await expect(page).toHaveURL(/\/investments\?type=equity$/);
  await page.goto('/net-worth');
  await page.getByTestId('nw-class-cash').click();
  await expect(page).toHaveURL(/\/accounts\?group=bank$/);
  await expect(page.getByTestId('account-group-bank').first()).toBeInViewport();
});

test.describe('the Mac', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the month table agrees with the waterfall it opens in the side panel', async ({ page }) => {
    await page.goto('/net-worth');
    const row = page.getByTestId('nw-month-table').getByTestId(`nw-month-${LAST}`);
    const cells = row.getByRole('cell');
    // Opening · Saved · Market · Currency · Unaccounted · Other · Closing.
    const saved = rupees(await cells.nth(1).textContent());
    const market = rupees(await cells.nth(2).textContent());
    const closing = rupees(await cells.nth(6).textContent());
    await row.getByRole('button', { name: LAST_SHORT }).click();
    const panel = page.getByRole('dialog', { name: LAST_LABEL });
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-panel', 'side');
    expect(await bridgeValue(panel, 'saved')).toBe(saved);
    expect(await bridgeValue(panel, 'market')).toBe(market);
    expect(await bridgeValue(panel, 'closing')).toBe(closing);
  });
});

test.describe('the phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });

  test('one column; a bar opens a sheet and Back closes it', async ({ page }) => {
    await page.goto('/net-worth');
    await expect(page.getByTestId('nw-month-table')).toHaveCount(0);
    await expect(page.getByTestId('nw-history')).toBeVisible();
    const why = page.getByTestId('nw-bridge');
    const left = page.getByTestId('net-worth');
    // The bridge sits under the composition, not beside it.
    const [a, b] = [await left.boundingBox(), await why.boundingBox()];
    expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);

    await why.getByTestId('nw-bridge-saved').tap();
    const sheet = page.getByRole('dialog', { name: 'Saved' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-grabber]')).toBeAttached();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/net-worth$/);
  });
});
