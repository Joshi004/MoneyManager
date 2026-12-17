import { expect, type Locator, type Page } from '@playwright/test';

/** Wait for a toast with this text (sonner). */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
}

export interface NewAccount {
  name: string;
  type: 'Bank' | 'Credit card' | 'Wallet' | 'Cash' | 'Lent' | 'Other';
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

/** The row for an account on the Accounts screen (matched by its exact name). */
export function accountRow(page: Page, name: string): Locator {
  return page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) });
}

export async function expectBalance(page: Page, name: string, formatted: string) {
  await page.goto('/accounts');
  await expect(accountRow(page, name)).toContainText(formatted);
}

/** Choose an account in a native <select> by the account's name. */
export async function selectAccount(select: Locator, name: string) {
  const option = select
    .locator('option')
    .filter({ hasText: new RegExp(`^${escape(name)} (··|\\()`) });
  await select.selectOption((await option.getAttribute('value'))!);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface NewTxn {
  type: 'Expense' | 'Income' | 'Transfer' | 'Refund';
  amount: string;
  category?: string;
  account?: string;
  to?: string;
  merchant?: string;
  date?: string;
}

/** Fill the Add form (already open) without saving. */
export async function fillTxn(page: Page, t: NewTxn) {
  await page.getByRole('radio', { name: t.type, exact: true }).click();
  await page.getByLabel('Amount', { exact: true }).fill(t.amount);
  if (t.category) await page.getByRole('button', { name: t.category, exact: true }).first().click();
  if (t.account)
    await selectAccount(
      page.getByLabel(t.type === 'Transfer' ? 'From' : 'Account', { exact: true }),
      t.account,
    );
  if (t.to) await selectAccount(page.getByLabel('To', { exact: true }), t.to);
  if (t.merchant) await page.getByLabel('Merchant').fill(t.merchant);
  if (t.date) await page.getByLabel('Date').fill(t.date);
}

export async function addTxn(page: Page, t: NewTxn) {
  await page.goto('/add');
  await fillTxn(page, t);
  await page.getByRole('button', { name: `Add ${t.type.toLowerCase()}` }).click();
  await expectToast(page, 'Added');
}

/** Home: this month's totals converted to the base currency (INR). */
export function baseTotals(page: Page): Locator {
  return page.getByRole('region', { name: 'Totals in INR' });
}

/**
 * Home: the totals for one original currency, from the "By currency" breakdown (opened if
 * needed). When the month has only INR there is no breakdown, and the INR totals are the base card.
 */
export async function currencyTotals(page: Page, currency: string): Promise<Locator> {
  await expect(baseTotals(page)).toBeVisible();
  const toggle = page.getByRole('button', { name: 'By currency' });
  if ((await toggle.count()) === 0) return baseTotals(page);
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  return page.getByRole('region', { name: `${currency} totals` });
}

/** This month's INR spending on Home (INR transactions only), as a number of rupees. */
export async function inrSpending(page: Page): Promise<number> {
  const card = await currencyTotals(page, 'INR');
  await expect(card).toBeVisible();
  const text = (await card.textContent()) ?? '';
  const match = /Spending₹([\d,]+)/.exec(text);
  if (!match) throw new Error(`No INR spending in: ${text}`);
  return Number(match[1]!.replace(/,/g, ''));
}
