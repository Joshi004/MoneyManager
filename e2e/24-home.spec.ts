/**
 * Home (UX_PLAN U6, SPEC §6.12 v0.34): spending against the limits with the per-day line, the
 * categories over budget first, a category's sheet (sub-categories, Edit limit, Add expense), the
 * Inbox card, a past month without pace, the desktop table and chart, and on a phone 8 categories
 * then All categories. Sets up its own account, expenses and limits, so it also runs on its own.
 * Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import { expectToast, homeSpending } from './helpers';

test.describe.configure({ mode: 'serial' });

function monthOffset(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}

const LAST = monthOffset(-1);

function row(page: Page, category: string) {
  return page.locator(`[data-testid="budget-row"][data-category="${category}"]`);
}

function limitField(page: Page, category: string) {
  return page.getByRole('textbox', { name: `Limit for ${category}` });
}

/** A limit typed into the desktop table (Budgets or Home): focus first, as 23-budgets does. */
async function setLimitInPlace(page: Page, category: string, amount: string) {
  const field = limitField(page, category);
  await field.click();
  await field.fill(amount);
  await field.press('Enter');
  await expectToast(page, `${category}: limit saved`);
}

async function openSheet(page: Page, category: string) {
  await row(page, category)
    .getByRole('button', { name: `Open ${category}` })
    .click();
  const sheet = page.getByTestId('category-sheet');
  await expect(sheet.getByRole('heading', { name: category })).toBeVisible();
  return sheet;
}

test('a category over its limit comes first, with the per-day line and the chart', async ({
  page,
}) => {
  // Through the API: an account, a ₹500 tax (over its ₹100 limit), a sub-category expense and an
  // uncategorised one.
  const today = new Date().toLocaleDateString('en-CA');
  const account = await page.request.post('/api/accounts', {
    data: {
      name: 'Home E2E',
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_00_000_00,
      openingDate: `${today.slice(0, 7)}-01`,
    },
  });
  expect(account.ok()).toBe(true);
  const accountId = ((await account.json()) as { id: string }).id;
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const idOf = (name: string) => categories.find((c) => c.name === name)!.id;
  for (const [category, amount] of [
    ['Taxes', 500_00],
    ['Food delivery', 200_00],
    ['Uncategorized', 75_00],
  ] as const) {
    const res = await page.request.post('/api/transactions', {
      data: { type: 'expense', accountId, amount, categoryId: idOf(category), date: today },
    });
    expect(res.ok()).toBe(true);
  }

  // Enough limits for more than 8 categories on Home (the phone test below).
  await page.goto('/budgets');
  for (const [category, amount] of [
    ['Taxes', '100'],
    ['Entertainment', '5000'],
    ['Subscriptions', '2000'],
    ['Family', '3000'],
    ['Personal care', '1000'],
    ['Health', '4000'],
    ['Insurance', '6000'],
    ['Utilities', '7000'],
  ] as const) {
    await setLimitInPlace(page, category, amount);
  }

  await page.goto('/');
  await expect(page.getByTestId('month-day')).toHaveText(/^Day \d+ of \d+$/);
  await expect(page.getByTestId('budget-left')).toContainText(/₹[\d,]+\/day for \d+ days?$/);
  await expect(page.getByTestId('budget-row').first()).toHaveAttribute('data-category', 'Taxes');
  await expect(row(page, 'Taxes')).toContainText('₹400 over');
  await expect(row(page, 'Taxes').getByRole('meter')).toHaveAttribute(
    'aria-valuetext',
    /₹500 of ₹100.*Over budget/,
  );

  // The desktop chart, with today's figures in its readout.
  await expect(page.getByTestId('spending-chart')).toBeVisible();
  await expect(page.getByTestId('spending-readout')).toContainText(`Day ${new Date().getDate()}`);
});

test('the desktop table edits a limit in place on Home', async ({ page }) => {
  await page.goto('/');
  // Home lists only categories with a limit or spending; Health has one from the first test.
  await expect(limitField(page, 'Health')).toHaveValue('4,000');
  await setLimitInPlace(page, 'Health', '4500');
  await page.reload();
  await expect(limitField(page, 'Health')).toHaveValue('4,500');
  // System categories are listed with their spending but can't have a limit: no field.
  await expect(row(page, 'Uncategorized')).toContainText('₹75');
  await expect(limitField(page, 'Uncategorized')).toHaveCount(0);
});

test('Edit limit from a category sheet moves its bar', async ({ page }) => {
  await page.goto('/');
  const sheet = await openSheet(page, 'Taxes');
  await expect(sheet.getByTestId('category-spent')).toHaveText('₹500');
  await sheet.getByRole('button', { name: 'Edit limit' }).click();

  const editor = page.getByRole('dialog', { name: 'Taxes' });
  const amount = editor.getByLabel('Limit', { exact: true });
  await expect(amount).toHaveValue('100');
  await amount.click();
  await amount.fill('1000');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Limit saved');
  await expect(editor).toBeHidden();

  await expect(row(page, 'Taxes').getByRole('meter')).toHaveAttribute(
    'aria-valuetext',
    /₹500 of ₹1,000/,
  );
  await expect(row(page, 'Taxes').getByRole('meter')).not.toHaveAttribute(
    'aria-valuetext',
    /Over budget/,
  );
});

test('Add expense from a category sheet opens the form with that category', async ({ page }) => {
  await page.goto('/');
  const sheet = await openSheet(page, 'Taxes');
  await sheet.getByRole('button', { name: 'Add expense' }).click();
  await expect(page).toHaveURL(/\/add\?type=expense&categoryId=/);
  await expect(page.getByRole('radio', { name: 'Expense' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Taxes', exact: true, pressed: true }).first(),
  ).toBeVisible();
  // Back comes to Home, not to the sheet.
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(page.getByTestId('category-sheet')).toHaveCount(0);
});

test('a past month shows its final figures without pace or per-day', async ({ page }) => {
  await page.goto(`/?month=${LAST}`);
  await expect(homeSpending(page)).toBeVisible();
  await expect(page.getByTestId('month-day')).toHaveCount(0);
  await expect(page.getByText(/\/day/)).toHaveCount(0);
  for (const meter of await page.getByRole('meter').all()) {
    await expect(meter).not.toHaveAttribute('aria-valuetext', /expected by today/);
  }
});

test('a pasted SMS shows on Home as a message to review', async ({ page }) => {
  await page.goto('/');
  await expect(homeSpending(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  const card = page.getByTestId('inbox-card');
  const before =
    (await card.count()) > 0 ? Number(/\d+/.exec((await card.textContent()) ?? '')![0]) : 0;

  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.goto('/inbox/paste');
  await page
    .getByLabel('Bank messages')
    .fill(`Spent Rs.777 On HDFC Bank Card 5501 At E2E HOME CARD On ${ymd}:10:00:00`);
  await expect(page.getByTestId('paste-count')).toHaveText('1 message');
  await page.getByRole('button', { name: 'Add 1 message' }).click();
  await expect(page).toHaveURL(/\/inbox$/);

  await page.goto('/');
  const after = before + 1;
  await expect(card).toHaveText(`${after} ${after === 1 ? 'message' : 'messages'} to review`);
  await card.click();
  await expect(page).toHaveURL(/\/inbox$/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('8 categories, then All categories; a category sheet closes with Back', async ({ page }) => {
    await page.goto('/');
    const list = page.getByTestId('home-categories');
    const rows = list.getByTestId('budget-row');
    await expect(rows).toHaveCount(8);
    const all = list.getByRole('button', { name: /^All categories \(\d+\)$/ });
    const n = Number(/\((\d+)\)/.exec((await all.textContent()) ?? '')![1]);
    expect(n).toBeGreaterThan(8);
    await all.click();
    await expect(rows).toHaveCount(n);
    await expect(list.getByRole('button', { name: 'Fewer categories' })).toBeVisible();

    await row(page, 'Food').getByRole('button').click();
    const sheet = page.getByRole('dialog', { name: 'Food' });
    await expect(sheet).toHaveAttribute('data-panel', 'sheet');
    await expect(sheet.getByTestId('sub-categories')).toContainText('Food delivery');
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });
});
