/**
 * Phase 11f (SPEC §6.8): importing a bank statement. Each row is matched, new, waiting in the
 * Inbox or to check; Add records what the review showed and Undo takes it all back; the same file
 * again has nothing to add; a transfer already seen from the other bank isn't added twice; every
 * refusal says what to do; a failure half-way goes on without doubling. Nothing of the statement
 * leaves the device before Add. The balance is compared and can be reset from the review, a month
 * takes its closing balance from a statement, and a gap that a later reset already covers moves to
 * its month (Phase 11g, SPEC v0.58). Synthetic accounts, statements and messages only (R10).
 */
import { expect, test, type Page, type Request } from '@playwright/test';
import {
  hdfcBankGrid,
  sbiGrid,
  workbook,
  type BuildRow,
  type FileFormat,
  type Grid,
} from '../packages/parsers/test/statements/build';
import {
  accountChip,
  closeRow,
  enterBalance,
  expectToast,
  importMonth,
  openAccount,
  pickCategory,
} from './helpers';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({ timezoneId: 'Asia/Kolkata', viewport: { width: 1440, height: 900 } });

/** `n` days ago in Kolkata, YYYY-MM-DD. */
const day = (n: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() - n * 86_400_000),
  );
const MON = (date: string) =>
  new Date(`${date}T12:00:00Z`)
    .toLocaleString('en', { month: 'short', timeZone: 'UTC' })
    .toUpperCase();

const SAVINGS = 'E2E SM Savings';
const SBI = 'E2E SM State Bank';
const BULK = 'E2E SM Bulk';
const ids: Record<string, string> = {};
interface Transaction {
  merchant: string | null;
  note: string | null;
  amount: number;
  amountIsEstimate: boolean;
}

const OPENING = 10_000_00;
const upi = (shop: string, ref: string) => `UPI-${shop}-TESTSHOP@OKTEST-ZZZZ0000002-${ref}-TEST`;
/** The statement of the main tests: eight rows, one of each kind. */
const ROWS: BuildRow[] = [
  { date: day(9), amount: -250_00, text: upi('E2E SM CAFE', '611111111101') },
  {
    date: day(8),
    amount: -3000_00,
    text: 'IMPS-611111111102-ASHA TESTER-SBIN-XXXXXXX2718-SAVE',
  },
  { date: day(7), amount: -480_00, text: upi('E2E SM QUILLS', '611111111103') },
  { date: day(6), amount: -75_50, text: upi('E2E SM ZORBAX', '611111111104') },
  { date: day(5), amount: 12_34, text: 'INTEREST PAID TILL TODAY' },
  { date: day(4), amount: -640_00, text: upi('E2E SM WIDGETS', '611111111105') },
  { date: day(3), amount: -1010_00, text: 'POS 400000XXXXXX4321 E2E SM ABROAD POS DEBIT' },
  { date: day(2), amount: -333_00, text: 'CHQ PAID 000123' },
];
const total = (rows: readonly BuildRow[]) => rows.reduce((sum, r) => sum + r.amount, 0);
const hdfc = (rows: readonly BuildRow[], from: number, opening = OPENING, number = '31410003141') =>
  hdfcBankGrid({ from: day(from), to: day(0), opening, rows: [...rows], number });

async function pick(page: Page, grid: Grid, format: FileFormat = 'xls') {
  await page.getByTestId('statement-file').setInputFiles({
    name: `statement.${format}`,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await workbook(grid, format)),
  });
}
async function open(page: Page, grid: Grid, format: FileFormat = 'xls') {
  await page.goto('/statements');
  await pick(page, grid, format);
}

const row = (page: Page, text: string) =>
  page
    .getByTestId('statement-item')
    .or(page.getByTestId('statement-check'))
    .filter({ hasText: text });
const counts = (page: Page) => page.getByTestId('statement-counts');

/** Set one category for every row that needs one. */
async function categorizeAll(page: Page, n: number) {
  await page.getByRole('button', { name: `Set category for ${n}…` }).click();
  const sheet = page.getByRole('dialog', { name: 'Category' });
  await pickCategory(sheet, 'Groceries');
  await expect(sheet).toBeHidden();
}

async function get<T>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(`/api${path}`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as T;
}
const balance = async (page: Page, name: string) =>
  (await get<{ id: string; balance: number }[]>(page, '/accounts')).find((a) => a.id === ids[name])!
    .balance;
const pending = async (page: Page) =>
  (await get<{ messages: { status: string }[] }>(page, '/inbox')).messages.filter(
    (m) => m.status === 'pending',
  ).length;
const ledger = (page: Page, name: string) =>
  get<Transaction[]>(page, `/transactions?accountId=${ids[name]}&from=${day(40)}&to=${day(0)}`);

async function post(page: Page, path: string, data: unknown) {
  const res = await page.request.post(`/api${path}`, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as { id: string };
}

test('setup: accounts, transactions recorded by hand and a message waiting', async ({ page }) => {
  // Whatever earlier specs left waiting.
  const { messages } = await get<{ messages: { id: string; status: string }[] }>(page, '/inbox');
  const waiting = messages.filter((m) => m.status === 'pending').map((m) => m.id);
  if (waiting.length > 0)
    await page.request.post('/api/inbox/ignore', { data: { messageIds: waiting } });

  for (const [name, institution, last4, openingBalance] of [
    [SAVINGS, 'HDFC Bank', '3141', OPENING],
    [SBI, 'State Bank of India', '2718', 0],
    [BULK, 'HDFC Bank', '1618', 0],
  ] as const) {
    const account = await post(page, '/accounts', {
      name,
      type: 'bank',
      institution,
      last4,
      currency: 'INR',
      openingBalance,
      openingDate: day(40),
    });
    ids[name] = account.id;
  }
  const categories = await get<{ id: string; name: string }[]>(page, '/categories');
  const categoryId = categories.find((c) => c.name === 'Groceries')!.id;
  const spend = (amount: number, daysAgo: number, merchant: string, over = {}) =>
    post(page, '/transactions', {
      type: 'expense',
      accountId: ids[SAVINGS],
      amount,
      categoryId,
      date: day(daysAgo),
      merchant,
      ...over,
    });
  await spend(250_00, 10, 'E2E SM Cafe');
  await spend(1000_00, 3, 'E2E SM Abroad', {
    originalAmount: 12_00,
    originalCurrency: 'USD',
    amountIsEstimate: true,
  });
  await spend(333_00, 7, 'E2E SM Cheque');
  await spend(99_00, 0, 'E2E SM Not Posted');

  const [y, , d] = day(4).split('-') as [string, string, string];
  await post(page, '/inbox', {
    messages: [
      {
        channel: 'paste',
        sender: 'HDFCBK',
        body: `UPDATE: INR 640.00 debited from HDFC Bank XX3141 on ${d}-${MON(day(4))}-${y.slice(2)}. Info: UPI-611111111105-E2E SM WIDGETS. Avl bal:INR 5,000.00`,
      },
    ],
  });
  expect(await pending(page)).toBe(1);
});

test('the review shows what will be added, Add records it and Undo takes it back', async ({
  page,
}) => {
  const sent: Request[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/')) sent.push(r);
  });
  await open(page, hdfc(ROWS, 10));

  const summary = page.getByTestId('statement-summary');
  await expect(summary).toContainText(SAVINGS);
  await expect(summary).toContainText('The figures add up');
  await expect(counts(page)).toHaveText('8 rows · 1 already in the app · 5 to add · 2 to check');

  // Complete rows are ready; the others say what they need. Nothing is decided for the owner.
  await expect(row(page, '3,000').getByRole('checkbox')).toBeChecked();
  await expect(row(page, SBI)).toHaveCount(1);
  await expect(row(page, '12.34').getByRole('checkbox')).toBeChecked();
  await expect(row(page, 'E2E SM QUILLS').getByRole('checkbox')).toBeDisabled();
  await expect(
    row(page, 'E2E SM QUILLS').getByRole('button', { name: 'Category? Pick' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add 2', exact: true })).toBeEnabled();
  await expect(page.getByTestId('statement-app-only')).toHaveCount(1);
  await expect(page.getByTestId('statement-app-only')).toContainText('May post later');

  await categorizeAll(page, 3);
  await expect(page.getByRole('button', { name: 'Add 5', exact: true })).toBeEnabled();
  await expect(row(page, 'From the Inbox')).toHaveCount(1);
  await expect(row(page, 'From the Inbox')).toContainText('640');
  await expect(row(page, 'the app estimated')).toContainText('Bank charged ₹1,010');
  await page.getByRole('button', { name: 'Use the bank’s amount' }).click();
  await page.getByRole('button', { name: 'Same transaction' }).click();

  // The statement hasn't left the device: only reads so far, with days and an account in them.
  expect(sent.filter((r) => r.method() !== 'GET').map((r) => r.url())).toEqual([]);
  for (const r of sent) {
    expect(r.postData()).toBeNull();
    expect(decodeURIComponent(r.url())).not.toMatch(/SM CAFE|QUILLS|6111111111|3141/);
  }

  const before = {
    balance: await balance(page, SAVINGS),
    rows: (await ledger(page, SAVINGS)).length,
  };
  await page.getByRole('button', { name: 'Add 5, save 2 changes' }).click();
  const done = page.getByTestId('statement-done');
  await expect(done).toContainText('5 added and 2 changes saved');
  const card = page.getByTestId('balance-card');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  await expect(card).toContainText('1 in the app, not on the statement+₹99');
  await expect(card).toContainText('It matches once the recent payment posts.');
  await expect(card.getByRole('button', { name: 'Reset balance' })).toHaveCount(0);
  // The bank's closing balance, less the payment it hasn't posted yet.
  expect(await balance(page, SAVINGS)).toBe(OPENING + total(ROWS) - 99_00);
  expect(await balance(page, SBI)).toBe(3000_00);
  expect(await pending(page)).toBe(0);
  const saved = await ledger(page, SAVINGS);
  expect(saved).toHaveLength(before.rows + 5);
  expect(saved.find((t) => t.merchant === 'E2E SM Abroad')).toMatchObject({
    amount: 1010_00,
    amountIsEstimate: false,
  });

  await done.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectToast(page, 'Undone');
  await expect(counts(page)).toHaveText('8 rows · 1 already in the app · 5 to add · 2 to check');
  expect(await balance(page, SAVINGS)).toBe(before.balance);
  expect(await balance(page, SBI)).toBe(0);
  expect(await pending(page)).toBe(1);

  // The choices are still there: once more, for the tests below.
  await page.getByRole('button', { name: 'Add 5, save 2 changes' }).click();
  await expect(done).toContainText('5 added and 2 changes saved');
  await done.getByRole('link', { name: 'Open the account' }).click();
  await expect(page.getByRole('heading', { name: SAVINGS }).first()).toBeVisible();
});

test('the same statement again, as .xlsx, has nothing to add', async ({ page }) => {
  await open(page, hdfc(ROWS, 10), 'xlsx');
  await expect(page.getByTestId('statement-nothing')).toHaveText(
    'All 8 rows are already in the app',
  );
  await expect(page.getByTestId('statement-item')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Add/ })).toHaveCount(0);
  const matched = page.getByTestId('statement-matched-list');
  await matched.locator('summary').click();
  await expect(matched.getByTestId('statement-matched')).toHaveCount(8);
  // The last imports, on the first page.
  await page.getByRole('button', { name: 'Another file' }).click();
  await expect(page.getByRole('region', { name: 'Last imports' })).toContainText(SAVINGS);
});

test('an overlapping statement offers only its new rows', async ({ page }) => {
  const later = ROWS.slice(4);
  const more = [
    ...later,
    { date: day(0), amount: -55_00, text: upi('E2E SM CAFE', '611111111199') },
  ];
  await open(page, hdfc(more, 5, OPENING + total(ROWS.slice(0, 4))));
  await expect(counts(page)).toHaveText('5 rows · 4 already in the app · 1 to add');
  // A shop the app knows by now comes with its category.
  await expect(row(page, '55').getByRole('checkbox')).toBeChecked();
});

test('the other bank’s statement finds the transfer recorded from the first', async ({ page }) => {
  await open(
    page,
    sbiGrid({
      from: day(12),
      to: day(0),
      opening: 0,
      number: '10000002718',
      rows: [
        {
          date: day(8),
          amount: 3000_00,
          text: 'DEP TFR IMPS/611111111102/HDFC-XX3141/SAVE AT 01234 TEST BRANCH',
        },
      ],
    }),
  );
  await expect(page.getByTestId('statement-summary')).toContainText(SBI);
  await expect(page.getByTestId('statement-nothing')).toHaveText(
    'The only row is already in the app',
  );
});

test('a refused file says why and what to do next', async ({ page }) => {
  await page.goto('/statements');
  const refusal = page.getByTestId('statement-refusal');

  await pick(page, [['Shopping list'], ['Milk', 2]], 'xlsx');
  await expect(refusal).toContainText(/Excel|statement/);

  // A figure changed in a copy: the rows don't add up.
  const grid = hdfc(ROWS, 10);
  const changed = grid.map((r) => (r[1] === ROWS[2]!.text ? r.with(4, 999) : r));
  await pick(page, changed);
  await expect(refusal).toContainText('Download it from your bank again');

  await page.getByTestId('statement-file').setInputFiles({
    name: 'statement.numbers',
    mimeType: 'application/octet-stream',
    buffer: numbersFile(),
  });
  await expect(refusal).toContainText('Excel file your bank');
  await expect(page.getByRole('button', { name: 'Choose another file' })).toBeEnabled();

  // And the right one opens from here.
  await pick(page, hdfc(ROWS, 10));
  await expect(page.getByTestId('statement-summary')).toBeVisible();
});

test('a period of imported months is a normal answer', async ({ page }) => {
  await page.route('**/api/months', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const months = (await (await route.fetch()).json()) as unknown[];
    const imported = ['2025-02', '2025-03'].map((month) => ({
      month,
      status: 'locked',
      lockedAt: null,
      kind: 'snapshot_only',
      combinedInto: null,
      headline: null,
    }));
    await route.fulfill({ json: [...months, ...imported] });
  });
  await open(
    page,
    hdfcBankGrid({
      from: '2025-02-16',
      to: '2025-03-15',
      opening: OPENING,
      number: '31410003141',
      rows: [
        { date: '2025-02-20', amount: -100_00, text: upi('E2E SM OLD', '611111111201') },
        { date: '2025-03-02', amount: -200_00, text: upi('E2E SM OLD', '611111111202') },
      ],
    }),
  );
  await expect(page.getByTestId('statement-nothing')).toContainText('Nothing to add');
  await expect(counts(page)).toHaveText('2 rows · 2 in closed months');
  const closed = page.getByTestId('statement-closed-list');
  await closed.locator('summary').click();
  await expect(closed).toContainText('February 2025 was imported');
  await expect(page.getByRole('button', { name: /^Add/ })).toHaveCount(0);
});

test('a failure half-way keeps what was saved and goes on with the rest', async ({ page }) => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    date: day(20 - Math.floor(i / 2)),
    amount: -(1000_00 + i),
    text: upi(`E2E SM VQX${i}`, String(622_222_220_000 + i)),
  }));
  await open(page, hdfc(rows, 21, 0, '16180001618'));
  await expect(counts(page)).toHaveText('30 rows · 30 to add');
  await categorizeAll(page, 30);

  let posts = 0;
  await page.route('**/api/statements/import', async (route) => {
    posts += 1;
    // The second request never arrives; the third is stored, but its answer is lost.
    if (posts === 2) await route.abort('failed');
    else if (posts === 3) {
      await route.fetch();
      await route.abort('failed');
    } else await route.continue();
  });
  await page.getByRole('button', { name: 'Add 30', exact: true }).click();
  const notice = page.getByTestId('statement-notice');
  await expect(notice).toContainText('25 of 30 saved');
  await expect(notice).toContainText('Press Add to continue with the rest');
  await page.getByRole('button', { name: 'Add 5', exact: true }).click();
  await expect(page.getByTestId('statement-done')).toContainText('30 added');
  expect(await ledger(page, BULK)).toHaveLength(30);
  expect(await balance(page, BULK)).toBe(total(rows));

  // It was one import: one Undo.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectToast(page, 'Undone');
  expect(await ledger(page, BULK)).toHaveLength(0);
});

const FRESH: BuildRow[] = [
  { date: day(3), amount: -111_00, text: upi('E2E SM CAFE', '633333333301') },
  { date: day(2), amount: -222_00, text: upi('E2E SM CAFE', '633333333302') },
  { date: day(1), amount: -444_00, text: upi('E2E SM VQZ', '633333333303') },
];

test('leaving with ticked rows asks first', async ({ page }) => {
  await open(page, hdfc(FRESH, 5, 0, '16180001618'));
  await expect(page.getByRole('button', { name: 'Add 2', exact: true })).toBeEnabled();
  await page.getByRole('navigation').getByRole('link', { name: 'Home' }).first().click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('aren’t in the app yet');
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByTestId('statement-item')).toHaveCount(3);
  // A row's details, and a choice given, are asked about before another file too.
  await row(page, '222').getByRole('checkbox').uncheck();
  await page.getByRole('button', { name: 'Another file' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: 'Choose a statement' })).toBeVisible();
});

test('the Mac with the keyboard only', async ({ page }) => {
  await open(page, hdfc(FRESH, 5, 0, '16180001618'));
  await expect(page.getByTestId('statement-item')).toHaveCount(3);
  const focused = page.locator('[data-review-row]:focus-within');

  // Newest first: the shop without a category. Space opens its picker.
  await page.keyboard.press('j');
  await expect(focused).toContainText('E2E SM VQZ');
  await page.keyboard.press('Space');
  const category = page.getByRole('dialog', { name: 'Category' });
  await expect(category).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(category).toBeHidden();

  await page.keyboard.press('j');
  await expect(focused).toContainText('222');
  const tick = focused.getByRole('checkbox');
  await expect(tick).toBeChecked();
  await page.keyboard.press('Space');
  await expect(tick).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(tick).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(focused).toContainText('111');

  // Enter opens the row: another type, then a note.
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog').filter({ hasText: 'On the statement' });
  await expect(sheet).toContainText('₹111');
  await sheet.getByLabel('Note').fill('With the team');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByTestId('statement-done')).toContainText('2 added');
  await expect(page.getByTestId('statement-done')).toContainText('1 row was left out');
  const saved = await ledger(page, BULK);
  expect(saved.map((t) => t.note)).toContain('With the team');
});

test('on a phone, from the account: a row becomes a transfer, with nothing off the screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openAccount(page, BULK);
  await page.getByTestId('account-actions').getByRole('link', { name: 'Statement' }).click();
  await expect(page).toHaveURL(/\/statements\?accountId=/);
  await pick(page, hdfc(FRESH, 5, 0, '16180001618'));
  await expect(counts(page)).toHaveText('3 rows · 2 already in the app · 1 to add');

  await page.getByTestId('statement-row').click();
  const sheet = page.getByRole('dialog').filter({ hasText: 'On the statement' });
  await sheet.getByRole('radio', { name: 'Transfer' }).click();
  await accountChip(page, 'To').click();
  // By key: with the accounts of earlier specs, its row can be below the half-open sheet.
  await page
    .getByRole('dialog', { name: 'To', exact: true })
    .getByRole('button')
    .filter({ hasText: SBI })
    .press('Enter');
  await expect(accountChip(page, 'To')).toContainText(SBI);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();

  // The button stays within reach, and the page doesn't scroll sideways.
  const add = page.getByTestId('add-bar').getByRole('button', { name: 'Add 1', exact: true });
  await expect(add).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const before = await balance(page, SBI);
  await add.click();
  await expect(page.getByTestId('statement-done')).toContainText('1 added');
  expect(await balance(page, SBI)).toBe(before + 444_00);
});

test('it opens from More, the Inbox and ⌘K', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1, name: 'Import statement' });
  await page.goto('/inbox');
  await page.getByRole('main').getByRole('link', { name: 'Import statement' }).click();
  await expect(title).toBeVisible();
  await page.goto('/more');
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Import statement/ })
    .click();
  await expect(title).toBeVisible();
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+k');
  const palette = page.getByRole('dialog', { name: 'Go to' });
  await expect(palette).toBeVisible();
  await page.keyboard.type('statement');
  await expect(palette.getByRole('option').first()).toHaveText(/Import statement/);
  await page.keyboard.press('Enter');
  await expect(title).toBeVisible();
});

// ---------- The balance, the month close, and a gap a later reset covers (Phase 11g) ----------

/** `YYYY-MM`, `n` months from this one. */
const month = (n: number) => {
  const [y, m] = day(0).split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const LAST = month(-1);
const monthEnd = (m: string) => {
  const [y, mm] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
};
const LAST_NAME = new Date(`${LAST}-15T12:00:00Z`).toLocaleString('en', {
  month: 'long',
  timeZone: 'UTC',
});

/** A bank account from last month on, whose actual balance the month before is known. */
async function closedAccount(page: Page, name: string, last4: string, opening: number, before = 0) {
  const { id } = await post(page, '/accounts', {
    name,
    type: 'bank',
    institution: 'HDFC Bank',
    last4,
    currency: 'INR',
    openingBalance: opening,
    openingDate: `${LAST}-01`,
  });
  ids[name] = id;
  if (before !== 0) {
    const res = await page.request.put(`/api/months/${month(-2)}/snapshots`, {
      data: { balances: [{ accountId: id, balance: before }] },
    });
    expect(res.ok(), await res.text()).toBe(true);
  }
  return id;
}
interface Tally {
  tally: { accounts: { accountId: string; expected: number; unaccounted: number | null }[] };
}
const tallyRow = async (page: Page, m: string, name: string) =>
  (await get<Tally>(page, `/months/${m}`)).tally.accounts.find((a) => a.accountId === ids[name])!;

test('what no row explains is reset from the review, which isn’t lost on the way', async ({
  page,
}) => {
  const NAME = 'E2E SM Reset';
  // Like an imported account: it starts at 0, and was closed at ₹5,000 two months ago.
  await closedAccount(page, NAME, '1442', 0, 5000_00);
  const rows = [
    { date: day(0), amount: -200_00, text: 'CHQ PAID 000124' },
    { date: day(0), amount: -50_00, text: upi('E2E SM VQR', '644444444401') },
  ];
  const categories = await get<{ id: string; name: string }[]>(page, '/categories');
  await post(page, '/transactions', {
    type: 'expense',
    accountId: ids[NAME],
    amount: 200_00,
    categoryId: categories.find((c) => c.name === 'Groceries')!.id,
    date: day(0),
  });
  await open(page, hdfc(rows, 0, 4700_00, '14420001442'));
  await expect(counts(page)).toHaveText('2 rows · 1 already in the app · 1 to add');
  const card = page.getByTestId('balance-card');
  const sum = card.getByTestId('balance-sum');
  await expect(sum).toContainText('-₹200');
  await expect(sum).toContainText('1 row not in the app yet−₹50');
  await expect(sum).toContainText('Starting balance is off+₹5,000');
  await expect(sum).toContainText('Not explained−₹300');
  await expect(sum).toContainText('₹4,450');

  // Once a row is ticked, it goes first.
  const reset = card.getByRole('button', { name: 'Reset balance' });
  await row(page, 'E2E SM VQR').getByRole('button', { name: 'Category? Pick' }).click();
  const sheet = page.getByRole('dialog', { name: 'Category' });
  await pickCategory(sheet, 'Groceries');
  await expect(sheet).toBeHidden();
  await expect(card.getByTestId('balance-after')).toContainText('₹4,700 less than the bank');
  await expect(card).toContainText('Add the ticked rows first');
  await expect(reset).toHaveCount(0);

  // Left out, it stays out of the reset too: ₹4,450 without its −₹50.
  await row(page, 'E2E SM VQR').getByRole('checkbox').uncheck();
  await reset.click();
  const dialog = page.getByRole('dialog', { name: `Reset balance: ${NAME}` });
  await expect(dialog.getByLabel('Balance', { exact: true })).toHaveValue('4500.00');
  await expect(dialog.getByLabel('On', { exact: true })).toHaveValue(day(0));
  await expect(dialog.getByLabel('Reason')).toHaveValue(/^Balance per statement, \d/);
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    'Starting balance corrected by ₹5,000. ₹300 recorded as unaccounted spending.',
  );

  // A month linked from the sheet asks before the review goes.
  await dialog.getByTestId('value-unclosed').getByRole('link').click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('will be lost');
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(ask).toBeHidden();
  await expect(page).toHaveURL(/\/statements/);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Balance', { exact: true })).toHaveValue('4500.00');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog).toBeHidden();
  await expect(sum).not.toContainText('Not explained');
  await expect(card).toContainText('there is nothing to reset');
  await expect(row(page, 'E2E SM VQR').getByRole('checkbox')).not.toBeChecked();

  await row(page, 'E2E SM VQR').getByRole('checkbox').check();
  await expect(card.getByTestId('balance-after')).toContainText('the same as the bank');
  await page.getByRole('button', { name: 'Add 1', exact: true }).click();
  await expect(page.getByTestId('statement-done')).toContainText('1 added');
  await expect(card).toContainText('The app matches the bank: ₹4,450');
  expect(await balance(page, NAME)).toBe(4450_00);
});

test('an entry recorded as unaccounted before is named, not reset once more', async ({ page }) => {
  const NAME = 'E2E SM Entry';
  await closedAccount(page, NAME, '1443', 1000_00, 1000_00);
  const { transaction } = (await (
    await page.request.post(`/api/accounts/${ids[NAME]}/value`, {
      data: { date: day(0), balance: 940_00, note: 'Bank app' },
    })
  ).json()) as { transaction: { id: string } };
  const rows = [{ date: day(0), amount: -60_00, text: upi('E2E SM CAFE', '644444444402') }];
  await open(page, hdfc(rows, 0, 1000_00, '14430001443'));
  await page.getByRole('button', { name: 'Add 1', exact: true }).click();
  await expect(page.getByTestId('statement-done')).toContainText('1 added');
  const card = page.getByTestId('balance-card');
  await expect(card).toContainText('₹60 was recorded as unaccounted');
  await expect(card.getByRole('button', { name: 'Reset balance' })).toHaveCount(0);
  await expect(card.getByRole('link', { name: 'Open the entry' })).toHaveAttribute(
    'href',
    `/transactions/${transaction.id}`,
  );
  const gone = await page.request.delete(`/api/transactions/${transaction.id}`);
  expect(gone.ok()).toBe(true);
  expect(await balance(page, NAME)).toBe(940_00);
});

test('closing a month: Import statement gives its closing balance', async ({ page }) => {
  const NAME = 'E2E SM Close';
  await closedAccount(page, NAME, '1444', 1000_00);
  const close = `/months/${LAST}/close`;
  const statement = (to: string) =>
    hdfcBankGrid({
      from: `${LAST}-01`,
      to,
      opening: 1000_00,
      number: '14440001444',
      rows: [{ date: `${LAST}-10`, amount: -250_00, text: upi('E2E SM CAFE', '644444444403') }],
    });
  await page.goto(close);
  await closeRow(page, NAME).getByRole('link', { name: 'Import statement' }).click();
  await expect(page).toHaveURL(new RegExp(`accountId=${ids[NAME]}&month=${LAST}$`));
  await expect(page.getByTestId('statement-hint')).toContainText(`${LAST_NAME}’s closing balance`);

  // One that stops earlier can't give it.
  await pick(page, statement(`${LAST}-20`));
  await expect(page.getByTestId('statement-item')).toHaveCount(1);
  await row(page, '250').getByRole('checkbox').uncheck();
  await expect(page.getByTestId('closing-not-covered')).toContainText(`${LAST_NAME}’s`);
  await page.getByRole('button', { name: 'Another file' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();

  await pick(page, statement(monthEnd(LAST)));
  await page.getByRole('button', { name: 'Add 1', exact: true }).click();
  await expect(page.getByTestId('statement-done')).toContainText('1 added');
  const closing = page.getByTestId('closing-balance');
  const saved = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/snapshots'));
  await closing.getByRole('button', { name: `Use ₹750 as ${LAST_NAME}’s closing balance` }).click();
  expect((await saved).postDataJSON()).toEqual({
    balances: [{ accountId: ids[NAME], balance: 750_00, source: 'statement' }],
  });
  await expect(closing).toContainText(`₹750 is ${LAST_NAME}’s closing balance`);
  await closing.getByRole('link', { name: `Open ${LAST_NAME}’s close` }).click();
  await expect(page).toHaveURL(new RegExp(`${close}\\?section=balances$`));
  await expect(closeRow(page, NAME)).toContainText('Matched');
  await expect(closeRow(page, NAME).getByRole('link', { name: 'Import statement' })).toHaveCount(0);
});

test('missing last month, reset this month, then last month closed: it counts once', async ({
  page,
}) => {
  const NAME = 'E2E SM Order';
  await closedAccount(page, NAME, '1445', 5000_00, 5000_00);
  const adjustments = async () =>
    (
      await get<{ date: string; amount: number; isAdjustment: boolean }[]>(
        page,
        `/transactions?accountId=${ids[NAME]}`,
      )
    ).map((t) => [t.date, t.amount, t.isAdjustment]);

  // ₹300 went missing last month; the owner resets the balance today.
  await openAccount(page, NAME);
  await page.getByTestId('account-actions').getByRole('button', { name: 'Reset balance' }).click();
  const dialog = page.getByRole('dialog', { name: `Reset balance: ${NAME}` });
  await dialog.getByLabel('Balance', { exact: true }).fill('4700');
  await dialog.getByLabel('Reason').fill('Bank app');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog).toBeHidden();
  expect(await adjustments()).toEqual([[day(0), 300_00, true]]);

  // Then he closes last month.
  await page.goto(`/months/${LAST}/close`);
  await enterBalance(page, NAME, '4,700');
  const note = closeRow(page, NAME).getByTestId('covered-gap');
  await expect(note).toContainText('Already covered by the balance reset on');
  await expect(note).toContainText('(₹300)');
  const gap = page.getByTestId('gap-row').filter({ hasText: NAME });
  await expect(gap.getByTestId('covered-gap')).toBeVisible();
  await expect(gap.getByRole('button', { name: 'Record as unaccounted' })).toHaveCount(0);
  await expect(gap.getByRole('link', { name: 'Find it' })).toHaveCount(0);

  const move = note.getByRole('button', { name: `Move ₹300 to ${LAST_NAME}` });
  await move.click();
  await expect(closeRow(page, NAME)).toContainText('Matched');
  await expect(gap).toHaveCount(0);
  const right = async () => {
    expect(await adjustments()).toEqual([[monthEnd(LAST), 300_00, true]]);
    expect(await balance(page, NAME)).toBe(4700_00);
    expect(await tallyRow(page, LAST, NAME)).toMatchObject({ unaccounted: 0 });
    expect(await tallyRow(page, month(0), NAME)).toMatchObject({ expected: 4700_00 });
  };
  await right();

  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: '₹300 moved to' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(note).toBeVisible();
  expect(await adjustments()).toEqual([[day(0), 300_00, true]]);
  expect(await balance(page, NAME)).toBe(4700_00);

  await move.click();
  await expect(closeRow(page, NAME)).toContainText('Matched');
  await right();
});

/** The start of a zip whose first entry is one of Numbers' own files. */
function numbersFile(): Buffer {
  return Buffer.from(`PK\x03\x04${'\0'.repeat(26)}Index/Document.iwa`, 'latin1');
}

test('the first live month of an imported account: the sheet’s figure was off, not its spending', async ({
  page,
}) => {
  // The sheet had the bank ₹1,800 short two months ago; the statement covers last month.
  const NAME = 'E2E SM Imported';
  const { id } = await post(page, '/accounts', {
    name: NAME,
    type: 'bank',
    institution: 'HDFC Bank',
    last4: '1446',
    currency: 'INR',
    openingBalance: 0,
    openingDate: `${month(-2)}-01`,
  });
  ids[NAME] = id;
  const restore = importMonth(month(-2), { [id]: 3200_00 });
  try {
    const rows = [
      { date: `${LAST}-10`, amount: -250_00, text: upi('E2E SM CAFE', '644444444404') },
    ];
    await open(
      page,
      hdfcBankGrid({
        from: `${LAST}-01`,
        to: monthEnd(LAST),
        opening: 5000_00,
        number: '14460001446',
        rows,
      }),
    );
    // The row goes first, as always.
    const card = page.getByTestId('balance-card');
    await expect(card).toContainText('Add the ticked rows first');
    await page.getByRole('button', { name: 'Add 1', exact: true }).click();
    await expect(page.getByTestId('statement-done')).toContainText('1 added');
    await expect(card.getByTestId('balance-sum')).toContainText(/balance was off\+₹1,800/);
    await expect(card.getByTestId('balance-sum')).not.toContainText('Not explained');
    await expect(card.getByTestId('balance-advice')).toContainText('isn’t spending or income');

    await card.getByRole('button', { name: 'Reset balance' }).click();
    const dialog = page.getByRole('dialog', { name: `Reset balance: ${NAME}` });
    await expect(dialog.getByTestId('value-sheet')).toContainText('The cash sheet had ₹3,200');
    await expect(dialog.getByTestId('value-sheet')).toContainText('it was ₹5,000.');
    await expect(dialog.getByRole('radio', { name: /Correct the starting balance/ })).toBeChecked();
    await dialog.getByRole('button', { name: 'Reset balance' }).click();
    await expect(dialog).toBeHidden();
    await expect(card).toContainText('The app matches the bank: ₹4,750');

    expect(await balance(page, NAME)).toBe(4750_00);
    const list = await get<{ amount: number; isAdjustment: boolean }[]>(
      page,
      `/transactions?accountId=${id}`,
    );
    expect(list.map((t) => [t.amount, t.isAdjustment])).toEqual([[250_00, false]]);
    expect(await tallyRow(page, LAST, NAME)).toMatchObject({ expected: 4750_00 });

    const closing = page.getByTestId('closing-balance');
    await closing.getByRole('button', { name: /^Use ₹4,750 as/ }).click();
    await expect(closing).toContainText('it matches');
    expect(await tallyRow(page, LAST, NAME)).toMatchObject({ unaccounted: 0 });
  } finally {
    restore();
  }
});

test('a file that ends with the sheet’s last month, and a later balance: only the start is corrected', async ({
  page,
}) => {
  // As SBI prints it: the period ends last month (imported), the balance is today's.
  const NAME = 'E2E SM Printed Later';
  const { id } = await post(page, '/accounts', {
    name: NAME,
    type: 'bank',
    institution: 'State Bank of India',
    last4: '2719',
    currency: 'INR',
    openingBalance: 0,
    openingDate: `${LAST}-01`,
  });
  ids[NAME] = id;
  const restore = importMonth(LAST, { [id]: 4000_00 });
  try {
    await open(
      page,
      sbiGrid({
        from: `${month(-2)}-01`,
        to: monthEnd(LAST),
        printedOn: day(0),
        clearBalance: 3600_00,
        opening: 5000_00,
        number: '10000002719',
        rows: [{ date: `${LAST}-20`, amount: -500_00, text: 'CHQ PAID 000125' }],
      }),
    );
    await expect(page.getByTestId('statement-nothing')).toContainText('Nothing to add');
    const card = page.getByTestId('balance-card');
    const sum = card.getByTestId('balance-sum');
    await expect(sum).toContainText(/balance was off\+₹500/);
    await expect(sum).toContainText(/not on this file−₹900/);

    await card.getByRole('button', { name: 'Reset balance' }).click();
    const dialog = page.getByRole('dialog', { name: `Reset balance: ${NAME}` });
    await expect(dialog.getByLabel('Balance', { exact: true })).toHaveValue('4500.00');
    await expect(dialog.getByTestId('value-file-ends')).toContainText('aren’t on this file');
    await dialog.getByRole('button', { name: 'Reset balance' }).click();
    await expect(dialog).toBeHidden();

    // This month's payments stay missing, and no reset is offered for them.
    await expect(sum).not.toContainText('balance was off');
    await expect(card).toContainText('comes with the next statement');
    await expect(card.getByRole('button', { name: 'Reset balance' })).toHaveCount(0);
    expect(await balance(page, NAME)).toBe(4500_00);
    expect(await get<unknown[]>(page, `/transactions?accountId=${id}`)).toEqual([]);
  } finally {
    restore();
  }
});
