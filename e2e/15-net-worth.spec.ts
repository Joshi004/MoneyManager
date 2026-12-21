/**
 * Phase 8.7a–b (SPEC §6.1 and §6.6, v0.21): Update value on a bank account records the difference
 * as Unaccounted with the reason; on an `other` account it is a value change, which moves net
 * worth but not income or spending. Home's Net worth card adds cash, investments and other assets.
 */
import { expect, test, type Page } from '@playwright/test';
import { accountRow, addAccount, baseTotals, expectToast } from './helpers';

test.describe.configure({ mode: 'serial' });

/** "₹1,234.50" → 1234.5 (the first amount in the text). */
const rupees = (text: string | null) => {
  const m = /(-?)₹([\d,]+(?:\.\d+)?)/.exec(text ?? '');
  if (!m) throw new Error(`No amount in ${text}`);
  return Number(`${m[1]}${m[2]!.replace(/,/g, '')}`);
};
const netWorth = async (page: Page) => {
  await page.goto('/net-worth');
  return rupees(await page.getByTestId('net-worth-total').textContent());
};
const income = async (page: Page) => {
  await page.goto('/');
  const totals = baseTotals(page);
  await expect(totals.or(page.getByText('No income or spending this month'))).toBeVisible();
  if ((await totals.count()) === 0) return 0;
  const text = (await totals.textContent()) ?? '';
  const m = /Income₹([\d,]+)/.exec(text);
  return m ? Number(m[1]!.replace(/,/g, '')) : 0;
};

async function updateValue(page: Page, account: string, balance: string, reason: string) {
  await page.goto('/accounts');
  await accountRow(page, account).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Update value' }).click();
  const dialog = page.getByRole('dialog', { name: `Update value: ${account}` });
  await dialog.getByLabel('Balance').fill(balance);
  await dialog.getByLabel('Reason').fill(reason);
  return dialog;
}

test('Update value: Unaccounted on a bank account, a value change on an other account', async ({
  page,
}) => {
  await addAccount(page, { name: 'NW Bank', type: 'Bank', currency: 'INR', opening: '10,000' });
  await addAccount(page, { name: 'NW Gold', type: 'Other', currency: 'INR', opening: '50,000' });
  const before = await netWorth(page);
  const incomeBefore = await income(page);

  // A bank account with ₹1,000 less than the app thinks.
  let dialog = await updateValue(page, 'NW Bank', '9000', 'Cash withdrawn, not recorded');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    '₹1,000 less, recorded as Unaccounted spending.',
  );
  await dialog.getByRole('button', { name: 'Update value' }).click();
  await expectToast(page, 'NW Bank updated');
  await expect(accountRow(page, 'NW Bank')).toContainText('₹9,000');
  await page.goto('/transactions?q=Cash%20withdrawn');
  const row = page.getByRole('link').filter({ hasText: 'Cash withdrawn, not recorded' });
  await expect(row).toContainText('Unaccounted');

  // Gold is worth ₹5,000 more: a value change, not income.
  dialog = await updateValue(page, 'NW Gold', '55000', 'Gold rate, 19 Dec');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    '₹5,000 more, recorded as a value change (not income or spending).',
  );
  await dialog.getByRole('button', { name: 'Update value' }).click();
  await expectToast(page, 'NW Gold updated');
  await expect(accountRow(page, 'NW Gold')).toContainText('₹55,000');

  // Net worth moved by both; income didn't.
  expect(await netWorth(page)).toBeCloseTo(before - 1_000 + 5_000, 2);
  await expect(page.getByTestId('net-worth')).toContainText('Other assets');
  expect(await income(page)).toBe(incomeBefore);
});

test('Update value needs a reason', async ({ page }) => {
  const dialog = await updateValue(page, 'NW Bank', '8000', '');
  await dialog.getByRole('button', { name: 'Update value' }).click();
  await expect(dialog.getByText('Give a reason')).toBeVisible();
});
