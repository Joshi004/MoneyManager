/**
 * Phase 8.7a–b (SPEC §6.1 and §6.6, v0.21, v0.54): Reset balance on a bank account records the
 * difference as Unaccounted with the reason; Update value on an `other` account is a value change,
 * which moves net worth but not income or spending. Home's Net worth card adds cash, investments
 * and other assets.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  addAccount,
  expectBalance,
  expectToast,
  netWorthFigure as netWorth,
  openAccount,
  statsTotals,
} from './helpers';

test.describe.configure({ mode: 'serial' });

/** This month's income, from Stats (UX_PLAN U6 moved it off Home). */
const income = async (page: Page) => {
  const text = (await (await statsTotals(page)).textContent()) ?? '';
  const m = /Income₹([\d,]+)/.exec(text);
  return m ? Number(m[1]!.replace(/,/g, '')) : 0;
};

type Action = 'Reset balance' | 'Update value';

async function updateValue(
  page: Page,
  action: Action,
  account: string,
  balance: string,
  reason: string,
) {
  // From the account's page (UX_PLAN U10.3).
  await openAccount(page, account);
  await page.getByTestId('account-actions').getByRole('button', { name: action }).click();
  const dialog = page.getByRole('dialog', { name: `${action}: ${account}` });
  await dialog.getByLabel('Balance', { exact: true }).fill(balance);
  await dialog.getByLabel('Reason').fill(reason);
  return dialog;
}

test('Reset balance: Unaccounted on a bank account, a value change on an other account', async ({
  page,
}) => {
  await addAccount(page, { name: 'NW Bank', type: 'Bank', currency: 'INR', opening: '10,000' });
  await addAccount(page, { name: 'NW Gold', type: 'Other', currency: 'INR', opening: '50,000' });
  const before = await netWorth(page);
  const incomeBefore = await income(page);

  // A bank account with ₹1,000 less than the app thinks.
  let dialog = await updateValue(
    page,
    'Reset balance',
    'NW Bank',
    '9000',
    'Cash withdrawn, not recorded',
  );
  // Never checked before, so the sheet asks (v0.54).
  await dialog.getByRole('radio', { name: /Record as unaccounted/ }).check();
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    '₹1,000 recorded as unaccounted spending.',
  );
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expectToast(page, 'NW Bank updated');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('account-hero')).toContainText('₹9,000');
  await expectBalance(page, 'NW Bank', '₹9,000');
  await page.goto('/transactions?q=Cash%20withdrawn');
  const row = page.getByRole('link').filter({ hasText: 'Cash withdrawn, not recorded' });
  await expect(row).toContainText('Unaccounted');

  // Gold is worth ₹5,000 more: a value change, not income.
  dialog = await updateValue(page, 'Update value', 'NW Gold', '55000', 'Gold rate, 19 Dec');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    '₹5,000 more, recorded as a value change (not income or spending).',
  );
  await dialog.getByRole('button', { name: 'Update value' }).click();
  await expectToast(page, 'NW Gold updated');
  await expectBalance(page, 'NW Gold', '₹55,000');

  // Net worth moved by both; income didn't.
  expect(await netWorth(page)).toBeCloseTo(before - 1_000 + 5_000, 2);
  await expect(page.getByTestId('net-worth')).toContainText('Other assets');
  expect(await income(page)).toBe(incomeBefore);
});

test('Reset balance needs a reason', async ({ page }) => {
  const dialog = await updateValue(page, 'Reset balance', 'NW Bank', '8000', '');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog.getByText('Give a reason')).toBeVisible();
});
