/**
 * Phase 4: month-end close (owner 🧪 steps 1–5). Earlier files' accounts open this month, so
 * last month holds only the account created here.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  addTxn,
  closeRow,
  enterBalance,
  expectToast,
  fillTxn,
  lockMonth,
  recordGap,
} from './helpers';

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const LAST = `${lastMonthDate.getFullYear()}-${pad(lastMonthDate.getMonth() + 1)}`;
const LAST_LABEL = lastMonthDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

test.describe.configure({ mode: 'serial' });

async function addAxisFromLastMonth(page: Page) {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Axis');
  await dialog.getByLabel('Type').selectOption({ label: 'Bank' });
  await dialog.getByLabel('Currency').fill('INR');
  await dialog.getByLabel('Opening balance').fill('50,000');
  await dialog.getByLabel('As of').fill(`${LAST}-01`);
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'Axis added');
}

test('🧪 1–4: a ₹500 gap on Axis is shown, partly explained, recorded as Unaccounted and locked', async ({
  page,
}) => {
  await addAxisFromLastMonth(page);
  await addTxn(page, {
    type: 'Expense',
    amount: '2000',
    category: 'Food',
    account: 'Axis',
    date: `${LAST}-10`,
  });

  // Home offers to close last month.
  await page.goto('/');
  const prompt = page.getByTestId('close-month-prompt');
  await expect(prompt).toHaveText(`${LAST_LABEL} is ready to close`);
  await prompt.click();
  await expect(page).toHaveURL(new RegExp(`/months/${LAST}/close$`));
  await expect(page.getByRole('heading', { name: `Close ${LAST_LABEL}` })).toBeVisible();

  // 🧪 1: enter Axis ₹500 lower than expected: the difference shows while typing, Enter saves.
  const row = closeRow(page, 'Axis');
  await expect(row).toContainText('Expected ₹48,000');
  await row.getByLabel('Axis', { exact: true }).fill('47,500');
  await expect(row).toContainText('Difference: ₹500 unaccounted');
  await enterBalance(page, 'Axis', '47,500');
  await expect(row).toContainText('₹500 unaccounted');

  // 🧪 2: Axis ₹500 unaccounted, and ₹500 overall (the Mac's column beside the sections).
  const gap = page.getByTestId('gap-row').filter({ hasText: 'Axis' });
  await expect(gap).toContainText('Axis · ₹500 unaccounted');
  await expect(page.getByTestId('unaccounted-spend')).toContainText('₹500');
  await expect(page.getByRole('button', { name: `Lock ${LAST_LABEL}` })).toBeDisabled();
  await expect(page.getByText('1 gap left')).toBeVisible();

  // Find it: a forgotten ₹200 spend explains part of it, added over the checklist.
  await gap.getByRole('link', { name: 'Find it' }).click();
  // The date chip's sheet holds the date (UX_PLAN U7).
  await page.getByRole('button', { name: /^Date ?:/ }).click();
  const dateSheet = page.getByRole('dialog', { name: 'Date', exact: true });
  await expect(dateSheet.getByLabel('Date', { exact: true })).toHaveValue(
    `${LAST}-${pad(new Date(lastMonthDate.getFullYear(), lastMonthDate.getMonth() + 1, 0).getDate())}`,
  );
  await dateSheet.getByRole('button', { name: 'Done' }).click();
  await expect(dateSheet).toBeHidden();
  await fillTxn(page, { type: 'Expense', amount: '200', category: 'Groceries' });
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page).toHaveURL(new RegExp(`/months/${LAST}/close$`));
  await expect(gap).toContainText('Axis · ₹300 unaccounted');

  // 🧪 3: record the rest as Unaccounted, with a reason → ₹0.
  await recordGap(page, 'Axis', 'Cash spends');
  await expect(page.getByTestId('no-gaps')).toBeVisible();
  await expect(page.getByTestId('unaccounted-spend')).toContainText('₹0');

  // 🧪 4: Total Reduction = previous Total Cash 50,000 + income 0 − Total Cash 47,500.
  await page.getByText('Sheet figures', { exact: true }).click();
  await expect(page.getByTestId('total-reduction')).toContainText('₹2,500');
  // Deficit = invested 0 + counted expense 2,500 (gap included) − Total Reduction 2,500.
  await expect(page.getByTestId('deficit')).toContainText('₹0');

  // Lock with a note.
  await lockMonth(page, LAST_LABEL, 'Test close');
  await expect(page).toHaveURL(new RegExp(`/months/${LAST}$`));
  // The month now reads as its review, with the notes; the tables are under Details.
  await expect(page.getByTestId('review-headline')).toBeVisible();
  await expect(page.getByText(/^Locked on/)).toBeVisible();
  await expect(page.getByText('Test close')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tracking' })).toContainText('Unaccounted ₹300');
  await page.getByText('Details', { exact: true }).click();
  await expect(page.getByText('Unaccounted', { exact: true })).toBeVisible();

  // The months list no longer asks to close it and shows its net worth; Home stops asking.
  await page.goto('/months');
  const listRow = page.locator(`a[href="/months/${LAST}"]`);
  await expect(listRow).toContainText('₹');
  await expect(listRow.getByTestId('month-status')).toHaveCount(0);
  await expect(page.getByRole('link', { name: `Close ${LAST_LABEL}` })).toBeHidden();
  await page.goto('/');
  await expect(page.getByTestId('close-month-prompt')).toBeHidden();
});

test('🧪 5: a transaction in the locked month is blocked until the month is unlocked with a reason', async ({
  page,
}) => {
  await page.goto(`/transactions?month=${LAST}`);
  const food = page.getByRole('link').filter({ hasText: 'Food' });
  await expect(food.getByTestId('txn-locked')).toBeVisible();
  await food.click();

  await expect(
    page.getByRole('status').filter({ hasText: `${LAST_LABEL} is locked` }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Locked' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Delete transaction' })).toBeHidden();

  await page.getByRole('button', { name: 'Unlock month' }).click();
  const dialog = page.getByRole('dialog', { name: /^Unlock / });
  await dialog.getByRole('button', { name: 'Unlock month' }).click();
  await expect(dialog.getByText('Give a reason for unlocking')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Fix a test amount');
  await dialog.getByRole('button', { name: 'Unlock month' }).click();
  await expectToast(page, `${LAST_LABEL} unlocked`);

  await page.getByLabel('Amount', { exact: true }).fill('2100');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');

  await page.goto(`/months/${LAST}`);
  await expect(page.getByText('Fix a test amount')).toBeVisible();
  await expect(page.getByText('Not closed yet')).toBeVisible();
  await expect(page.getByRole('link', { name: `Close ${LAST_LABEL}` })).toBeVisible();
});

test('the checklist works on a phone: full screen, the gap must be resolved to lock', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/more');
  await page.getByRole('link', { name: /Month close/ }).click();
  // More's own Month close row also reads "Close ‹month›": wait for the Month close page first.
  await expect(page).toHaveURL(/\/months$/);
  await page.getByRole('link', { name: `Close ${LAST_LABEL}` }).click();
  await expect(page.getByRole('list', { name: 'Close progress' })).toBeVisible();
  // Full screen: no tab bar, a ✕ instead of Back.
  await expect(page.locator('nav[aria-label="Main"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  // The edit above added ₹100 of spending, so Axis is ₹100 over its actual balance.
  const row = closeRow(page, 'Axis');
  await expect(row).toContainText('₹100 more than expected');
  await expect(page.getByTestId('gap-row')).toContainText('₹100 more than expected');
  const lock = page.getByRole('button', { name: `Lock ${LAST_LABEL}` });
  await expect(lock).toBeDisabled();
  await expect(page.getByTestId('lock-bar')).toContainText('1 gap left');
  // Change opens the field again, with Matches in thumb reach.
  await row.getByRole('button', { name: /^Change/ }).click();
  const matches = row.getByRole('button', { name: 'Matches' });
  expect((await matches.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await row.getByLabel('Axis', { exact: true }).press('Escape');
  await recordGap(page, 'Axis', 'Edited amount');
  await expect(lock).toBeEnabled();
  await lockMonth(page, LAST_LABEL);
});
