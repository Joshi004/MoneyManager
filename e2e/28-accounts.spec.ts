/**
 * Accounts (UX_PLAN U10, SPEC §6.1 v0.40): the grouped list with its subtotals and summary line,
 * an account's page (the month-end trend from the ledger and a closed month, the prefilled
 * actions, Reset balance, closing a debit card with Undo, closing and reopening the account, See
 * all), the phone's pushed page, and the Mac's two panes with their keys. Sets up its own
 * accounts through the API, so it also runs on its own. Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import {
  accountAction,
  accountChip,
  accountRow,
  addAccount,
  editAccount,
  expectToast,
  filterChip,
  openAccount,
  openDetails,
  pickCategory,
} from './helpers';

test.describe.configure({ mode: 'serial' });

const SAVINGS = 'E2E Acc Savings';
const CARD = 'E2E Acc Card';
const DIRHAM = 'E2E Acc Dirham';
const SPARE = 'E2E Acc Spare';

/** `YYYY-MM` of the local month `n` months from now. */
function month(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
/** The chart's month label ("Sep 2026": the app's one spelling, U16, not en-GB's "Sept"). */
const monthName = async (_page: Page, m: string) =>
  `${MONTH_SHORT[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

const ids: Record<string, string> = {};

async function create(page: Page, data: Record<string, unknown>): Promise<string> {
  const res = await page.request.post('/api/accounts', {
    data: { currency: 'INR', openingDate: `${month(0)}-01`, ...data },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function txn(page: Page, data: Record<string, unknown>) {
  const res = await page.request.post('/api/transactions', { data: { currency: 'INR', ...data } });
  expect(res.status(), await res.text()).toBe(201);
}

test('setup: four accounts, four months of a savings account and a closed month', async ({
  page,
}) => {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const cat = (name: string) => categories.find((c) => c.name === name)!.id;

  ids[SAVINGS] = await create(page, {
    name: SAVINGS,
    type: 'bank',
    institution: 'HDFC Bank',
    last4: '5591',
    cards: [{ last4: '7719', name: 'E2E Debit' }],
    openingBalance: 10_000_00,
    openingDate: `${month(-4)}-01`,
  });
  ids[CARD] = await create(page, {
    name: CARD,
    type: 'credit_card',
    institution: 'Axis Bank',
    last4: '6692',
    openingBalance: -2_500_00,
  });
  ids[DIRHAM] = await create(page, {
    name: DIRHAM,
    type: 'bank',
    currency: 'AED',
    openingBalance: 1_000_00,
  });
  ids[SPARE] = await create(page, { name: SPARE, type: 'wallet', openingBalance: 500_00 });

  const accountId = ids[SAVINGS];
  // Month-ends: 15,000 · 14,000 · 12,000 · 12,000; today 11,500.
  await txn(page, {
    type: 'income',
    accountId,
    amount: 5_000_00,
    categoryId: cat('Salary'),
    date: `${month(-4)}-05`,
    merchant: 'E2E Acc Payroll',
  });
  await txn(page, {
    type: 'expense',
    accountId,
    amount: 1_000_00,
    categoryId: cat('Groceries'),
    date: `${month(-3)}-10`,
    merchant: 'E2E Acc Grocer',
  });
  await txn(page, {
    type: 'expense',
    accountId,
    amount: 2_000_00,
    categoryId: cat('Groceries'),
    date: `${month(-2)}-10`,
    merchant: 'E2E Acc Grocer',
  });
  await txn(page, {
    type: 'expense',
    accountId,
    amount: 500_00,
    categoryId: cat('Groceries'),
    date: `${month(0)}-01`,
    merchant: 'E2E Acc Market',
  });
  // Three months back closed at 14,100 (the closed figure beats the ledger's 14,000).
  const closed = await page.request.put(`/api/months/${month(-3)}/snapshots`, {
    data: { balances: [{ accountId, balance: 14_100_00 }] },
  });
  expect(closed.status()).toBe(200);
});

test('the list: groups with subtotals, Outstanding on cards, ≈ on a foreign account, the summary', async ({
  page,
}) => {
  await page.goto('/accounts');
  await expect(page.getByTestId('accounts-summary')).toContainText(/Cash .*₹/);
  await expect(page.getByTestId('accounts-summary')).toContainText(/Card debt .*₹/);
  const banks = page.getByTestId('account-group-bank');
  await expect(banks.getByRole('heading', { name: /^Bank accounts \(\d+\)$/ })).toBeVisible();
  // The bank group's subtotal is "≈" with the AED account in it, or none while AED has no rate.
  if ((await banks.getByTestId('group-total').count()) > 0) {
    await expect(banks.getByTestId('group-total')).toContainText('≈ ₹');
  }
  const cards = page.getByTestId('account-group-credit_card');
  await expect(cards.getByTestId('group-total')).toContainText('Outstanding ₹');
  await expect(accountRow(page, CARD)).toContainText('Outstanding');
  await expect(accountRow(page, CARD)).toContainText('₹2,500');
  await expect(accountRow(page, SAVINGS)).toContainText('HDFC Bank · ··5591 · 1 card');
  await expect(accountRow(page, DIRHAM)).toContainText(/≈ ₹|No rate yet/);
  // The Mac: nothing chosen yet on the right.
  await expect(page.getByText('No account selected')).toBeVisible();
});

test('the trend: the ledger month by month, a closed month, today', async ({ page }) => {
  await openAccount(page, SAVINGS);
  const trend = page.getByTestId('account-trend');
  await expect(trend.getByRole('heading', { name: 'Balance at month-end' })).toBeVisible();
  await expect(page.getByTestId('trend-readout')).toContainText(/Today · ₹11,500/);
  await trend.getByRole('button', { name: 'Table' }).click();
  const rowOf = async (m: string) =>
    trend.getByRole('row').filter({ hasText: await monthName(page, m) });
  await expect(await rowOf(month(-4))).toContainText(/₹15,000.*not closed yet/);
  await expect(await rowOf(month(-3))).toContainText(/₹14,100.*closed/);
  await expect(await rowOf(month(-2))).toContainText(/₹12,000.*not closed yet/);
  // No transactions last month (which other specs lock): the ledger carries the balance on.
  await expect(await rowOf(month(-1))).toContainText(/₹12,000/);
  await expect(await rowOf(month(0))).toContainText(/₹11,500.*today/);
  await expect(await rowOf(month(-5))).toContainText('not open yet');
});

test('prefilled actions: Add on the account, Transfer from it, Pay bill to a card', async ({
  page,
}) => {
  await openAccount(page, SAVINGS);
  const actions = page.getByTestId('account-actions');

  await actions.getByRole('link', { name: 'Transfer' }).click();
  await expect(accountChip(page, 'From')).toContainText(SAVINGS);
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();

  await actions.getByRole('link', { name: 'Add' }).click();
  await expect(accountChip(page, 'Account')).toContainText(SAVINGS);
  await page.getByLabel('Amount', { exact: true }).fill('250');
  await pickCategory(page, 'Groceries');
  await openDetails(page);
  await page.getByLabel('Merchant').fill('E2E Acc Corner');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');
  // Back on the page, the new row under Recent, without the account's name repeated.
  await expect(page).toHaveURL(new RegExp(`/accounts/${ids[SAVINGS]}$`));
  const recent = page.getByRole('region', { name: 'Recent' });
  const row = recent.getByRole('link').filter({ hasText: 'E2E Acc Corner' });
  await expect(row).toBeVisible();
  await expect(row.getByTestId('row-subtitle')).not.toContainText(SAVINGS);

  await openAccount(page, CARD);
  await page.getByTestId('account-actions').getByRole('link', { name: 'Pay bill' }).click();
  await expect(accountChip(page, 'To')).toContainText(CARD);
  await expect(accountChip(page, 'From')).not.toContainText(CARD);
  await page.goBack();
});

test('Reset balance from the page', async ({ page }) => {
  await openAccount(page, DIRHAM);
  await page.getByTestId('account-actions').getByRole('button', { name: 'Reset balance' }).click();
  const dialog = page.getByRole('dialog', { name: `Reset balance: ${DIRHAM}` });
  await dialog.getByLabel('Balance', { exact: true }).fill('1200');
  await dialog.getByLabel('Reason').fill('Interest');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expectToast(page, `${DIRHAM} updated`);
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('account-hero')).toContainText('1,200');
});

test('closing a debit card: at once, with Undo; Edit shows it closed', async ({ page }) => {
  await openAccount(page, SAVINGS);
  const cards = page.getByRole('region', { name: 'Cards' });
  const card = cards.getByRole('listitem').filter({ hasText: 'Debit ··7719' });
  await expect(card).toContainText('Active');
  await cards.getByRole('button', { name: 'Close card ··7719' }).click();
  await expectToast(page, 'Debit ··7719 closed');
  await expect(card).toContainText('Closed');
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'Debit ··7719 closed' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expectToast(page, 'Debit ··7719 reopened');
  await expect(card).toContainText('Active');

  await cards.getByRole('button', { name: 'Close card ··7719' }).click();
  await expect(card).toContainText('Closed');
  const dialog = await editAccount(page, SAVINGS);
  await expect(dialog.getByLabel('Card 1: closed')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('close and reopen the account from its page', async ({ page }) => {
  await openAccount(page, SPARE);
  await accountAction(page, 'Close account');
  const confirm = page.getByRole('alertdialog', { name: `Close ${SPARE}?` });
  await confirm.getByRole('button', { name: 'Close account' }).click();
  await expectToast(page, `${SPARE} closed`);
  const banner = page.getByTestId('account-closed');
  await expect(banner).toContainText('Closed on');
  await expect(page.getByTestId('account-actions')).toBeHidden();
  // The Mac keeps it selected, now under Closed accounts.
  await expect(
    page.getByTestId('closed-accounts').getByRole('link', { name: new RegExp(SPARE) }),
  ).toHaveAttribute('aria-current', 'page');
  await banner.getByRole('button', { name: 'Reopen account' }).click();
  await expectToast(page, `${SPARE} reopened`);
  await expect(page.getByTestId('account-actions')).toBeVisible();
});

test('See all opens the account’s transactions on its latest month', async ({ page }) => {
  await openAccount(page, SAVINGS);
  await page.getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/transactions\\?accountId=${ids[SAVINGS]}&month=${month(0)}`),
  );
  await expect(filterChip(page, 'Account')).toHaveText(`Account: ${SAVINGS}`);
  await expect(page.getByTestId('txn-row').filter({ hasText: 'E2E Acc Corner' })).toBeVisible();
});

test.describe('on the Mac', () => {
  test('a row opens the account beside the list; j/k and the arrows walk it with replace', async ({
    page,
  }) => {
    await page.goto('/accounts');
    const list = page.getByTestId('accounts-list-pane');
    await accountRow(page, SAVINGS).click();
    await expect(page).toHaveURL(new RegExp(`/accounts/${ids[SAVINGS]}$`));
    const pane = page.getByTestId('account-pane');
    await expect(pane.getByRole('heading', { name: SAVINGS })).toBeVisible();
    await expect(list).toBeVisible();
    await expect(accountRow(page, SAVINGS)).toHaveAttribute('aria-current', 'page');

    await page.keyboard.press('ArrowDown');
    await expect(page).not.toHaveURL(new RegExp(`/accounts/${ids[SAVINGS]}$`));
    await expect(accountRow(page, SAVINGS)).not.toHaveAttribute('aria-current', 'page');
    await expect(list.locator('[aria-current="page"]')).toBeFocused();
    await page.keyboard.press('k');
    await expect(page).toHaveURL(new RegExp(`/accounts/${ids[SAVINGS]}$`));
    await page.keyboard.press('j');
    await expect(page).not.toHaveURL(new RegExp(`/accounts/${ids[SAVINGS]}$`));
    // One Back leaves the walk: the list as it was before the click.
    await page.goBack();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.getByText('No account selected')).toBeVisible();

    // ↑ on the first row stays there.
    const first = list.getByRole('link').first();
    await first.click();
    const url = page.url();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('k');
    await expect(first).toHaveAttribute('aria-current', 'page');
    expect(page.url()).toBe(url);
  });

  test('a new account is selected once added; Back returns to the list', async ({ page }) => {
    await addAccount(page, { name: 'E2E Acc New', type: 'Bank', currency: 'INR', opening: '100' });
    await expect(page.getByRole('region', { name: 'E2E Acc New' })).toBeVisible();
    await expect(page).toHaveURL(/\/accounts\/[^/?]+$/);
    await expect(accountRow(page, 'E2E Acc New')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });

  test('a row pushes the account page; Back returns to the list where it was', async ({ page }) => {
    await page.goto('/accounts');
    const row = accountRow(page, SAVINGS);
    await row.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    await row.tap();
    await expect(page.getByRole('heading', { level: 1, name: SAVINGS })).toBeVisible();
    await expect(page.getByTestId('accounts-list-pane')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back' }).tap();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(row).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
  });
});
