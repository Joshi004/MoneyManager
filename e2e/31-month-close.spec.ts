/**
 * UX_PLAN U14 (SPEC §6.4 v0.45): the month-close checklist. Closes the month three months back
 * (M3), which 07 and 16 (last month) and 29 (the two before this one) don't touch, with its own
 * synthetic accounts and transactions. The other specs' accounts open at M3's end (09's imported
 * ones, 22's and 27's) are matched with All remaining match; 11 and 12's holdings get the fixture
 * prices when the checklist opens. Once locked, M3 reads as its review (Session C); it is
 * unlocked and locked again, and stays locked at the end.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  accountChip,
  closeRow,
  enterBalance,
  expectToast,
  fillTxn,
  lockMonth,
  matchBalance,
  recordGap,
  unlockMonth,
} from './helpers';

test.describe.configure({ mode: 'serial' });

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const m3Date = new Date(now.getFullYear(), now.getMonth() - 3, 1);
const M3 = `${m3Date.getFullYear()}-${pad(m3Date.getMonth() + 1)}`;
const M3_LABEL = m3Date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const M3_LAST = `${M3}-${pad(new Date(m3Date.getFullYear(), m3Date.getMonth() + 1, 0).getDate())}`;
const CLOSE = `/months/${M3}/close`;
const M3_NAME = m3Date.toLocaleDateString('en-GB', { month: 'long' });

const BANK = 'Close test bank';
const CARD = 'Close test card';
const WALLET = 'Close test wallet';

async function categoryId(request: APIRequestContext, name: string): Promise<string> {
  const all = (await (await request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const c = all.find((x) => x.name === name);
  if (!c) throw new Error(`No category ${name}`);
  return c.id;
}

async function account(request: APIRequestContext, data: Record<string, unknown>) {
  const res = await request.post('/api/accounts', {
    data: { currency: 'INR', openingDate: `${M3}-01`, ...data },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** The progress bar's item for a section, e.g. "Balances 7/9". */
const progressItem = (page: Page, label: string) =>
  page
    .getByRole('list', { name: 'Close progress' })
    .getByRole('link', { name: new RegExp(`^${label}`) });

test('setup: M3 has its own bank, card and wallet, with spending', async ({ request }) => {
  const bank = await account(request, { name: BANK, type: 'bank', openingBalance: 1_00_000_00 });
  const card = await account(request, { name: CARD, type: 'credit_card', openingBalance: 0 });
  await account(request, { name: WALLET, type: 'cash', openingBalance: 5_000_00 });
  const rows = [
    { accountId: bank, amount: 12_000_00, category: 'Rent', date: `${M3}-03` },
    { accountId: card, amount: 3_500_00, category: 'Groceries', date: `${M3}-08` },
    { accountId: card, amount: 18_000_00, category: 'Travel', date: `${M3}-15` },
  ];
  // A balance another spec entered for M3 that differs (28's): it matches, as if changed here.
  const detail = (await (await request.get(`/api/months/${M3}`)).json()) as {
    tally: { accounts: { accountId: string; expected: number; unaccounted: number | null }[] };
  };
  const off = detail.tally.accounts.filter((a) => a.unaccounted !== null && a.unaccounted !== 0);
  if (off.length > 0) {
    const res = await request.put(`/api/months/${M3}/snapshots`, {
      data: { balances: off.map((a) => ({ accountId: a.accountId, balance: a.expected })) },
    });
    expect(res.status(), await res.text()).toBe(200);
  }
  for (const { category, ...row } of rows) {
    const res = await request.post('/api/transactions', {
      data: { type: 'expense', categoryId: await categoryId(request, category), ...row },
    });
    expect(res.status(), await res.text()).toBe(201);
  }
});

test('the months list: an ended open month is Ready to close and opens the checklist', async ({
  page,
}) => {
  await page.goto('/months');
  const row = page.getByRole('link').filter({ has: page.getByText(M3_LABEL, { exact: true }) });
  await expect(row.getByTestId('month-status')).toHaveText('Ready to close');
  await expect(row).toHaveAttribute('href', CLOSE);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`${CLOSE}$`));
  await expect(page.getByRole('list', { name: 'Close progress' })).toBeVisible();
});

test('leave and come back: matched rows stay matched, and the progress counts them', async ({
  page,
}) => {
  await page.goto(CLOSE);
  await expect(page.getByRole('heading', { name: `Close ${M3_LABEL}` })).toBeVisible();
  await expect(closeRow(page, BANK)).toContainText('Expected ₹88,000');
  // Offered for a bank or a card, whose statements can be read.
  const importLink = (name: string) =>
    closeRow(page, name).getByRole('link', { name: 'Import statement' });
  await expect(importLink(CARD)).toHaveAttribute('href', new RegExp(`month=${M3}$`));
  await expect(importLink(WALLET)).toHaveCount(0);
  const before = await progressItem(page, 'Balances').textContent();
  await matchBalance(page, BANK);
  await matchBalance(page, WALLET);
  await page.goto('/');
  await page.goto(CLOSE);
  for (const name of [BANK, WALLET]) {
    await expect(closeRow(page, name)).toContainText('Matched');
    await expect(closeRow(page, name).getByRole('button', { name: 'Matches' })).toHaveCount(0);
  }
  const done = (text: string | null) => Number(/(\d+)\/\d+/.exec(text ?? '')![1]);
  expect(done(await progressItem(page, 'Balances').textContent())).toBe(done(before) + 2);
});

test('in any order: Gaps first, a card’s outstanding, a price, then All remaining match', async ({
  page,
}) => {
  await page.goto(`${CLOSE}?section=gaps`);
  await expect(page.getByRole('heading', { name: 'Gaps', exact: true })).toBeInViewport();

  // A card takes its outstanding amount, as a positive figure: ₹450 more than expected.
  await expect(closeRow(page, CARD)).toContainText('Expected outstanding ₹21,500');
  await enterBalance(page, CARD, '21,950');
  await expect(closeRow(page, CARD)).toContainText('₹450 unaccounted');
  await expect(page.getByTestId('gap-row').filter({ hasText: CARD })).toContainText(
    `${CARD} · ₹450 unaccounted`,
  );
  await expect(progressItem(page, 'Gaps')).toHaveAccessibleName(/1 to explain/);

  // A month-end price of the owner's, saved with Enter.
  await page.getByText(/^\d+ prices/).click();
  const gamma = page.getByTestId('month-price-row').filter({ hasText: 'Gamma Foods' });
  await gamma.getByRole('button', { name: /^Change/ }).click();
  await gamma.getByLabel('Gamma Foods').fill('205');
  await gamma.getByLabel('Gamma Foods').press('Enter');
  await expect(gamma).toContainText('entered by you');

  // Every other balance matches in one go.
  await page.getByRole('button', { name: 'All remaining match' }).click();
  await expectToast(page, /balances? match/);
  await expect(progressItem(page, 'Balances')).toHaveText(/Balances\s*(\d+)\/\1/);
  await expect(page.getByRole('button', { name: 'All remaining match' })).toHaveCount(0);
  // The card's gap is still open, so Lock waits.
  await expect(page.getByRole('button', { name: `Lock ${M3_LABEL}` })).toBeDisabled();
  await expect(page.getByText('1 gap left')).toBeVisible();
});

test('Find it: Add opens for the account in the month, and the gap closes', async ({ page }) => {
  await page.goto(CLOSE);
  const bank = closeRow(page, BANK);
  await bank.getByRole('button', { name: /^Change/ }).click();
  await enterBalance(page, BANK, '86,500');
  const gap = page.getByTestId('gap-row').filter({ hasText: BANK });
  await expect(gap).toContainText('₹1,500 unaccounted');

  await gap.getByRole('link', { name: 'Find it' }).click();
  await expect(accountChip(page, 'Account')).toContainText(BANK);
  await expect(page.getByRole('button', { name: /^Date ?:/ })).toBeVisible();
  await page.getByRole('button', { name: /^Date ?:/ }).click();
  const dateSheet = page.getByRole('dialog', { name: 'Date', exact: true });
  await expect(dateSheet.getByLabel('Date', { exact: true })).toHaveValue(M3_LAST);
  await dateSheet.getByRole('button', { name: 'Done' }).click();
  await fillTxn(page, { type: 'Expense', amount: '1500', category: 'Food' });
  await page.getByRole('button', { name: 'Add expense' }).click();

  await expect(page).toHaveURL(new RegExp(`/months/${M3}/close$`));
  await expect(gap).toHaveCount(0);
  await expect(bank).toContainText('Matched');
});

test('Record as unaccounted asks for a reason, kept in the transaction’s note', async ({
  page,
  request,
}) => {
  await page.goto(CLOSE);
  const gap = page.getByTestId('gap-row').filter({ hasText: CARD });
  await gap.getByRole('button', { name: 'Record as unaccounted' }).click();
  const sheet = page.getByRole('dialog', { name: 'Record ₹450 as unaccounted' });
  await sheet.getByRole('button', { name: 'Record as unaccounted' }).click();
  await expect(sheet.getByText('Give a reason')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await recordGap(page, CARD, 'Lounge snacks');
  await expect(page.getByTestId('no-gaps')).toContainText('every balance matches');
  await expect(page.getByRole('button', { name: `Lock ${M3_LABEL}` })).toBeEnabled();

  const txns = (await (await request.get(`/api/transactions?month=${M3}`)).json()) as {
    note: string | null;
    isAdjustment?: boolean;
  }[];
  expect(txns.some((t) => t.note?.endsWith(': Lounge snacks'))).toBe(true);
  await page.goto(`/transactions?month=${M3}`);
  await expect(page.getByRole('link').filter({ hasText: 'Unaccounted' }).first()).toBeVisible();
});

test('an old wizard link opens the checklist at Gaps', async ({ page }) => {
  await page.goto(`${CLOSE}?step=review`);
  await expect(page.getByRole('heading', { name: 'Gaps', exact: true })).toBeInViewport();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true });

  test('full screen: no tab bar, the Lock bar at the bottom, ✕ back to the month', async ({
    page,
  }) => {
    await page.goto(CLOSE);
    await expect(page.getByRole('list', { name: 'Close progress' })).toBeVisible();
    await expect(page.locator('nav[aria-label="Main"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Add transaction' })).toHaveCount(0);
    const bar = (await page.getByTestId('lock-bar').boundingBox())!;
    expect(bar.y + bar.height).toBeGreaterThan(932 - 2);
    expect(bar.y + bar.height).toBeLessThanOrEqual(932 + 1);
    const noScroll = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(noScroll).toBe(true);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/months/${M3}$`));
  });
});

test('on the Mac: the live tally sits beside the sections', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(CLOSE);
  const balances = (await page.locator('#close-balances').boundingBox())!;
  const tally = (await page.getByLabel('Tally', { exact: true }).boundingBox())!;
  expect(tally.x).toBeGreaterThan(balances.x + balances.width);
});

test('lock: the month’s page replaces the checklist', async ({ page }) => {
  await page.goto(CLOSE);
  await lockMonth(page, M3_LABEL, 'Closed by the checklist test');
  await expect(page).toHaveURL(new RegExp(`/months/${M3}$`));
  await page.goto(CLOSE);
  await expect(page).toHaveURL(new RegExp(`/months/${M3}$`));
});

test('the review: a sentence, key figures, why net worth changed, budgets, changes, unusual, tracking', async ({
  page,
}) => {
  await page.goto(`/months/${M3}`);
  await expect(page.getByTestId('review-headline')).toBeVisible();
  await expect(page.getByText(/^Locked on/)).toBeVisible();
  await expect(page.getByText('Closed by the checklist test')).toBeVisible();

  const figures = page.getByRole('region', { name: 'Key figures' });
  for (const label of ['Income', 'Spent', 'Saved', 'Net worth']) {
    await expect(figures.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Why net worth changed' })).toBeVisible();
  // Limits can't be set for a past month, so M3 had none.
  const budgets = page.getByRole('region', { name: 'Budgets' });
  await expect(budgets).toContainText(`No limits were set for ${M3_NAME}.`);
  await expect(budgets.getByRole('link', { name: 'Set limits ›' })).toHaveAttribute(
    'href',
    '/budgets',
  );
  // The ₹18,000 trip is the month's biggest move and its largest expense.
  const changes = page.getByRole('region', { name: 'Biggest changes' });
  await expect(changes.getByRole('link').first()).toContainText('Travel');
  await expect(changes.getByRole('link').first()).toHaveAttribute(
    'href',
    new RegExp(`/transactions\\?month=${M3}&categoryId=`),
  );
  const largest = page
    .getByRole('region', { name: 'Unusual' })
    .getByRole('list', { name: 'Largest expenses' });
  await expect(largest.getByRole('link').first()).toContainText('₹18,000');
  const tracking = page.getByRole('region', { name: 'Tracking' });
  await expect(tracking).toContainText('Unaccounted ₹450');
  await expect(tracking).toContainText('matched without an adjustment');

  // The tables are folded under Details.
  const tally = page.getByLabel('Tally', { exact: true });
  await expect(tally).toBeHidden();
  await page.getByText('Details', { exact: true }).click();
  await expect(tally).toBeVisible();
  await expect(page.getByTestId('month-account').filter({ hasText: CARD })).toContainText(
    'Matches',
  );
});

test('the largest expense opens over the review, and Back returns to it', async ({ page }) => {
  await page.goto(`/months/${M3}`);
  const largest = page.getByRole('list', { name: 'Largest expenses' });
  await largest.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]+$/);
  await expect(page.getByRole('status').filter({ hasText: `${M3_LABEL} is locked` })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/months/${M3}$`));
  await expect(page.getByTestId('review-headline')).toBeVisible();
});

test('unlock from ⋯: the page shows the open month, and locking again brings the review back', async ({
  page,
}) => {
  await page.goto(`/months/${M3}`);
  await unlockMonth(page, M3_LABEL, 'Check the review');
  await expect(page.getByTestId('month-open')).toContainText('Not closed yet');
  await expect(page.getByTestId('month-progress')).toContainText('Gaps ✓');
  await expect(page.getByTestId('review-headline')).toHaveCount(0);
  await expect(page.getByText('Check the review')).toBeVisible();
  await page.getByRole('link', { name: `Close ${M3_LABEL}` }).click();
  await expect(page).toHaveURL(new RegExp(`${CLOSE}$`));
  await lockMonth(page, M3_LABEL);
  await expect(page).toHaveURL(new RegExp(`/months/${M3}$`));
  await expect(page.getByTestId('review-headline')).toBeVisible();
});

test.describe('the review on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true });

  test('fits the screen, with the key figures in two columns', async ({ page }) => {
    await page.goto(`/months/${M3}`);
    await expect(page.getByTestId('review-headline')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tracking' })).toBeVisible();
    const fits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits).toBe(true);
    const figures = page.getByRole('region', { name: 'Key figures' });
    const income = (await figures.getByText('Income', { exact: true }).boundingBox())!;
    const spent = (await figures.getByText('Spent', { exact: true }).boundingBox())!;
    expect(Math.abs(income.y - spent.y)).toBeLessThan(2);
  });
});

test('the months list: a locked month opens its review and shows its month-end net worth', async ({
  page,
}) => {
  await page.goto('/months');
  const row = page.getByRole('link').filter({ has: page.getByText(M3_LABEL, { exact: true }) });
  await expect(row).toHaveAttribute('href', `/months/${M3}`);
  await expect(row.getByTestId('month-status')).toHaveCount(0);
  await expect(row).toContainText('₹');
  await row.click();
  await expect(page.getByTestId('review-headline')).toBeVisible();
});
