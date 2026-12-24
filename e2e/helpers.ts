import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';

/** Wait for a toast with this text (sonner). */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
}

export interface NewAccount {
  name: string;
  type: 'Bank' | 'Credit card' | 'Wallet' | 'Cash' | 'Owed' | 'Other';
  currency: string;
  opening: string;
}

export async function addAccount(page: Page, a: NewAccount) {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill(a.name);
  await dialog.getByLabel('Type').selectOption({ label: a.type });
  await dialog.getByLabel('Currency').fill(a.currency);
  await dialog.getByLabel('Opening balance').fill(a.opening);
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, `${a.name} added`);
  await expect(dialog).toBeHidden();
}

/**
 * The row for an account on the Accounts screen (matched by its exact name): a link to the
 * account's page (UX_PLAN U10.2).
 */
export function accountRow(page: Page, name: string): Locator {
  return page
    .getByRole('link')
    .filter({ has: page.getByText(name, { exact: true }) })
    .first();
}

/** Open an account's page from the Accounts list (UX_PLAN U10.3). */
export async function openAccount(page: Page, name: string) {
  await page.goto('/accounts');
  await accountRow(page, name).click();
  await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/accounts\/[^/?]+/);
}

/** An item of the account page's ⋯ "More actions" menu: "Edit account" or "Close account". */
export async function accountAction(page: Page, item: 'Edit account' | 'Close account') {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

/** Open an account's Edit form from its page; returns the panel ("Edit account"). */
export async function editAccount(page: Page, name: string): Promise<Locator> {
  await openAccount(page, name);
  await accountAction(page, 'Edit account');
  const dialog = page.getByRole('dialog', { name: 'Edit account' });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function expectBalance(page: Page, name: string, formatted: string | RegExp) {
  await page.goto('/accounts');
  await expect(accountRow(page, name)).toContainText(formatted);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The Add/Edit form (UX_PLAN U7): open an account chip ("Account", "From", "To", "Paid from",
 * "Received in") and pick the account by its exact name in the sheet.
 */
export async function selectAccount(page: Page, label: string, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${escape(label)} ?:`) }).click();
  const sheet = page.getByRole('dialog', { name: label, exact: true });
  await sheet
    .getByRole('button')
    .filter({ has: page.getByText(name, { exact: true }) })
    .first()
    .click();
  await expect(sheet).toBeHidden();
}

/** The form's account chip, e.g. to check which account it shows. */
export function accountChip(page: Page, label: string): Locator {
  return page.getByRole('button', { name: new RegExp(`^${escape(label)} ?:`) });
}

/** The form's type: Expense, Income and Transfer are segments; the others are in More. */
export async function chooseType(page: Page, type: string) {
  const more: Record<string, string> = {
    Refund: 'Refund',
    Investment: 'Buy investment',
    Redemption: 'Sell investment',
  };
  const menuItem = more[type];
  if (!menuItem) {
    await page.getByRole('radio', { name: type, exact: true }).click();
    return;
  }
  await page.getByRole('button', { name: 'More types' }).click();
  await page.getByRole('menuitem', { name: menuItem, exact: true }).click();
}

/**
 * Pick a category in the form: a suggestion chip when there is one, else through All
 * categories; a sub-category through its parent (`pickCategory(page, 'Food', 'Groceries')`).
 * Pass a sheet or the Inbox's form instead of the page when more than one picker shows.
 */
export async function pickCategory(page: Page | Locator, parent: string, child?: string) {
  const picker = page.getByRole('group', { name: 'Category', exact: true });
  await expect(picker).toBeVisible();
  const all = picker.getByRole('button', { name: 'All categories' });
  if (await all.isVisible()) {
    const chip = picker.getByRole('button', {
      name: child ? `${parent} › ${child}` : parent,
      exact: true,
    });
    if ((await chip.count()) > 0) {
      await chip.first().click();
      return;
    }
    await all.click();
  }
  const back = picker.getByRole('button', { name: /^Back to all categories/ });
  if ((await back.count()) > 0) await back.click();
  await picker.getByRole('button', { name: parent, exact: true }).click();
  if (child) await picker.getByRole('button', { name: child, exact: true }).click();
}

/** Expand the form's category picker to every category (it may already be open). */
export async function showAllCategories(page: Page) {
  const picker = page.getByRole('group', { name: 'Category', exact: true });
  await expect(picker).toBeVisible();
  const all = picker.getByRole('button', { name: 'All categories' });
  if (await all.isVisible()) await all.click();
  const back = picker.getByRole('button', { name: /^Back to all categories/ });
  if ((await back.count()) > 0) await back.click();
}

/** The amount's currency chip: another currency is a foreign spend on the same account. */
export async function setCurrency(page: Page, code: string) {
  await page
    .getByRole('button', { name: /^Currency: / })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Currency' });
  await sheet
    .getByRole('button', { name: new RegExp(`^${code}\\b`) })
    .first()
    .click();
  await expect(sheet).toBeHidden();
}

/** Open the form's Details (merchant, note, labels) if it's closed. */
export async function openDetails(page: Page | Locator) {
  const details = page.getByTestId('details');
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
}

/** The form's date, through the date chip's sheet. */
export async function setDate(page: Page, date: string) {
  await page.getByRole('button', { name: /^Date ?: / }).click();
  const sheet = page.getByRole('dialog', { name: 'Date', exact: true });
  await sheet.getByLabel('Date', { exact: true }).fill(date);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
}

export interface NewTxn {
  type: 'Expense' | 'Income' | 'Transfer' | 'Refund';
  amount: string;
  /** A category, or "Parent › Child" for a sub-category. */
  category?: string;
  account?: string;
  to?: string;
  merchant?: string;
  date?: string;
}

/** Fill the Add form (already open) without saving. */
export async function fillTxn(page: Page, t: NewTxn) {
  await chooseType(page, t.type);
  await page.getByLabel('Amount', { exact: true }).fill(t.amount);
  if (t.category) {
    const [parent, child] = t.category.split(' › ');
    await pickCategory(page, parent!, child);
  }
  if (t.account) await selectAccount(page, t.type === 'Transfer' ? 'From' : 'Account', t.account);
  if (t.to) await selectAccount(page, 'To', t.to);
  if (t.merchant) {
    await openDetails(page);
    await page.getByLabel('Merchant').fill(t.merchant);
  }
  if (t.date) await setDate(page, t.date);
}

export async function addTxn(page: Page, t: NewTxn) {
  await page.goto('/add');
  await fillTxn(page, t);
  await page.getByRole('button', { name: `Add ${t.type.toLowerCase()}` }).click();
  await expectToast(page, 'Added');
}

/**
 * Home: the summary card's spent amount (UX_PLAN U6). While the month has no limits it is the
 * month's whole spending in INR; with limits, the spending in limited categories.
 */
export function homeSpending(page: Page): Locator {
  return page.getByTestId('budget-summary').getByTestId('budget-spent');
}

/** This month's spending on Home in whole rupees: the spent amount plus what's unbudgeted. */
export async function homeSpent(page: Page): Promise<number> {
  await expect(homeSpending(page)).toBeVisible();
  const card = page.getByTestId('budget-summary');
  const spent = rupees(await homeSpending(page).textContent());
  const unbudgeted = card.getByTestId('unbudgeted-amount');
  return spent + ((await unbudgeted.count()) > 0 ? rupees(await unbudgeted.textContent()) : 0);
}

/** Stats for one month (this month by default): the Income, Spending and Savings tiles. */
export async function statsTotals(page: Page, month?: string): Promise<Locator> {
  const d = new Date();
  const m = month ?? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  await page.goto(`/stats?period=custom&from=${m}&to=${m}`);
  const totals = page.getByTestId('report-totals');
  await expect(totals).toBeVisible();
  return totals;
}

/**
 * Stats' selection (UX_PLAN U13): the selected month's sheet or dialog (phones, tablets) or the
 * pane beside the cards (the Mac).
 */
export function statsSelection(page: Page): Locator {
  return page.getByTestId('stats-selection');
}

/** Pick one of Stats' preset periods (1M, 3M, 12M, YTD, FY, All). */
export async function statsPeriod(page: Page, label: string) {
  await page
    .getByRole('radiogroup', { name: 'Period' })
    .getByRole('radio', { name: label })
    .click();
}

/** Open a month from a Stats card's Table view ("Feb 2019 · imported"). */
export async function openStatsMonth(page: Page, cardTestId: string, name: string | RegExp) {
  const card = page.getByTestId(cardTestId);
  const table = card.getByTestId('chart-table');
  if (!(await table.isVisible())) await card.getByRole('button', { name: 'Table' }).click();
  await table.getByRole('button', { name }).click();
  await expect(statsSelection(page)).toBeVisible();
}

/** An Inbox item's card, by text on it (UX_PLAN U8). */
export function inboxItem(page: Page, text: string): Locator {
  return page.getByTestId('inbox-item').filter({ hasText: text });
}

/**
 * The form for an Inbox item: a sheet or dialog over the Inbox (phones, tablets), or the pane
 * beside the list on the desktop (U8.7). Both are named "Review message".
 */
export function reviewForm(page: Page): Locator {
  return page
    .getByRole('dialog', { name: 'Review message' })
    .or(page.getByRole('region', { name: 'Review message' }));
}

/** The card's quick fix (U8.2): Category? opens the category sheet; pick one there. */
export async function quickFixCategory(page: Page, item: Locator, parent: string, child?: string) {
  await item.getByRole('button', { name: 'Category? Pick a category' }).click();
  const sheet = page.getByRole('dialog', { name: 'Category' });
  await expect(sheet).toBeVisible();
  await pickCategory(sheet, parent, child);
  await expect(sheet).toBeHidden();
}

/** Ignore an item with a reason from the menu beside Ignore (U8.4). */
export async function ignoreWithReason(page: Page, item: Locator, reason: string) {
  await item.getByRole('button', { name: 'Ignore with a reason' }).click();
  await page.getByRole('menuitem', { name: reason, exact: true }).click();
}

type ListFilter = 'Account' | 'Category' | 'Type' | 'Label';

/** The Transactions list's filter chip (UX_PLAN U9.3): "Account", or "Account: HDFC" once set. */
export function filterChip(page: Page, filter: ListFilter): Locator {
  return page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: new RegExp(`^${filter}(: |$)`) });
}

/**
 * Filter the Transactions list: open the chip's sheet and pick an option by its exact name; for
 * Category, a top-level category, then `sub` on its level (`filterBy(page, 'Category', 'Food',
 * 'Restaurants')`). The filter applies once the sheet has closed.
 */
export async function filterBy(page: Page, filter: ListFilter, option: string, sub?: string) {
  await filterChip(page, filter).click();
  const sheet = page.getByRole('dialog', { name: filter, exact: true });
  await expect(sheet).toBeVisible();
  const pick = (name: string) =>
    sheet
      .getByRole('button')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
      .click();
  // The Category sheet opens on the chosen category's level: start from the top.
  const back = sheet.getByRole('button', { name: 'All categories' });
  if (filter === 'Category' && (await back.isVisible())) await back.click();
  await pick(option);
  if (sub) await pick(sub);
  // A category with sub-categories stays open on its level (with a way back to all categories).
  if (!sub && (await sheet.getByRole('button', { name: 'All categories' }).isVisible())) {
    await page.keyboard.press('Escape');
  }
  await expect(sheet).toBeHidden();
  await expect(filterChip(page, filter)).toContainText(`${filter}: `);
}

/** Clear one filter with its chip's ✕. */
export async function clearFilter(page: Page, filter: ListFilter) {
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: `Clear ${filter}`, exact: true })
    .click();
}

/** "₹1,234.50" → 1234.5 (the first amount in the text; "−" or "-" before it makes it negative). */
export function rupees(text: string | null): number {
  const m = /([-−+]?)₹([\d,]+(?:\.\d+)?)/.exec(text ?? '');
  if (!m) throw new Error(`No amount in ${text}`);
  const value = Number(m[2]!.replace(/,/g, ''));
  return m[1] === '-' || m[1] === '−' ? -value : value;
}

/**
 * Open `path` without the query cache the app keeps in IndexedDB (data/persist.ts). On a later
 * visit in the same test the app first shows the restored cache and then refetches, so a figure
 * read at once can be the one from before a change made since. With the cache gone, the page
 * shows nothing but a skeleton until the server's data arrives, so whatever it shows is fresh.
 * The cache is deleted from a same-origin document that isn't the app (nothing holds the
 * database open there, and no pending write of the app's can land after the delete).
 */
export async function gotoFresh(page: Page, path: string) {
  await page.goto('/favicon.svg');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase('money-manager');
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('deleteDatabase failed'));
      }),
  );
  await page.goto(path);
}

/** Today's net worth on the Net worth page, in rupees (UX_PLAN U11), as the server has it now. */
export async function netWorthFigure(page: Page): Promise<number> {
  await gotoFresh(page, '/net-worth');
  return rupees(await page.getByTestId('net-worth-total').textContent());
}

export type BridgeRow =
  'opening' | 'saved' | 'market' | 'currency' | 'unaccounted' | 'other' | 'closing';

/**
 * A waterfall row's figure in whole rupees, signed; null for "not available" (UX_PLAN U11.4).
 * Pass a sheet (a dialog) to read its waterfall rather than the page's.
 */
export async function bridgeValue(page: Page | Locator, row: BridgeRow): Promise<number | null> {
  const text = await page.getByTestId('nw-bridge').getByTestId(`nw-bridge-${row}`).textContent();
  if (text?.includes('not available')) return null;
  return rupees(text);
}

/** A composition class's value on Net worth, in rupees (card debt as what is owed, negative). */
export async function classValue(
  page: Page,
  cls: 'cash' | 'stocks' | 'funds' | 'lent' | 'other' | 'debt',
): Promise<number> {
  return rupees(
    await page.getByTestId(`nw-class-${cls}`).getByTestId('nw-class-value').textContent(),
  );
}

/** A balance row of the month-close checklist (UX_PLAN U14), by its account's name. */
export function closeRow(page: Page, name: string): Locator {
  return page.getByTestId('balance-row').filter({ has: page.getByText(name, { exact: true }) });
}

/** Matches on a balance row: saved at once, the row turns to "Matched" with Change. */
export async function matchBalance(page: Page, name: string) {
  const row = closeRow(page, name);
  await row.getByRole('button', { name: 'Matches' }).click();
  await expect(row.getByRole('button', { name: /^Change/ })).toBeVisible();
}

/** Type a balance (a card's outstanding amount) and press Enter: saved, the row leaves its field. */
export async function enterBalance(page: Page, name: string, text: string) {
  const row = closeRow(page, name);
  const input = row.getByLabel(name, { exact: true });
  await input.fill(text);
  await input.press('Enter');
  await expect(row.getByRole('button', { name: /^Change/ })).toBeVisible();
}

/** Record a gap as Unaccounted, with its reason (the sheet asks for one). */
export async function recordGap(page: Page, name: string, reason: string) {
  const gap = page.getByTestId('gap-row').filter({ hasText: name });
  await gap.getByRole('button', { name: 'Record as unaccounted' }).click();
  const sheet = page.getByRole('dialog', { name: /^Record .* as unaccounted/ });
  await sheet.getByLabel('Reason').fill(reason);
  await sheet.getByRole('button', { name: 'Record as unaccounted' }).click();
  await expectToast(page, `Recorded as Unaccounted on ${name}`);
}

/** Lock the month from its checklist ("Lock November 2026" → the sheet → Lock month). */
export async function lockMonth(page: Page, label: string, notes?: string) {
  await page.getByRole('button', { name: `Lock ${label}` }).click();
  const sheet = page.getByRole('dialog', { name: `Lock ${label}?` });
  if (notes) await sheet.getByLabel('Notes (optional)').fill(notes);
  await sheet.getByRole('button', { name: 'Lock month' }).click();
  await expectToast(page, `${label} locked`);
}

/**
 * Unlock the month whose page is open: ⋯ More actions → Unlock month → the dialog's Reason →
 * Unlock month (UX_PLAN U14.3). `label` is "November 2026".
 */
export async function unlockMonth(page: Page, label: string, reason: string) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Unlock month' }).click();
  const dialog = page.getByRole('dialog', { name: `Unlock ${label}?` });
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: 'Unlock month' }).click();
  await expectToast(page, `${label} unlocked`);
  await expect(dialog).toBeHidden();
}

/** Rows of a SQL command on the database this run's server uses. */
function sql<T>(command: string): T[] {
  const state = join('.wrangler', process.env.E2E_STATE ?? 'e2e-state');
  const out = execFileSync(
    'pnpm',
    // prettier-ignore
    ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--persist-to', state, '--json', '--command', command],
    {
      cwd: join('apps', 'api'),
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
    },
  );
  const parsed = JSON.parse(out.slice(out.indexOf('['))) as { results?: T[] }[];
  return parsed.flatMap((r) => r.results ?? []);
}

/**
 * Make a month one of the cash sheet's, with these balances (minor units, by account id), as the
 * history import leaves it. The returned function puts the month's close back for later tests.
 */
export function importMonth(month: string, balances: Record<string, number>): () => void {
  const [was] = sql<{ status: string; kind: string }>(
    `SELECT status, kind FROM month_closes WHERE month = '${month}'`,
  );
  const total = Object.values(balances).reduce((sum, b) => sum + b, 0);
  const now = new Date().toISOString();
  sql(
    [
      `INSERT INTO month_closes (id, month, status, kind, total_cash, legacy_total_cash, asset_value, unlock_log_json, created_at, updated_at)
       VALUES ('imported-${month}', '${month}', 'locked', 'snapshot_only', ${total}, ${total}, 0, '[]', '${now}', '${now}')
       ON CONFLICT(month) DO UPDATE SET status = 'locked', kind = 'snapshot_only', total_cash = ${total}, legacy_total_cash = ${total}, asset_value = 0`,
      ...Object.entries(balances).map(
        ([id, balance]) =>
          `INSERT INTO account_snapshots (id, month, account_id, balance, source, created_at, updated_at)
           VALUES ('imported-${month}-${id}', '${month}', '${id}', ${balance}, 'import', '${now}', '${now}')`,
      ),
    ].join('; '),
  );
  return () => {
    sql(
      was
        ? `UPDATE month_closes SET status = '${was.status}', kind = '${was.kind}', total_cash = NULL, legacy_total_cash = NULL, asset_value = NULL WHERE month = '${month}'`
        : `DELETE FROM month_closes WHERE month = '${month}'`,
    );
  };
}
