import { expect, type Page } from '@playwright/test';
import type { AccountBalanceAt, LiveMonthDetail } from '../../packages/core/src';
import {
  hdfcBankGrid,
  hdfcCardGrid,
  workbook,
  type BuildRow,
  type Grid,
} from '../../packages/parsers/test/statements/build';
import {
  fillTxn,
  filterBy,
  filterChip,
  openDetails,
  setCurrency,
  showAllCategories,
} from '../helpers';

/** Today's month, YYYY-MM, in local time. */
export function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Last month, YYYY-MM, in local time. */
export function lastMonth(): string {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`;
}

/** The month `n` months ago, YYYY-MM, in local time. */
export function monthsAgo(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() - n, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}

export interface ScreenPage {
  name: string;
  path: string;
  /** A key to press once it has loaded (the ⌘K palette, the list of keys); a panel opens. */
  press?: string;
  /** Steps once it has loaded, e.g. typing into the Add form (its panel is already open). */
  act?: (page: Page) => Promise<void>;
  /** `act` starts on the page itself, not in a panel that opened with it (the Inbox's acts). */
  onPage?: boolean;
  /** Steps before it loads, e.g. answering an API call with made-up data. */
  before?: (page: Page) => Promise<void>;
}

/** Two expenses added without a connection from the list (Phase 13d); they are never sent. */
async function addTwoOffline(page: Page) {
  // The offline copy and the sync sheet's code are fetched a few seconds after the start.
  await page.waitForTimeout(4_000);
  await page.waitForLoadState('networkidle');
  await page.context().setOffline(true);
  for (const [amount, category, merchant] of [
    ['420', 'Food', 'Airport Cafe'],
    ['1150', 'Transport', 'City Taxi'],
  ] as const) {
    await page.getByRole('link', { name: /^(Add|New) transaction/ }).click();
    await fillTxn(page, { type: 'Expense', amount, category, account: 'Everyday Savings' });
    await openDetails(page);
    await page.getByRole('textbox', { name: 'Merchant', exact: true }).fill(merchant);
    await page.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByLabel('Amount', { exact: true })).toBeHidden();
  }
  await expect(page.getByTestId('sync-status')).toContainText('2 waiting');
  // Toasts stay while the pointer is over them (bottom right on the desktop).
  await page.mouse.move(5, 5);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 });
}

/** One of them refused (its month was locked meanwhile), the other still waiting. */
async function refuseOne(page: Page) {
  await addTwoOffline(page);
  let first = true;
  await page.route('**/api/transactions', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (!first) return route.abort('failed');
    first = false;
    const message = 'December 2026 is locked. Unlock it to change its transactions.';
    return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message } } });
  });
  await page.context().setOffline(false);
  await expect(page.getByTestId('sync-status')).toContainText('1 entry needs attention');
}

/**
 * An expense that waits (or was refused), made in another tab: the page under test stays as it is.
 * It is never sent.
 */
async function entryElsewhere(page: Page, refused = false) {
  const context = page.context();
  let lost = true;
  await context.route('**/api/transactions', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (lost || !refused) return route.abort('failed');
    const message = 'December 2026 is locked. Unlock it to change its transactions.';
    return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message } } });
  });
  const other = await context.newPage();
  await other.setViewportSize({ width: 430, height: 932 });
  await other.goto('/add');
  await fillTxn(other, {
    type: 'Expense',
    amount: '420',
    category: 'Food',
    account: 'Everyday Savings',
  });
  await other.getByRole('button', { name: 'Add expense' }).click();
  await expect(other.getByLabel('Amount', { exact: true })).toBeHidden();
  await other.close();
  const line = page.getByTestId('sync-first').last();
  await expect(line).toContainText('1 entry is waiting');
  lost = false;
  if (refused) {
    await line.getByRole('button', { name: 'Sync now' }).click();
    await expect(line).toContainText('needs attention');
  }
  await page.waitForTimeout(1_200); // The banner under the page title.
}

/** For a page whose URL opens a panel: wait for it (the runner waits for its entrance). */
const panelOpen = async () => {};

/** Reset balance with a balance typed (or not): wait for what it says will be recorded. */
const resetTo = (balance: string | null) => async (page: Page) => {
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/^In the app on /)).toBeVisible();
  if (balance === null) return;
  await dialog.locator('#value-balance').fill(balance);
  await expect(
    dialog.getByTestId('value-preview').or(dialog.getByTestId('value-problem')),
  ).not.toHaveText('Type the real balance to compare.');
};

// ---------- Import statement (Phase 11f) ----------

/** A day of this month, never after today. */
const dayOf = (d: number) =>
  `${thisMonth()}-${String(Math.min(d, new Date().getDate())).padStart(2, '0')}`;
const upi = (shop: string, n: number) => `UPI-${shop}-SHOP@OKTEST-ZZZZ0000002-6000000000${n}-TEST`;

/** Everyday Savings this month: the salary, rent and card payment are in the app already. */
const STATEMENT: BuildRow[] = [
  { date: dayOf(1), amount: 2_40_000_00, text: 'NEFT CR-ZZZZ0000001-ACME CORP-ASHA TESTER-N1' },
  { date: dayOf(1), amount: -45_000_00, text: 'NEFT DR-ZZZZ0000003-LANDLORD-NETBANK-N2' },
  { date: dayOf(5), amount: -18_250_00, text: 'IB BILLPAY DR-UTIBCP-400000XXXXXX9034' },
  { date: dayOf(6), amount: -1_460_00, text: upi('CITY MALL', 11) },
  { date: dayOf(8), amount: -2_515_00, text: 'POS 400000XXXXXX8891 HARBOUR HOTEL POS DEBIT' },
  { date: dayOf(9), amount: -385_00, text: upi('PAPER LANTERN BOOKS AND STATIONERY', 12) },
  { date: dayOf(10), amount: -5_000_00, text: 'NWD-400000XXXXXX8891-TEST0001-TESTCITY' },
  { date: dayOf(12), amount: -750_00, text: upi('ORCHID CLINIC', 13) },
  { date: dayOf(14), amount: 1_240_00, text: `REV-${upi('CITY MALL', 14)}` },
  { date: dayOf(15), amount: -899_00, text: upi('BLUE KITE STUDIO', 15) },
  { date: dayOf(16), amount: 312_50, text: 'INTEREST PAID TILL TODAY' },
];

async function pickStatement(page: Page, grid: Grid) {
  await page.getByTestId('statement-file').setInputFiles({
    name: 'statement.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(await workbook(grid, 'xls')),
  });
}
const savingsStatement = (rows = STATEMENT, number = '10000004821') =>
  hdfcBankGrid({
    from: dayOf(1),
    to: dayOf(31),
    opening: 1_00_000_00,
    rows,
    number,
  });
const reviewStatement = async (page: Page) => {
  await pickStatement(page, savingsStatement());
  await expect(page.getByTestId('statement-counts')).toBeVisible();
};

/**
 * Two transactions to check and one the bank hasn't posted, only in this page's answers; and an
 * import that succeeds (or fails) without writing anything.
 */
const statementAnswers =
  (importOk = true) =>
  async (page: Page) => {
    await page.route('**/api/transactions?**', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const list = (await (await route.fetch()).json()) as { id: string; merchant: string }[];
      const rent = list.find((t) => t.merchant === 'Landlord');
      const like = (n: number, date: string, amount: number, merchant: string, over = {}) => ({
        ...rent,
        id: `0194f000-0000-7000-8000-00000000000${n}`,
        date,
        amount,
        baseAmount: amount,
        merchant,
        ...over,
      });
      await route.fulfill({
        json: rent
          ? [
              ...list,
              like(1, dayOf(8), 2_480_00, 'Harbour Hotel', { amountIsEstimate: true }),
              like(2, dayOf(8), 750_00, 'Orchid Clinic'),
              like(3, dayOf(31), 640_00, 'Night Owl Cabs'),
            ]
          : list,
      });
    });
    await page.route('**/api/statements/import', (route) =>
      importOk
        ? route.fulfill({ status: 201, json: { import: null, added: 0, matched: 0 } })
        : route.fulfill({
            status: 500,
            json: { error: { code: 'INTERNAL', message: 'Something went wrong on the server' } },
          }),
    );
  };

/** Everyday Savings on the statement's last day, only in this page's answers (Phase 11g). */
const balanceAnswer = (over: Partial<AccountBalanceAt>) => async (page: Page) => {
  await page.route('**/api/accounts/*/balance?**', async (route) => {
    const at = (await (await route.fetch()).json()) as AccountBalanceAt;
    await route.fulfill({
      json: { ...at, startOffset: 0, openingBlockedBy: null, laterCount: 2, ...over },
    });
  });
};
/** On the phone the balance folds away: unfold it. */
async function showBalance(page: Page) {
  const card = page.getByTestId('balance-card');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  if (await card.evaluate((el) => el.tagName === 'DETAILS' && !(el as HTMLDetailsElement).open))
    await card.locator('summary').click();
}

/** The cash sheet's figure for the month before the statement; the bank had ₹1,00,000. */
const SHEET_HAD = 99_400_00;

const statementScreens: ScreenPage[] = [
  { name: 'statements', path: '/statements' },
  {
    name: 'statements-refused',
    path: '/statements',
    onPage: true,
    act: async (page) => {
      const grid = savingsStatement();
      await pickStatement(
        page,
        grid.map((r) => (r[1] === STATEMENT[3]!.text ? r.with(4, 1) : r)),
      );
      await expect(page.getByTestId('statement-refusal')).toBeVisible();
    },
  },
  {
    name: 'statements-account',
    path: '/statements',
    onPage: true,
    act: async (page) => {
      await pickStatement(page, savingsStatement(STATEMENT, '10000007777'));
      await expect(page.getByTestId('statement-account')).toBeVisible();
    },
  },
  {
    name: 'statements-review',
    path: '/statements',
    onPage: true,
    before: statementAnswers(),
    act: reviewStatement,
  },
  // Sync first (13e): an entry waits on this device; and the first step without a connection.
  {
    name: 'statements-sync-first',
    path: '/statements',
    onPage: true,
    before: statementAnswers(),
    act: async (page) => {
      await reviewStatement(page);
      await entryElsewhere(page);
    },
  },
  {
    name: 'statements-offline',
    path: '/statements',
    onPage: true,
    act: async (page) => {
      await page.context().setOffline(true);
      await expect(page.getByTestId('sync-first')).toBeVisible();
    },
  },
  {
    name: 'statements-check',
    path: '/statements',
    onPage: true,
    before: statementAnswers(),
    act: async (page) => {
      await reviewStatement(page);
      await page.getByRole('button', { name: 'Same transaction' }).click();
      await page.getByTestId('statement-matched-list').locator('summary').click();
      await page
        .getByTestId('statement-to-check')
        .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    },
  },
  {
    name: 'statements-row',
    path: '/statements',
    onPage: true,
    before: statementAnswers(),
    act: async (page) => {
      await reviewStatement(page);
      await page
        .getByTestId('statement-row')
        .filter({ hasText: /blue kite/i })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    name: 'statements-failed',
    path: '/statements',
    onPage: true,
    before: statementAnswers(false),
    act: async (page) => {
      await reviewStatement(page);
      await page.getByRole('button', { name: /^Add \d+$/ }).click();
      await expect(page.getByTestId('statement-notice')).toBeVisible();
    },
  },
  {
    name: 'statements-done',
    path: '/statements',
    onPage: true,
    before: statementAnswers(),
    act: async (page) => {
      await reviewStatement(page);
      await page.getByRole('button', { name: /^Add \d+$/ }).click();
      await expect(page.getByTestId('statement-done')).toBeVisible();
    },
  },
  {
    name: 'statements-nothing',
    path: '/statements',
    onPage: true,
    act: async (page) => {
      await pickStatement(page, savingsStatement(STATEMENT.slice(0, 3)));
      await expect(page.getByTestId('statement-nothing')).toBeVisible();
    },
  },
  // The balance (11g): the sum with the ticked rows, then with none ticked and money that no row
  // explains, its Reset sheet, and in one line when it matches.
  {
    name: 'statements-balance',
    path: '/statements',
    onPage: true,
    before: async (page) => {
      await statementAnswers()(page);
      await balanceAnswer({ ledger: 2_72_514_00, expected: 2_72_514_00 })(page);
    },
    act: async (page) => {
      await reviewStatement(page);
      await showBalance(page);
    },
  },
  ...(['statements-reset', 'statements-reset-sheet'] as const).map((name): ScreenPage => ({
    name,
    path: '/statements',
    onPage: true,
    before: balanceAnswer({
      ledger: 2_77_050_00,
      expected: 2_76_450_00,
      startOffset: 600_00,
      anchor: { month: lastMonth(), balance: 99_400_00 },
    }),
    act: async (page) => {
      await pickStatement(page, savingsStatement(STATEMENT.slice(0, 3)));
      await showBalance(page);
      if (name === 'statements-reset') return;
      await page.getByRole('button', { name: 'Reset balance' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  })),
  // The first check of an imported account (v0.59): the cash sheet's figure was off by ₹600.
  ...(['statements-sheet', 'statements-sheet-reset'] as const).map((name): ScreenPage => ({
    name,
    path: '/statements',
    onPage: true,
    before: balanceAnswer({
      ledger: 2_76_150_00,
      expected: 2_76_150_00,
      anchor: { month: lastMonth(), balance: SHEET_HAD },
      neverChecked: true,
      sheet: {
        month: lastMonth(),
        balance: SHEET_HAD,
        corrected: null,
        flows: 2_76_150_00 - SHEET_HAD,
      },
    }),
    act: async (page) => {
      await pickStatement(page, savingsStatement(STATEMENT.slice(0, 3)));
      await showBalance(page);
      if (name === 'statements-sheet') return;
      await page.getByRole('button', { name: 'Reset balance' }).click();
      await expect(page.getByTestId('value-sheet')).toBeVisible();
    },
  })),
  {
    name: 'statements-match',
    path: '/statements',
    onPage: true,
    before: balanceAnswer({ ledger: 2_76_750_00, expected: 2_76_750_00 }),
    act: async (page) => {
      await pickStatement(page, savingsStatement(STATEMENT.slice(0, 3)));
      await expect(page.getByTestId('balance-card')).toContainText('The app matches the bank');
    },
  },
  // Every month of the period is locked: a normal answer. (A card needs one to pick from.)
  {
    name: 'statements-closed',
    path: '/statements',
    onPage: true,
    act: async (page) => {
      await pickStatement(
        page,
        hdfcCardGrid({
          to: `${lastMonth()}-15`,
          opening: -4_000_00,
          number: '400000XXXXXX9034',
          rows: [
            { date: `${lastMonth()}-03`, time: '14:05', amount: -450_00, text: 'BEAN THERE CITY' },
            { date: `${lastMonth()}-07`, time: '19:30', amount: -1_299_00, text: 'BOOK NOOK CITY' },
          ],
        }),
      );
      const account = page.getByTestId('statement-account');
      await expect(account.or(page.getByTestId('statement-nothing'))).toBeVisible();
      if (await account.isVisible())
        await account.getByRole('button').filter({ hasText: 'Rewards Card' }).click();
      await expect(page.getByTestId('statement-nothing')).toBeVisible();
      await page.getByTestId('statement-closed-list').locator('summary').click();
    },
  },
];

/**
 * Every page `pnpm screens` photographs: a file name, a path, and a key or steps to take once it
 * has loaded. Add new routes here.
 */
export function screenPages(ids: {
  txn: string;
  messageTxn: string;
  /** Accounts made by seed.setup.ts: Everyday Savings, Rewards Card, Dubai Current, Old Salary. */
  savings: string;
  card: string;
  dubai: string;
  closed: string;
  /** Owed balances (Phase 15): rent paid ahead, an employer, one the owner owes, one settled. */
  homes: string;
  co: string;
  meera: string;
  flatmate: string;
  /** Northwind Industries, held through the closed months (month-end prices). */
  instrument: string;
}): ScreenPage[] {
  return [
    { name: 'home', path: '/' },
    // U16 (Session C): a category's sheet from Home, offline with the cached page under the
    // banner, and Home's spending failing (the error with Retry).
    {
      name: 'home-category',
      path: '/',
      onPage: true,
      act: async (page) => {
        // The row's button on a phone; the table's Open button on the desktop.
        await page
          .locator('[data-testid="budget-row"][data-category="Food"]')
          .getByRole('button')
          .last()
          .click();
        await expect(page.getByTestId('category-sheet')).toBeVisible();
      },
    },
    {
      name: 'offline',
      path: '/',
      onPage: true,
      act: async (page) => {
        await page.context().setOffline(true);
        await expect(page.getByTestId('sync-status')).toBeVisible();
      },
    },
    // Offline entry (Phase 13d): two entries waiting in the list, the sync sheet and the list with
    // one of them refused, and the refused one's form.
    { name: 'offline-waiting', path: '/transactions', onPage: true, act: addTwoOffline },
    { name: 'sync-refused', path: '/transactions', onPage: true, act: refuseOne },
    {
      name: 'sync-sheet',
      path: '/transactions',
      onPage: true,
      act: async (page) => {
        await refuseOne(page);
        await page.getByTestId('sync-status').getByRole('button').first().click();
        await expect(page.getByTestId('sync-attention')).toBeVisible();
      },
    },
    // The Inbox offline (13e): one message ignored here, one confirmed that another device handled.
    ...(['inbox-offline', 'sync-sheet-inbox'] as const).map((name): ScreenPage => ({
      name,
      path: '/inbox',
      onPage: true,
      before: async (page) => {
        await page.route('**/api/inbox/confirm', (route) =>
          route.fulfill({
            status: 409,
            json: {
              error: { code: 'CONFLICT', message: 'Already handled', field: 'messageIds' },
            },
          }),
        );
        await page.route('**/api/inbox/ignore', (route) => route.abort('failed'));
      },
      act: async (page) => {
        await page.waitForTimeout(4_000);
        await page.waitForLoadState('networkidle');
        await page.context().setOffline(true);
        const cards = page.getByTestId('inbox-item');
        const count = await cards.count();
        await cards
          .filter({ has: page.getByTestId('inbox-ready') })
          .first()
          .getByRole('button', { name: 'Confirm', exact: true })
          .click();
        await expect(cards).toHaveCount(count - 1);
        await cards.last().getByRole('button', { name: 'Ignore', exact: true }).click();
        await expect(cards).toHaveCount(count - 2);
        if (name === 'sync-sheet-inbox') {
          await page.context().setOffline(false);
          const banner = page.getByTestId('sync-status');
          await expect(banner).toContainText('1 entry needs attention');
          await banner.getByRole('button').first().click();
          await expect(page.getByTestId('sync-attention')).toBeVisible();
        }
        await page.mouse.move(5, 5);
        await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 });
      },
    })),
    {
      name: 'edit-refused',
      path: '/transactions',
      onPage: true,
      act: async (page) => {
        await refuseOne(page);
        await page.getByTestId('sync-status').getByRole('button').first().click();
        await page
          .getByTestId('sync-attention')
          .getByRole('button', { name: 'Edit', exact: true })
          .click();
        await expect(page.getByTestId('entry-refused')).toBeVisible();
      },
    },
    {
      name: 'error-home',
      path: '/',
      onPage: true,
      before: async (page) => {
        await page.route('**/api/spending?**', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({
                status: 500,
                json: {
                  error: { code: 'internal', message: 'Something went wrong on the server' },
                },
              })
            : route.fallback(),
        );
      },
      act: (page) =>
        expect(page.getByRole('alert').getByRole('button', { name: 'Retry' }).first()).toBeVisible({
          timeout: 15_000,
        }),
    },
    { name: 'transactions', path: '/transactions' },
    // The list (U9): a filter set through its sheet, the Category sheet, sorted by amount, and a
    // Stats drill-down's range.
    {
      name: 'transactions-filtered',
      path: '/transactions',
      onPage: true,
      act: (page) => filterBy(page, 'Category', 'Food'),
    },
    {
      name: 'transactions-category-sheet',
      path: '/transactions',
      onPage: true,
      act: async (page) => {
        await filterChip(page, 'Category').click();
        await expect(page.getByRole('dialog', { name: 'Category' })).toBeVisible();
      },
    },
    { name: 'transactions-sorted', path: '/transactions?sort=amount' },
    {
      name: 'transactions-search',
      path: '/transactions',
      onPage: true,
      act: async (page) => {
        const search = page.getByLabel('Search merchant or note');
        if (!(await search.isVisible()))
          await page.getByRole('main').getByRole('button', { name: 'Search', exact: true }).click();
        await search.fill('Fresh');
      },
    },
    // The Mac's pane beside the table (U9.5); on a phone or tablet the same URL opens a sheet.
    { name: 'transactions-pane', path: `/transactions?txn=${ids.txn}` },
    {
      name: 'transactions-range',
      path: `/transactions?from=${thisMonth()}-01&to=${new Date().toLocaleDateString('en-CA')}&kind=spending`,
    },
    { name: 'add', path: '/add' },
    { name: 'edit', path: `/transactions/${ids.txn}` },
    // The Add form (U7): over the list, a sum, a category's level, a foreign spend, a transfer;
    // Edit of a transaction confirmed from a message, with the message shown.
    { name: 'add-over-list', path: '/transactions', press: 'n' },
    {
      name: 'add-sum',
      path: '/add',
      act: (page) => page.getByLabel('Amount', { exact: true }).fill('120+45'),
    },
    {
      name: 'add-category-level',
      path: '/add',
      act: async (page) => {
        await showAllCategories(page);
        await page
          .getByRole('group', { name: 'Category', exact: true })
          .getByRole('button', { name: 'Food', exact: true })
          .click();
      },
    },
    {
      name: 'add-foreign',
      path: '/add',
      act: async (page) => {
        await setCurrency(page, 'USD');
        await page.getByLabel('Amount', { exact: true }).fill('20');
      },
    },
    { name: 'add-transfer', path: '/add?type=transfer' },
    {
      name: 'add-more-types',
      path: '/add',
      act: async (page) => {
        await page.getByRole('button', { name: 'More types' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
      },
    },
    // Phase 15: who owes part of an expense, a dirham part of it, and a loan.
    {
      name: 'add-owed-person',
      path: '/add',
      act: async (page) => {
        await page.getByLabel('Amount', { exact: true }).fill('900');
        await page.getByRole('button', { name: 'Someone owes me part of this' }).click();
        await expect(page.getByRole('dialog', { name: 'Who owes you?' })).toBeVisible();
      },
    },
    {
      name: 'add-owed-part',
      path: `/add?accountId=${ids.dubai}`,
      act: async (page) => {
        await page.getByLabel('Amount', { exact: true }).fill('900');
        await page.getByRole('button', { name: 'Someone owes me part of this' }).click();
        const who = page.getByRole('dialog', { name: 'Who owes you?' });
        await who.getByRole('option', { name: 'Acme Homes' }).click();
        await expect(who).toBeHidden();
        await page.getByLabel('How much is owed').fill('300');
        await expect(page.getByText('Your expense:')).toBeVisible();
      },
    },
    {
      name: 'add-lend',
      path: '/add?type=transfer',
      act: async (page) => {
        await page.getByRole('button', { name: 'Lend', exact: true }).click();
        await expect(page.getByRole('dialog', { name: 'Lend to' })).toBeVisible();
      },
    },
    // U7b: Add points out Fresh Mart's ₹4,820.50 on the card (the 2nd), typed again for the 3rd.
    {
      name: 'add-maybe-duplicate',
      path: `/add?accountId=${ids.card}&date=${thisMonth()}-03`,
      act: async (page) => {
        await page.getByLabel('Amount', { exact: true }).fill('4820.50');
        await expect(page.getByTestId('maybe-duplicate')).toBeVisible();
      },
    },
    {
      name: 'edit-message',
      path: `/transactions/${ids.messageTxn}`,
      act: async (page) => {
        const from = page.getByTestId('from-message');
        await from.locator('summary').click();
        await expect(from).toHaveAttribute('open', '');
      },
    },
    // The Inbox (U8): the list (with the Mac's pane), a quick fix, Confirm N ready, Merge, an
    // item's form (a sheet on the phone, the next item in the pane on the Mac), All caught up,
    // and Paste as a sheet over it.
    { name: 'inbox-list', path: '/inbox' },
    {
      name: 'inbox-ignore-reasons',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        await page
          .getByTestId('inbox-item')
          .first()
          .getByRole('button', { name: 'Ignore with a reason' })
          .click();
        await expect(page.getByRole('menu')).toBeVisible();
      },
    },
    {
      name: 'inbox-quick-fix',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        await page
          .getByTestId('inbox-item')
          .filter({ hasText: 'URBAN TAILORS' })
          .getByRole('button', { name: 'Category? Pick a category' })
          .click();
        await expect(page.getByRole('dialog', { name: 'Category' })).toBeVisible();
      },
    },
    {
      name: 'inbox-bulk',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: /^Confirm \d+ ready$/ }).click();
        await expect(page.getByRole('dialog', { name: /^Confirm \d+ ready/ })).toBeVisible();
      },
    },
    {
      name: 'inbox-merge',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: /Possible duplicate/ }).click();
        await expect(page.getByRole('dialog', { name: /^Merge with/ })).toBeVisible();
      },
    },
    {
      // Confirm on a possible duplicate asks (U8b).
      name: 'inbox-duplicate',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        const item = page.getByTestId('inbox-item').filter({ hasText: 'HIGHWAY FUELS' });
        await item.getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(page.getByRole('dialog', { name: 'May already be recorded' })).toBeVisible();
      },
    },
    {
      // Its form warns (U8b).
      name: 'inbox-duplicate-form',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        const item = page.getByTestId('inbox-item').filter({ hasText: 'HIGHWAY FUELS' });
        await item.getByTestId('inbox-row').click();
        await expect(page.getByTestId('inbox-maybe-duplicate')).toBeVisible();
      },
    },
    {
      name: 'inbox-pane',
      path: '/inbox',
      onPage: true,
      act: async (page) => {
        const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
        if (desktop) {
          await page.keyboard.press('j');
          await expect(page).toHaveURL(/\?item=/);
        } else {
          await page.getByTestId('inbox-row').first().click();
          await expect(page.getByRole('dialog', { name: 'Review message' })).toBeVisible();
        }
      },
    },
    {
      name: 'inbox-empty',
      path: '/inbox',
      before: async (page) => {
        await page.route('**/api/inbox', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({
                json: {
                  messages: [],
                  payeeCategories: [],
                  latest: { receivedAt: new Date().toISOString(), channel: 'shortcut' },
                },
              })
            : route.fallback(),
        );
      },
    },
    {
      name: 'inbox-paste',
      path: '/inbox/paste',
      onPage: true,
      act: async (page) => {
        const sheet = page.getByRole('dialog', { name: 'Paste messages' });
        await expect(sheet).toBeVisible();
        await sheet
          .getByLabel('Bank messages')
          .fill('Spent Rs.450 On HDFC Bank Card 9034 At GREEN BOWL On 2026-12-22:13:05:00');
      },
    },
    { name: 'net-worth', path: '/net-worth' },
    // A part of Why it changed (U11.4): its drill in a sheet, or a side panel on the Mac.
    { name: 'net-worth-part', path: '/net-worth?part=saved', act: panelOpen },
    // History (U11.5): the 1Y range; last month's waterfall in a sheet, then its Market part.
    { name: 'net-worth-1y', path: '/net-worth?range=1y' },
    // Below the fold: History (phones, tablets) and the Mac's Month by month table.
    {
      name: 'net-worth-history',
      path: '/net-worth',
      onPage: true,
      act: async (page) => {
        const table = page.getByTestId('nw-month-table');
        const target = (await table.count()) > 0 ? table : page.getByTestId('nw-history');
        await target.scrollIntoViewIfNeeded();
        await expect(page.getByTestId('nw-history-readout')).toBeVisible();
      },
    },
    { name: 'net-worth-month', path: `/net-worth?month=${lastMonth()}`, act: panelOpen },
    {
      name: 'net-worth-month-part',
      path: `/net-worth?month=${lastMonth()}`,
      act: async (page) => {
        const sheet = page.getByRole('dialog');
        await sheet.getByTestId('nw-bridge').getByTestId('nw-bridge-market').click();
        await expect(page.getByRole('dialog', { name: 'Market' })).toBeVisible();
      },
    },
    // Last month not closed: Why it changed says so (the months list answered without it).
    {
      name: 'net-worth-not-closed',
      path: '/net-worth',
      before: async (page) => {
        await page.route('**/api/months', async (route) => {
          if (route.request().method() !== 'GET') return route.fallback();
          const res = await route.fetch();
          const items = (await res.json()) as {
            month: string;
            status: string;
            headline: unknown;
          }[];
          await route.fulfill({
            json: items.map((i) =>
              i.month === lastMonth() ? { ...i, status: 'open', headline: null } : i,
            ),
          });
        });
      },
    },
    { name: 'accounts', path: '/accounts' },
    // An account's page (U10.3): a bank account with its trend and a debit card, a credit card,
    // a foreign account; its Edit form.
    { name: 'account', path: `/accounts/${ids.savings}` },
    { name: 'account-card', path: `/accounts/${ids.card}` },
    { name: 'account-foreign', path: `/accounts/${ids.dubai}` },
    // A closed account: the banner with Reopen; on the Mac, selected under Closed accounts.
    { name: 'account-closed', path: `/accounts/${ids.closed}` },
    {
      name: 'account-close-confirm',
      path: `/accounts/${ids.savings}`,
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Close account', exact: true }).click();
        await expect(page.getByRole('alertdialog')).toBeVisible();
      },
    },
    { name: 'account-edit', path: `/accounts/${ids.savings}?edit=1`, act: panelOpen },
    // Reset balance (11e): nothing typed; an account never checked, with the question; a card's
    // unaccounted spending; refused, as the months closed with a gap open from the wrong start.
    { name: 'account-reset', path: `/accounts/${ids.savings}?value=1`, act: resetTo(null) },
    { name: 'account-reset-asks', path: `/accounts/${ids.dubai}?value=1`, act: resetTo('8000') },
    { name: 'account-reset-card', path: `/accounts/${ids.card}?value=1`, act: resetTo('9500') },
    {
      name: 'account-reset-refused',
      path: `/accounts/${ids.savings}?value=1`,
      act: resetTo('1000'),
    },
    // Sync first (13e): a refused entry is settled before the balance is reset.
    {
      name: 'account-reset-sync-first',
      path: `/accounts/${ids.card}?value=1`,
      act: async (page) => {
        await resetTo('9500')(page);
        await entryElsewhere(page, true);
      },
    },
    { name: 'accounts-add', path: '/accounts?new=1', act: panelOpen },
    // Owed (Phase 15c): the group with its settled ones open, a balance with an owed part and a
    // month's rent, an employer who paid part of it back, one the owner owes, a settled one; the
    // list filtered by a balance; the form's Owed type.
    {
      name: 'accounts-owed',
      path: '/accounts?group=lent',
      onPage: true,
      act: (page) => page.getByRole('button', { name: /^\d+ settled$/ }).click(),
    },
    { name: 'account-owed', path: `/accounts/${ids.homes}` },
    { name: 'account-owed-paid-back', path: `/accounts/${ids.co}` },
    { name: 'account-owed-negative', path: `/accounts/${ids.meera}` },
    { name: 'account-owed-settled', path: `/accounts/${ids.flatmate}` },
    { name: 'transactions-owed', path: `/transactions?accountId=${ids.co}` },
    {
      name: 'accounts-add-owed',
      path: '/accounts?new=1',
      act: async (page) => {
        await page.getByRole('dialog').getByLabel('Type').selectOption({ label: 'Owed' });
      },
    },
    // Investments (U12): All, the funds, sorted by P&L %, and the phone's sort sheet.
    { name: 'investments', path: '/investments' },
    { name: 'investments-funds', path: '/investments?type=mf' },
    { name: 'investments-sort-desc', path: '/investments?sort=pnl_pct' },
    {
      name: 'investments-sort-sheet',
      path: '/investments',
      onPage: true,
      act: async (page) => {
        const sort = page.getByRole('button', { name: /^Sort: / });
        if (await sort.isVisible()) {
          await sort.click();
          await expect(page.getByRole('dialog')).toBeVisible();
        }
      },
    },
    // A holding's page (U12.6), its Add trade and the Add instrument dialogs, the Kite check.
    { name: 'instrument', path: `/investments/${ids.instrument}` },
    {
      name: 'instrument-trade',
      path: `/investments/${ids.instrument}`,
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'Add trade' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      },
    },
    {
      name: 'instrument-new',
      path: '/investments',
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'Add instrument' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      },
    },
    { name: 'kite-check', path: '/investments/kite' },
    { name: 'budgets', path: '/budgets' },
    {
      name: 'budget-limit',
      path: '/budgets',
      onPage: true,
      act: async (page) => {
        // The row's button on a phone; the table's Edit button on the desktop.
        await page
          .locator('[data-testid="budget-row"][data-category="Food"]')
          .getByRole('button')
          .last()
          .click();
        await expect(page.getByRole('dialog', { name: 'Food' })).toBeVisible();
      },
    },
    { name: 'stats', path: '/stats' },
    // Stats (U13): the savings-rate view, last month's pane or sheet, the Custom period and the
    // Category filter's sheet.
    { name: 'stats-rate', path: '/stats?trend=rate' },
    {
      name: 'stats-month',
      path: `/stats?month=${lastMonth()}`,
      onPage: true,
      // A sheet on the phone, a pane beside the cards on the desktop.
      act: (page) => expect(page.getByTestId('stats-selection')).toBeVisible(),
    },
    // Session C: Where it went by month, a category's and a merchant's sheet or pane, a closed
    // month's Explain change and its Market part (U11's seed locks M−3…M−1, so M−2 has an
    // opening), and the first three months as imported (totals only, shaded).
    {
      name: 'stats-where-months',
      path: '/stats?where=months',
      onPage: true,
      act: (page) => page.getByTestId('chart-category-trend').scrollIntoViewIfNeeded(),
    },
    {
      name: 'stats-category',
      path: '/stats',
      onPage: true,
      act: async (page) => {
        await page.getByTestId('category-breakdown').getByRole('button').first().click();
        await expect(page.getByTestId('category-figures')).toBeVisible();
      },
    },
    {
      name: 'stats-merchant',
      path: '/stats',
      onPage: true,
      act: async (page) => {
        await page.getByTestId('merchant-list').getByRole('button').first().click();
        await expect(page.getByTestId('merchant-figures')).toBeVisible();
      },
    },
    {
      name: 'stats-explain',
      path: `/stats?month=${monthsAgo(2)}&explain=1`,
      onPage: true,
      act: (page) => expect(page.getByTestId('nw-bridge')).toBeVisible(),
    },
    {
      name: 'stats-explain-part',
      path: `/stats?month=${monthsAgo(2)}&explain=1`,
      onPage: true,
      act: async (page) => {
        await page.getByTestId('nw-bridge-market').click();
        await expect(page.getByTestId('nw-part')).toBeVisible();
      },
    },
    {
      name: 'stats-imported',
      path: '/stats',
      onPage: true,
      act: (page) => page.getByTestId('chart-net-worth').scrollIntoViewIfNeeded(),
      before: async (page) => {
        await page.route('**/api/reports**', async (route) => {
          const res = await route.fetch();
          const report = (await res.json()) as {
            months: { kind: string; bridge: { fxEffect: number | null } | null }[];
          };
          report.months.slice(0, 3).forEach((m) => {
            m.kind = 'imported';
            if (m.bridge) m.bridge = { ...m.bridge, fxEffect: null };
          });
          await route.fulfill({ json: report });
        });
      },
    },
    {
      name: 'stats-custom',
      path: '/stats',
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'Custom', exact: true }).click();
        await expect(page.getByRole('dialog', { name: 'Custom period' })).toBeVisible();
      },
    },
    {
      name: 'stats-filters',
      path: '/stats',
      onPage: true,
      act: async (page) => {
        await filterChip(page, 'Category').click();
        await expect(page.getByRole('dialog', { name: 'Category' })).toBeVisible();
      },
    },
    // Month close (U14): the checklist of a month left half-done four months back (a card ₹450
    // off, prices fetched), at its Gaps, and Record as unaccounted's sheet.
    { name: 'month-close', path: `/months/${monthsAgo(4)}/close` },
    { name: 'month-close-gaps', path: `/months/${monthsAgo(4)}/close?section=gaps` },
    {
      name: 'month-close-record',
      path: `/months/${monthsAgo(4)}/close?section=gaps`,
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'Record as unaccounted' }).click();
        await expect(page.getByRole('dialog', { name: /^Record .* as unaccounted/ })).toBeVisible();
      },
    },
    // Ready to lock, but an entry waits (13e); without its gap only in this page's answers.
    {
      name: 'month-close-sync-first',
      path: `/months/${monthsAgo(4)}/close`,
      onPage: true,
      before: async (page) => {
        await page.route(`**/api/months/${monthsAgo(4)}`, async (route) => {
          if (route.request().method() !== 'GET') return route.fallback();
          const month = (await (await route.fetch()).json()) as LiveMonthDetail;
          for (const a of month.tally.accounts) {
            a.actual = a.expected;
            a.unaccounted = 0;
          }
          await route.fulfill({ json: { ...month, canLock: true } });
        });
      },
      act: async (page) => entryElsewhere(page),
    },
    // A gap that a later balance reset already covers (11g), only in this page's answers.
    ...(['balances', 'gaps'] as const).map((section) => ({
      name: `month-close-covered-${section}`,
      path: `/months/${monthsAgo(4)}/close?section=${section}`,
      onPage: true,
      before: async (page: Page) => {
        await page.route(`**/api/months/${monthsAgo(4)}`, async (route) => {
          if (route.request().method() !== 'GET') return route.fallback();
          const month = (await (await route.fetch()).json()) as LiveMonthDetail;
          const row = month.tally.accounts.find((a) => a.unaccounted)!;
          const entry = {
            id: '0194f000-0000-7000-8000-000000000009',
            date: dayOf(9),
            effect: row.unaccounted!,
            note: 'Balance reset: Bank app',
            monthEnd: false,
            locked: false,
          };
          await route.fulfill({
            json: {
              ...month,
              coveredGaps: [{ accountId: row.accountId, entry, remaining: 0 }],
            },
          });
        });
      },
      act: async (page: Page) => {
        const note = page.getByTestId('covered-gap').last();
        await expect(note).toBeVisible();
        await note.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      },
    })),
    { name: 'months', path: '/months' },
    // The list's folded groups (the seed has neither): two months of last year beyond the recent
    // twelve and three imported months, both groups open. Then the /months/close entry.
    {
      name: 'months-years',
      path: '/months',
      onPage: true,
      before: async (page) => {
        await page.route('**/api/months', async (route) => {
          if (route.request().method() !== 'GET') return route.fallback();
          const items = (await (await route.fetch()).json()) as {
            month: string;
            status: string;
            kind: string;
            headline: { cashAssetEq: number } | null;
          }[];
          const model = items.find((i) => i.status === 'locked' && i.headline) ?? items[0]!;
          const at = (month: string, kind: string, cash: number) => ({
            ...model,
            month,
            kind,
            status: 'locked',
            headline: model.headline ? { ...model.headline, cashAssetEq: cash } : null,
          });
          const cash = model.headline?.cashAssetEq ?? 0;
          await route.fulfill({
            json: [
              ...items,
              at(monthsAgo(14), 'full', Math.round(cash * 0.9)),
              at(monthsAgo(15), 'full', Math.round(cash * 0.88)),
              at('2019-06', 'snapshot_only', 4_20_000_00),
              at('2019-05', 'snapshot_only', 4_05_000_00),
              at('2019-04', 'snapshot_only', 3_98_000_00),
            ],
          });
        });
      },
      act: async (page) => {
        for (const group of await page
          .locator('[data-testid="month-year"], [data-testid="months-imported"]')
          .all()) {
          await group.locator('summary').click();
        }
        await expect(page.getByTestId('months-imported')).toHaveAttribute('open', '');
      },
    },
    { name: 'months-close-entry', path: '/months/close' },
    { name: 'month', path: `/months/${thisMonth()}` },
    // A month's page (U14.3): the review of a locked month (M−2: M−3 is its opening, a ₹1,200
    // gap left unexplained), its Details open, and the half-done month four back.
    {
      name: 'month-review',
      path: `/months/${monthsAgo(2)}`,
      onPage: true,
      act: (page) => expect(page.getByTestId('review-headline')).toBeVisible(),
    },
    {
      name: 'month-review-details',
      path: `/months/${monthsAgo(2)}`,
      onPage: true,
      act: async (page) => {
        await expect(page.getByTestId('review-headline')).toBeVisible();
        await page.getByText('Details', { exact: true }).click();
        await page.getByText('Details', { exact: true }).scrollIntoViewIfNeeded();
      },
    },
    { name: 'month-open', path: `/months/${monthsAgo(4)}` },
    { name: 'more', path: '/more' },
    { name: 'not-found', path: '/nope' },
    // Categories (U15): the tree with this month's figures, Income, Edit mode, a category's sheet
    // (a side panel on the desktop) and Add with the name suggestions.
    { name: 'categories', path: '/more/categories' },
    { name: 'categories-income', path: '/more/categories?kind=income' },
    {
      name: 'categories-edit',
      path: '/more/categories',
      onPage: true,
      act: (page) => page.getByRole('button', { name: 'Edit', exact: true }).click(),
    },
    {
      name: 'category-sheet',
      path: '/more/categories',
      onPage: true,
      act: (page) =>
        page
          .getByRole('button', { name: /^Food(?!\p{L}| [\p{L}&])/u })
          .first()
          .click(),
    },
    {
      name: 'category-add-hint',
      path: '/more/categories',
      onPage: true,
      act: async (page) => {
        await page.getByRole('button', { name: 'Add', exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel('Inside').selectOption({ label: 'Food' });
        await dialog.getByLabel('Name').fill('Fu');
        await expect(dialog.getByRole('button', { name: 'Fuel · Transport' })).toBeVisible();
      },
    },
    // Import statement (Phase 11f).
    ...statementScreens,
    // From the close of the month left half-done: its closing balance.
    {
      name: 'statements-closing',
      path: `/statements?accountId=${ids.savings}&month=${monthsAgo(4)}`,
      onPage: true,
      act: async (page) => {
        await expect(page.getByTestId('statement-hint')).toBeVisible();
        await pickStatement(
          page,
          hdfcBankGrid({
            from: `${monthsAgo(4)}-01`,
            to: `${monthsAgo(3)}-05`,
            opening: 1_00_000_00,
            number: '10000004821',
            rows: [{ date: `${monthsAgo(4)}-06`, amount: -1_460_00, text: upi('CITY MALL', 11) }],
          }),
        );
        await page.getByTestId('statement-item').getByRole('checkbox').uncheck();
        await expect(page.getByTestId('closing-balance')).toBeVisible();
        await page
          .getByTestId('closing-balance')
          .evaluate((el) => el.scrollIntoView({ block: 'center' }));
      },
    },
    // Settings, Backup & export and System status (U15): How to restore and Recent runs open.
    { name: 'settings', path: '/more/settings' },
    { name: 'backup', path: '/more/backup' },
    {
      name: 'backup-restore',
      path: '/more/backup',
      onPage: true,
      act: async (page) => {
        await page.getByText('How to restore', { exact: true }).click();
        await page.getByText('How to restore', { exact: true }).scrollIntoViewIfNeeded();
      },
    },
    { name: 'system', path: '/more/system' },
    {
      name: 'system-runs',
      path: '/more/system',
      onPage: true,
      act: async (page) => {
        await page.getByText(/^Recent runs \(\d+\)$/).click();
        await page.getByText(/^Recent runs/).scrollIntoViewIfNeeded();
      },
    },
    { name: 'palette', path: '/', press: 'ControlOrMeta+k' },
    { name: 'keys', path: '/', press: 'Shift+?' },
    { name: 'gallery', path: '/dev/gallery' },
    // Panels open over the gallery: a sheet on the phone, a dialog or side panel on the desktop.
    ...['fit', 'detents', 'side', 'dirty', 'confirm'].map((open) => ({
      name: `gallery-panel-${open}`,
      path: `/dev/gallery?only=panels&open=${open}`,
    })),
    { name: 'gallery-currency', path: '/dev/gallery?only=money-input&open=currency' },
    { name: 'gallery-category-icon', path: '/dev/gallery?only=category-icon' },
    { name: 'gallery-institution-logo', path: '/dev/gallery?only=institution-logo' },
    // The account card (U10): rows, tiles, heroes and the month-end trend.
    { name: 'gallery-account-card', path: '/dev/gallery?only=account-card' },
    // Net worth's parts (U11): the hero, the composition and the waterfall's states.
    { name: 'gallery-net-worth', path: '/dev/gallery?only=net-worth' },
    // The Investments page's parts (U12): figures, rows in every flag state, the Mac's table.
    { name: 'gallery-investments', path: '/dev/gallery?only=investments' },
    // Stats' parts (U13): the period control, key figures, readouts and breadcrumbs.
    { name: 'gallery-stats', path: '/dev/gallery?only=stats' },
    // The Inbox's cards (U8): one per chip state; the swipe row's full swipe.
    { name: 'gallery-inbox-cards', path: '/dev/gallery?only=inbox-cards' },
    { name: 'gallery-swipe-row', path: '/dev/gallery?only=swipe-row' },
    // The Add form's parts (U7): keypad, category picker, chips; and its account and date sheets.
    { name: 'gallery-add-form', path: '/dev/gallery?only=add-form-parts' },
    ...['account', 'date'].map((open) => ({
      name: `gallery-add-${open}`,
      path: `/dev/gallery?only=add-form-parts&open=${open}`,
    })),
  ];
}
