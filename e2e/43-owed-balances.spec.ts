/**
 * Owed balances and lists (Phase 15c–15d, SPEC §6.2 *Owed*, v0.63–0.64): the group on Accounts, a
 * balance's page with its prefilled actions and its entries, payments with an owed part in
 * Transactions (row, totals, account filter, CSV) and the month close that fills these balances
 * in. Its accounts and entries are made through the API, in a month nothing else uses (March
 * 2016), so it also runs on its own. Synthetic data only (R10).
 *
 * The E2E server's rates are fixed: 1 AED = ₹85.5 ÷ 3.6725 = ₹23.2811.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  accountAction,
  accountChip,
  accountRow,
  classValue,
  closeRow,
  expectToast,
  filterBy,
  filterChip,
  homeSpending,
  openAccount,
  openDetails,
  rupees,
} from './helpers';

test.describe.configure({ mode: 'serial' });

const MONTH = '2016-03';
const LIST = `/transactions?month=${MONTH}`;
const DIRHAM = 'E2E Owed Dirham';
const RUPEE = 'E2E Owed Rupee';
/** Rent paid ahead and a deposit. */
const HOMES = 'E2E Owed Homes';
/** An employer, owing in two currencies. */
const CO = 'E2E Owed Co';
const RAVI = 'E2E Owed Ravi';
const NINA = 'E2E Owed Nina';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const ids: Record<string, string> = {};

async function post(page: Page, path: string, data: Record<string, unknown>): Promise<string> {
  const res = await page.request.post(path, { data });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const row = (page: Page, text: string | RegExp) =>
  page.getByTestId('txn-row').filter({ hasText: text });
/** A row by its exact title: the text of others may hold it ("₹420 paid back by …"). */
const titled = (page: Page, title: string) =>
  page
    .getByTestId('txn-row')
    .filter({ has: page.getByTestId('row-title').getByText(title, { exact: true }) });
const recent = (page: Page) => page.getByRole('region', { name: 'Recent' });
const actions = (page: Page) => page.getByTestId('account-actions');

/** Repayments start with the last account used, in the balance's currency (kept on the device). */
async function lastTransferAccount(page: Page, id: string) {
  await page.addInitScript((v) => localStorage.setItem('mm.lastAccountId.transfer', v), id);
}

test('setup: two banks, five balances and nine payments', async ({ page }) => {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const cat = (name: string) => categories.find((c) => c.name === name)!.id;
  const account = (name: string, type: string, currency: string, openingBalance = 0) =>
    post(page, '/api/accounts', {
      name,
      type,
      currency,
      openingBalance,
      openingDate: `${MONTH}-01`,
    });
  const txn = (day: number, data: Record<string, unknown>) =>
    post(page, '/api/transactions', {
      date: `${MONTH}-${String(day).padStart(2, '0')}`,
      ...data,
    });

  ids[DIRHAM] = await account(DIRHAM, 'bank', 'AED', 50_000_00);
  ids[RUPEE] = await account(RUPEE, 'bank', 'INR', 1_00_000_00);
  ids[HOMES] = await account(HOMES, 'lent', 'AED');
  ids.coInr = await account(CO, 'lent', 'INR');
  ids.coAed = await account(CO, 'lent', 'AED');
  ids[RAVI] = await account(RAVI, 'lent', 'INR');
  ids[NINA] = await account(NINA, 'lent', 'INR');

  // AED 9,000 to the agent: 6,500 is a deposit, 2,500 is the owner's.
  ids.agent = await txn(5, {
    type: 'expense',
    accountId: ids[DIRHAM],
    amount: 9_000_00,
    categoryId: cat('Rent'),
    merchant: 'E2E Agent',
    part: { accountId: ids[HOMES], amount: 6_500_00, note: 'Deposit' },
  });
  // A month's rent taken from it.
  await txn(20, {
    type: 'expense',
    accountId: ids[HOMES],
    amount: 2_000_00,
    categoryId: cat('Rent'),
    merchant: HOMES,
    note: 'March',
  });
  // A dinner with a part owed, and a cab that is all owed.
  await txn(10, {
    type: 'expense',
    accountId: ids[RUPEE],
    amount: 300_00,
    categoryId: cat('Restaurants'),
    merchant: 'E2E Skyline Hotel',
    part: { accountId: ids.coInr, amount: 200_00, note: null },
  });
  await txn(11, {
    type: 'expense',
    accountId: ids[RUPEE],
    amount: 500_00,
    categoryId: cat('Travel'),
    merchant: 'E2E Airport Cab',
    part: { accountId: ids.coInr, amount: 500_00, note: null },
  });
  // The salary, with 420 of it paid back.
  ids.salary = await txn(15, {
    type: 'income',
    accountId: ids[RUPEE],
    amount: 10_000_00,
    categoryId: cat('Salary'),
    merchant: 'E2E Payroll',
    part: { accountId: ids.coInr, amount: 420_00, note: null },
  });
  await txn(8, {
    type: 'transfer',
    accountId: ids[DIRHAM],
    counterAccountId: ids.coAed,
    amount: 200_00,
  });
  // Lent and paid back: settled.
  await txn(12, {
    type: 'transfer',
    accountId: ids[RUPEE],
    counterAccountId: ids[RAVI],
    amount: 1_000_00,
  });
  await txn(18, {
    type: 'transfer',
    accountId: ids[RAVI],
    counterAccountId: ids[RUPEE],
    amount: 1_000_00,
  });
  // Nina paid for a coffee: the owner owes her.
  await txn(16, {
    type: 'expense',
    accountId: ids[NINA],
    amount: 50_00,
    categoryId: cat('Coffee & snacks'),
    merchant: 'E2E Bean There',
  });
});

test.describe('Accounts → Owed', () => {
  const group = (page: Page) => page.getByTestId('account-group-lent');
  const names = (page: Page) =>
    group(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((l) => (l as HTMLElement).innerText.replace(/\s+/g, ' ')));

  test('says who owes whom, by name, and collapses the settled ones', async ({ page }) => {
    await page.goto('/accounts');
    await expect(group(page).getByRole('heading', { name: /^Owed \(\d+\)$/ })).toBeVisible();
    await expect(
      group(page).getByRole('link', { name: /^E2E Owed Homes Owes you AED\s?4,500 ≈ ₹1,04,765/ }),
    ).toBeVisible();
    await expect(
      group(page).getByRole('link', { name: /^E2E Owed Nina You owe ₹50$/ }),
    ).toBeVisible();

    // One name, two currencies, next to each other.
    const mine = (await names(page)).filter((n) => n.startsWith('E2E Owed'));
    expect(mine.map((n) => n.replace(/\s?≈.*/, ''))).toEqual([
      expect.stringMatching(/^E2E Owed Co Owes you AED\s?200$/),
      'E2E Owed Co Owes you ₹280',
      expect.stringMatching(/^E2E Owed Homes Owes you AED\s?4,500$/),
      'E2E Owed Nina You owe ₹50',
    ]);

    // The keyboard opens and closes the settled ones.
    await expect(accountRow(page, RAVI)).toHaveCount(0);
    const settled = group(page).getByRole('button', { name: /^\d+ settled$/ });
    await expect(settled).toHaveAttribute('aria-expanded', 'false');
    await settled.focus();
    await page.keyboard.press('Enter');
    await expect(settled).toHaveAttribute('aria-expanded', 'true');
    await expect(accountRow(page, RAVI)).toContainText('Settled');
    await page.keyboard.press('Enter');
    await expect(accountRow(page, RAVI)).toHaveCount(0);
  });

  test('a settled balance opened directly shows in the list beside it', async ({ page }) => {
    await page.goto(`/accounts/${ids[RAVI]}`);
    await expect(accountRow(page, RAVI)).toHaveAttribute('aria-current', 'page');
  });

  test('is Owed in the form’s types, on Net worth and in ⌘K', async ({ page }) => {
    await page.goto('/accounts?new=1');
    const form = page.getByRole('dialog', { name: 'Add account' });
    await expect(form.getByLabel('Institution')).toBeVisible();
    await form.getByLabel('Type').selectOption({ label: 'Owed' });
    await expect(form.getByText(/^A person or company that owes you/)).toBeVisible();
    // A person has no bank details.
    await expect(form.getByLabel('Institution')).toHaveCount(0);
    await expect(form.getByLabel('Last 4 digits')).toHaveCount(0);

    await page.goto('/net-worth');
    await expect(page.getByTestId('nw-class-lent')).toContainText('Owed');
    const subtotal = await (async () => {
      const value = await classValue(page, 'lent');
      await page.getByTestId('nw-class-lent').click();
      await expect(page).toHaveURL(/\/accounts\?group=lent/);
      expect(rupees(await group(page).getByTestId('group-total').textContent())).toBeCloseTo(
        value,
        -1,
      );
      return value;
    })();
    expect(subtotal).toBeGreaterThan(0);

    await page.keyboard.press('Meta+k');
    const palette = page.getByRole('dialog');
    await palette.getByRole('combobox').fill('owed');
    await expect(palette.getByRole('option').first()).toContainText('Accounts');
  });
});

test.describe("a balance's page", () => {
  test('Got paid back: the whole balance to the last account used in its currency', async ({
    page,
  }) => {
    await lastTransferAccount(page, ids[DIRHAM]!);
    await openAccount(page, HOMES);
    await expect(page.getByTestId('account-hero')).toContainText(/Owes you\s*AED\s?4,500/);
    await expect(actions(page).getByRole('link')).toHaveText([
      'Got paid back',
      'Use for an expense',
      'Lend more',
      'Write off',
    ]);
    await actions(page).getByRole('link', { name: 'Got paid back' }).click();
    await expect(page.getByRole('radio', { name: 'Transfer', exact: true })).toBeChecked();
    await expect(accountChip(page, 'From')).toContainText(HOMES);
    await expect(accountChip(page, 'To')).toContainText(DIRHAM);
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue(/^4,?500(\.00)?$/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/accounts/${ids[HOMES]}$`));
  });

  test('Use for an expense repeats the last one taken from it', async ({ page }) => {
    await openAccount(page, HOMES);
    const use = actions(page).getByRole('link', { name: 'Use for an expense' });
    await expect(use).toHaveAttribute('href', /amount=200000/);
    await use.click();
    await expect(page.getByRole('radio', { name: 'Expense', exact: true })).toBeChecked();
    await expect(accountChip(page, 'Account')).toContainText(HOMES);
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue(/^2,?000(\.00)?$/);
    await expect(page.getByRole('group', { name: 'Category', exact: true })).toContainText('Rent');
    await openDetails(page);
    await expect(page.getByLabel('Merchant')).toHaveValue(HOMES);
  });

  test('Lend more and Write off', async ({ page }) => {
    await openAccount(page, HOMES);
    await actions(page).getByRole('link', { name: 'Lend more' }).click();
    await expect(accountChip(page, 'To')).toContainText(HOMES);
    await expect(accountChip(page, 'From')).not.toContainText(HOMES);
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('');
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();

    await actions(page).getByRole('link', { name: 'Write off' }).click();
    await expect(page.getByRole('radio', { name: 'Expense', exact: true })).toBeChecked();
    await expect(accountChip(page, 'Account')).toContainText(HOMES);
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue(/^4,?500(\.00)?$/);
  });

  test('when the owner owes them: Pay back what is owed', async ({ page }) => {
    await openAccount(page, NINA);
    await expect(page.getByTestId('account-hero')).toContainText(/You owe\s*₹50/);
    // The trend says it in words too, and its axis reaches 0.
    const trend = page.getByTestId('account-trend');
    await expect(trend.getByTestId('trend-readout')).toHaveText('Today · You owe ₹50');
    await expect(trend.getByText('₹0', { exact: true })).toBeVisible();
    await expect(actions(page).getByRole('link')).toHaveText([
      'Pay back',
      'Use for an expense',
      'Lend more',
    ]);
    await actions(page).getByRole('link', { name: 'Pay back' }).click();
    await expect(accountChip(page, 'To')).toContainText(NINA);
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue(/^50(\.00)?$/);
  });

  test('settled: Lend more; Reset balance and Close account are in the menu', async ({ page }) => {
    await page.goto(`/accounts/${ids[RAVI]}`);
    await expect(page.getByTestId('account-hero')).toContainText('Settled');
    await expect(actions(page).getByRole('link')).toHaveText(['Lend more']);
    await expect(actions(page).getByRole('button')).toHaveCount(0);
    await accountAction(page, 'Close account');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Reset balance' }).click();
    await expect(page.getByRole('dialog', { name: `Reset balance: ${RAVI}` })).toBeVisible();
  });

  test('its entries say what each did to the balance; an owed part opens its payment', async ({
    page,
  }) => {
    await openAccount(page, HOMES);
    const deposit = recent(page).getByTestId('txn-row').filter({ hasText: 'Deposit' });
    await expect(deposit.getByTestId('row-amount')).toHaveText(/^\+AED\s?6,500$/);
    await expect(deposit.getByTestId('txn-secondary')).toHaveText(/^of AED\s?9,000$/);
    await expect(deposit.getByTestId('row-subtitle')).toContainText(`E2E Agent`);
    await expect(deposit.getByTestId('row-subtitle')).toContainText(DIRHAM);
    // The merchant is the balance's own name, so the category says what the money was for.
    const rent = recent(page).getByTestId('txn-row').filter({ hasText: 'March' });
    await expect(rent.getByTestId('row-title')).toHaveText(/Rent$/);
    await expect(rent.getByTestId('row-amount')).toHaveText(/^−AED\s?2,000$/);

    await deposit.click();
    await expect(page).toHaveURL(new RegExp(`/transactions/${ids.agent}$`));
    await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue(/^9,?000(\.00)?$/);

    // A payment received: one line, with what it paid back.
    await page.goto(`/accounts/${ids.coInr}`);
    const rows = recent(page).getByTestId('txn-row');
    await expect(rows).toHaveCount(3);
    const back = titled(page, 'Paid back');
    await expect(back.getByTestId('row-amount')).toHaveText('−₹420');
    await expect(back.getByTestId('txn-secondary')).toHaveText('of ₹10,000');
  });
});

test.describe('Transactions', () => {
  test('one row per payment, its full amount, and who owes or paid back how much', async ({
    page,
  }) => {
    await page.goto(LIST);
    await expect(page.getByTestId('txn-row')).toHaveCount(9);
    const dinner = row(page, 'E2E Skyline Hotel');
    await expect(dinner.getByTestId('row-amount')).toHaveText('−₹300');
    await expect(dinner.getByTestId('row-owed')).toHaveText(`₹200 owed by ${CO}`);
    await expect(row(page, 'E2E Payroll').getByTestId('row-owed')).toHaveText(
      `₹420 paid back by ${CO}`,
    );

    // All owed: as muted as a transfer, and the day has no spending.
    const cab = row(page, 'E2E Airport Cab');
    await expect(cab.getByTestId('row-owed')).toHaveText(`₹500 owed by ${CO}`);
    const colour = (r: typeof cab) =>
      r.getByTestId('row-amount').evaluate((el) => getComputedStyle(el).color);
    const transfer = titled(page, 'Paid back');
    expect(await colour(cab)).toBe(await colour(transfer));
    expect(await colour(cab)).not.toBe(await colour(dinner));
    const day = (d: string) => page.locator(`[data-testid=day-header][data-date="${MONTH}-${d}"]`);
    await expect(day('11').getByTestId('day-total')).toHaveCount(0);
    await expect(day('10').getByTestId('day-total')).toHaveText(/−₹100$/);
  });

  test('the totals count the owner’s part, as Home does', async ({ page }) => {
    // AED 4,500 at 23.2811 = ₹1,04,765, and ₹150.
    await page.goto(LIST);
    await expect(page.getByTestId('list-summary')).toHaveText(
      '9 transactions · Spent ₹1,04,915 · In ₹9,580',
    );
    await page.goto(`/?month=${MONTH}`);
    await expect(homeSpending(page)).toHaveText('₹1,04,915');
    await page.goto(`/stats?period=custom&from=${MONTH}&to=${MONTH}`);
    await expect(page.getByTestId('report-totals')).toContainText('₹1,04,915');
    await expect(page.getByTestId('report-totals')).toContainText('₹9,580');
  });

  test('an income with a paid-back part is found under Income, never under Transfer', async ({
    page,
  }) => {
    await page.goto(`${LIST}&type=income`);
    await expect(row(page, 'E2E Payroll')).toBeVisible();
    await expect(page.getByTestId('list-summary')).toHaveText('1 transaction · In ₹9,580');
    await page.goto(`${LIST}&type=transfer`);
    await expect(titled(page, 'Paid back')).toBeVisible();
    await expect(row(page, 'E2E Payroll')).toHaveCount(0);
  });

  test('filtered by a balance: what each entry did to it; the pane opens the payment', async ({
    page,
  }) => {
    await page.goto(LIST);
    await expect(page.getByTestId('txn-row')).toHaveCount(9);
    await filterBy(page, 'Account', HOMES);
    await expect(filterChip(page, 'Account')).toHaveText(`Account: ${HOMES}`);
    await expect(page.getByTestId('txn-row')).toHaveCount(2);
    const deposit = row(page, 'Deposit');
    await expect(deposit.getByTestId('row-amount')).toHaveText(/^\+AED\s?6,500$/);
    await expect(deposit.getByTestId('txn-secondary')).toHaveText(/^of AED\s?9,000$/);
    // The columns name who was paid and the account that paid, never a "Refund".
    await expect(deposit).toContainText('E2E Agent');
    await expect(deposit).toContainText(DIRHAM);
    await expect(deposit).not.toContainText('Refund');

    await deposit.click();
    await expect(page).toHaveURL(new RegExp(`txn=${ids.agent}`));
    const pane = page.getByTestId('transaction-pane');
    await expect(pane.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
    await expect(pane.getByLabel('Amount', { exact: true })).toHaveValue(/^9,?000(\.00)?$/);
    await expect(deposit).toHaveAttribute('aria-current', 'true');
    // j moves to the next row, Esc closes the pane and puts the focus back on the row.
    await deposit.focus();
    await page.keyboard.press('k');
    await expect(row(page, 'March')).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('j');
    await expect(deposit).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Escape');
    await expect(pane).toBeHidden();
    await expect(deposit).toBeFocused();
  });

  test('a balance’s list counts no income of a payment received: it went to the bank', async ({
    page,
  }) => {
    await page.goto(`${LIST}&accountId=${ids.coInr}`);
    await expect(row(page, 'Paid back').getByTestId('row-amount')).toHaveText('−₹420');
    await expect(page.getByTestId('list-summary')).toHaveText('3 transactions');
  });

  test('a part of a page that can’t load leaves the rest of the page', async ({ page }) => {
    await page.route(/ledger-table|owed-actions/, (route) => route.abort());
    await page.goto(LIST);
    await expect(page.getByRole('alert')).toContainText('The table couldn’t load');
    await expect(filterChip(page, 'Account')).toBeVisible();
    await page.goto(`/accounts/${ids[HOMES]}`);
    await expect(page.getByTestId('account-hero')).toContainText('Owes you');
    await expect(recent(page).getByTestId('txn-row')).toHaveCount(2);
    await expect(actions(page)).toHaveCount(0);
  });

  test('filtered by the account that paid, a payment keeps its full amount', async ({ page }) => {
    await page.goto(`${LIST}&accountId=${ids[DIRHAM]}`);
    await expect(page.getByTestId('txn-row')).toHaveCount(2);
    await expect(row(page, 'E2E Agent').getByTestId('row-amount')).toHaveText(/^−AED\s?9,000$/);
    await expect(row(page, 'E2E Agent').getByTestId('row-owed')).toHaveText(
      new RegExp(`^AED\\s?6,500 owed by ${HOMES}$`),
    );
  });

  test('the CSV has the stored rows, with Part of; its sums are the app’s', async ({ page }) => {
    await page.goto(LIST);
    await expect(page.getByTestId('txn-row')).toHaveCount(9);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    const text = readFileSync((await file.path())!, 'utf8').replace(/^\uFEFF/, '');
    // Nothing here has a comma or a quote.
    const [header, ...lines] = text.trimEnd().split('\r\n');
    const columns = header!.split(',');
    expect(columns.at(-1)).toBe('Part of');
    const rows = lines.map((l) =>
      Object.fromEntries(l.split(',').map((v, i) => [columns[i]!, v])),
    ) as Record<string, string>[];
    // Nine payments, four of them with a linked entry.
    expect(rows).toHaveLength(13);
    expect(rows.filter((r) => r['Part of'])).toHaveLength(4);
    expect(rows.find((r) => r['Part of'] === ids.agent)).toMatchObject({
      Type: 'refund',
      Account: HOMES,
      Amount: '6500.00',
      Note: 'Deposit',
    });
    expect(rows.find((r) => r.Id === ids.salary)).toMatchObject({ Type: 'transfer' });
    const sum = (type: string) =>
      rows
        .filter((r) => r.Type === type)
        .reduce((total, r) => total + Math.round(Number(r['Amount in base']) * 100), 0);
    expect(Math.round((sum('expense') - sum('refund')) / 100)).toBe(1_04_915);
    expect(sum('income')).toBe(9_580_00);
  });
});

test('Month close fills the balances in, each with its last entry', async ({ page }) => {
  await page.goto(`/months/${MONTH}/close`);
  const homes = closeRow(page, HOMES);
  await expect(homes).toContainText('From the app');
  await expect(homes).toContainText(/Owes you AED\s?4,500/);
  await expect(homes.getByTestId('last-entry')).toHaveText(
    /^Last: 20 Mar · .*Rent · −AED\s?2,000$/,
  );
  await expect(closeRow(page, NINA)).toContainText('You owe ₹50');
  await expect(closeRow(page, RAVI)).toContainText('Settled');
  await expect(closeRow(page, RAVI).getByTestId('last-entry')).toHaveText(
    'Last: 18 Mar · Paid back · −₹1,000',
  );
  // Only the banks are asked for; All remaining match leaves the filled ones as they are.
  const matches = page.getByRole('button', { name: 'Matches' });
  await expect(matches).toHaveCount(2);
  const progress = page
    .getByRole('list', { name: 'Close progress' })
    .getByRole('link', { name: /^Balances/ });
  await expect(progress).toContainText('5/7');
  await page.getByRole('button', { name: 'All remaining match' }).click();
  await expectToast(page, '2 balances match');
  await expect(progress).toContainText('7/7');
  await expect(homes).toContainText('From the app');

  // Another figure can be entered: then it is a gap like any other's.
  await homes.getByRole('button', { name: /^Change/ }).click();
  const input = homes.getByLabel(HOMES, { exact: true });
  await input.fill('4000');
  await input.press('Enter');
  await expect(homes).toContainText(/AED\s?500 unaccounted · see Gaps/);
  await homes.getByRole('button', { name: /^Change/ }).click();
  await homes.getByRole('button', { name: 'Matches' }).click();
  await expect(homes).toContainText('Matched');
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the group, a balance’s page and its actions', async ({ page }) => {
    await page.goto('/accounts');
    await expect(
      page.getByRole('link', { name: /^E2E Owed Homes Owes you AED\s?4,500 ≈ ₹1,04,765/ }),
    ).toBeVisible();
    const settled = page.getByRole('button', { name: /^\d+ settled$/ });
    expect((await settled.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await settled.click();
    await expect(accountRow(page, RAVI)).toBeVisible();

    await accountRow(page, HOMES).click();
    await expect(page.getByTestId('account-hero')).toContainText(/Owes you\s*AED\s?4,500/);
    const tiles = actions(page).getByRole('link');
    await expect(tiles).toHaveCount(4);
    for (const box of await tiles.evaluateAll((els) =>
      els.map((el) => ({
        height: el.getBoundingClientRect().height,
        cut: el.scrollWidth > el.clientWidth,
      })),
    )) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.cut).toBe(false);
    }

    // An owed part opens its payment as a sheet over the page.
    await recent(page).getByTestId('txn-row').filter({ hasText: 'Deposit' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Edit transaction' })
        .or(page.getByRole('dialog', { name: 'Edit expense' })),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/transactions/${ids.agent}$`));
  });

  test('a payment’s row says who owes how much of it', async ({ page }) => {
    await page.goto(LIST);
    const dinner = row(page, 'E2E Skyline Hotel');
    await expect(dinner.getByTestId('row-amount')).toHaveText('−₹300');
    await expect(dinner.getByTestId('row-owed')).toHaveText(`₹200 owed by ${CO}`);
    await expect(page.getByTestId('list-summary')).toHaveText(
      '9 transactions · Spent ₹1,04,915 · In ₹9,580',
    );
  });
});
