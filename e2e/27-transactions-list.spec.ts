/**
 * The Transactions list (UX_PLAN U9, SPEC §6.2 v0.39): day groups with each day's net spending,
 * the summary of the filtered list, filter chips and their sheets, search, sort by amount, and a
 * Stats drill-down's range as a chip. Sets up its own account and a month nothing else uses
 * (July 2017) through the API, so it also runs on its own. Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import { clearFilter, filterBy, filterChip } from './helpers';

test.describe.configure({ mode: 'serial' });

const MONTH = '2017-07';
const LIST = `/transactions?month=${MONTH}`;

async function categoryIds(page: Page): Promise<(name: string) => string> {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  return (name) => categories.find((c) => c.name === name)!.id;
}

function row(page: Page, text: string) {
  return page.getByRole('link').filter({ hasText: text });
}

test('a month in day groups: each day its net spending, the summary for the list', async ({
  page,
}) => {
  const account = await page.request.post('/api/accounts', {
    data: {
      name: 'E2E List Bank',
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_00_000_00,
      openingDate: '2017-01-01',
    },
  });
  expect(account.status()).toBe(201);
  const accountId = ((await account.json()) as { id: string }).id;
  const id = await categoryIds(page);
  const txns: Record<string, unknown>[] = [
    // 10 Jul: 450 + 320 − 50 = 720 spent.
    {
      type: 'expense',
      amount: 450_00,
      categoryId: id('Food delivery'),
      date: `${MONTH}-10`,
      merchant: 'Tasty Bowl',
    },
    {
      type: 'expense',
      amount: 320_00,
      categoryId: id('Transport'),
      date: `${MONTH}-10`,
      merchant: 'City Cab',
    },
    {
      type: 'refund',
      amount: 50_00,
      categoryId: id('Food delivery'),
      date: `${MONTH}-10`,
      merchant: 'Tasty Bowl refund',
    },
    // 11 Jul: income only, so no day total.
    {
      type: 'income',
      amount: 5_000_00,
      categoryId: id('Salary'),
      date: `${MONTH}-11`,
      merchant: 'Acme Payroll',
    },
    // A long month, to scroll: 15 days of groceries at ₹100.
    ...Array.from({ length: 15 }, (_, i) => ({
      type: 'expense',
      amount: 100_00,
      categoryId: id('Groceries'),
      date: `${MONTH}-${String(13 + i).padStart(2, '0')}`,
      merchant: `Corner Shop ${i + 1}`,
    })),
  ];
  for (const t of txns) {
    const res = await page.request.post('/api/transactions', { data: { accountId, ...t } });
    expect(res.status()).toBe(201);
  }

  await page.goto(LIST);
  const day10 = page.locator(`[data-testid="day-header"][data-date="${MONTH}-10"]`);
  await expect(day10.getByTestId('day-total')).toContainText('−₹720');
  await expect(day10.getByRole('heading')).toContainText(/10 Jul/);
  const day11 = page.locator(`[data-testid="day-header"][data-date="${MONTH}-11"]`);
  await expect(day11).toBeVisible();
  await expect(day11.getByTestId('day-total')).toHaveCount(0);
  // Newest first.
  await expect(page.getByTestId('day-header').first()).toHaveAttribute('data-date', `${MONTH}-27`);

  const summary = page.getByTestId('list-summary');
  await expect(summary).toHaveText('19 transactions · Spent ₹2,220 · In ₹5,000');
  await expect(page.getByText('19 transactions', { exact: true })).toBeVisible();

  // Filtered to income, the days add up income instead.
  await filterBy(page, 'Type', 'Income');
  await expect(day11.getByTestId('day-total')).toContainText('+₹5,000');
  await expect(summary).toHaveText('1 transaction · In ₹5,000');
  // Transfers have no day totals.
  await clearFilter(page, 'Type');
  await filterBy(page, 'Type', 'Transfer');
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();
});

test('a Stats drill-down shows its range as a chip; Back to months keeps the category', async ({
  page,
}) => {
  const id = await categoryIds(page);
  await page.goto(
    `/transactions?from=${MONTH}-01&to=${MONTH}-31&kind=spending&categoryId=${id('Food')}`,
  );
  await expect(page.getByTestId('range-chip')).toContainText('1 Jul 2017 – 31 Jul 2017 · spending');
  await expect(filterChip(page, 'Category')).toHaveText('Category: Food');
  await expect(page.getByTestId('list-summary')).toHaveText('2 transactions · Spent ₹400');
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeHidden();

  await page.getByRole('button', { name: 'Back to months' }).click();
  await expect(page.getByTestId('range-chip')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
  await expect(filterChip(page, 'Category')).toHaveText('Category: Food');
  await expect(page).not.toHaveURL(/from=|kind=/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });

  test('🧪 1: Category → Food filters the list; its ✕ clears it', async ({ page }) => {
    await page.goto('/');
    await page.goto(LIST);
    await expect(row(page, 'City Cab')).toBeVisible();
    await filterBy(page, 'Category', 'Food');
    await expect(filterChip(page, 'Category')).toHaveText('Category: Food');
    await expect(page).toHaveURL(/categoryId=/);
    await expect(row(page, 'Tasty Bowl')).toHaveCount(2);
    await expect(row(page, 'City Cab')).toHaveCount(0);
    await expect(row(page, 'Corner Shop')).toHaveCount(0);

    // A sub-category through Food's level.
    await filterBy(page, 'Category', 'Food', 'Food delivery');
    await expect(filterChip(page, 'Category')).toHaveText('Category: Food › Food delivery');
    await expect(row(page, 'Tasty Bowl')).toHaveCount(2);

    await clearFilter(page, 'Category');
    await expect(filterChip(page, 'Category')).toHaveText('Category');
    await expect(row(page, 'City Cab')).toBeVisible();

    // Filters replace the list's history entry, and their sheets leave none behind: Back leaves
    // the list.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test('🧪 2: Search shows the field; typing narrows the list', async ({ page }) => {
    await page.goto(LIST);
    const field = page.getByLabel('Search merchant or note');
    await expect(field).toBeHidden();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(field).toBeFocused();
    await field.fill('cab');
    await expect(page).toHaveURL(/q=cab/);
    await expect(row(page, 'City Cab')).toBeVisible();
    await expect(row(page, 'Tasty Bowl')).toHaveCount(0);
    await expect(page.getByTestId('list-summary')).toHaveText('1 transaction · Spent ₹320');
  });

  test('List options sorts by amount: one list, largest first, with dates', async ({ page }) => {
    await page.goto(LIST);
    await page.getByRole('button', { name: 'List options' }).click();
    await page.getByRole('menuitem', { name: 'Sort by amount' }).click();
    await expect(page).toHaveURL(/sort=amount/);
    await expect(page.getByTestId('day-header')).toHaveCount(0);
    const titles = page.getByTestId('row-title');
    await expect(titles.nth(0)).toHaveText('Acme Payroll');
    await expect(titles.nth(1)).toHaveText('Tasty Bowl');
    await expect(titles.nth(2)).toHaveText('City Cab');
    await expect(row(page, 'Acme Payroll').getByTestId('txn-date')).toHaveText(/11 Jul 2017/);

    await page.getByRole('button', { name: 'List options' }).click();
    await page.getByRole('menuitem', { name: 'Sort by date' }).click();
    await expect(page).not.toHaveURL(/sort=/);
    await expect(page.getByTestId('day-header').first()).toBeVisible();
  });

  test('day headers stick under the bar while scrolling', async ({ page }) => {
    await page.goto(LIST);
    await expect(page.getByTestId('day-header').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(500);
    // One header sits just under the 48 px bar.
    await expect
      .poll(() =>
        page.getByTestId('day-header').evaluateAll((els) =>
          els.some((e) => {
            const top = Math.round(e.getBoundingClientRect().top);
            return top >= 44 && top <= 56;
          }),
        ),
      )
      .toBe(true);
  });
});
