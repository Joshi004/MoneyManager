/**
 * The Transactions list (UX_PLAN U9, SPEC §6.2 v0.39): day groups with each day's net spending,
 * the summary of the filtered list, filter chips and their sheets, search, sort by amount, a
 * Stats drill-down's range as a chip, and on the Mac the table with the Edit form beside it
 * (`?txn=`) and its keys. Sets up its own account and a month nothing else uses
 * (July 2017) through the API, so it also runs on its own. Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import {
  clearFilter,
  expectToast,
  filterBy,
  filterChip,
  openDetails,
  statsSelection,
} from './helpers';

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

test.describe('on the Mac', () => {
  const pane = (page: Page, name: string | RegExp = /^Edit /) => page.getByRole('region', { name });
  const rows = (page: Page) => page.getByTestId('txn-row');
  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

  test('🧪 3: a row opens the form beside the table; Save updates it in place', async ({
    page,
  }) => {
    await page.goto(LIST);
    const shop = row(page, 'Corner Shop 8');
    await shop.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(0);

    // Typed in without a time: the first column shows a dash (the day header has the date).
    await expect(shop.getByTestId('txn-time')).toHaveCount(0);
    await expect(shop).toContainText('—');

    await shop.click();
    await expect(page).toHaveURL(/txn=/);
    const form = pane(page, 'Edit expense');
    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute('data-testid', 'transaction-pane');
    await expect(shop).toHaveAttribute('aria-current', 'true');
    // The table stays usable beside it (not hidden behind a modal panel).
    await expect(page.getByTestId('ledger-table')).toBeVisible();
    await row(page, 'Corner Shop 9').focus();
    await expect(row(page, 'Corner Shop 9')).toBeFocused();
    expect(await scrollY(page)).toBe(before);

    await openDetails(form);
    await form.getByLabel('Note').fill('E2E pane note');
    await form.getByRole('button', { name: 'Save changes' }).click();
    await expectToast(page, 'Saved');
    await expect(form).toBeHidden();
    await expect(page).not.toHaveURL(/txn=/);
    await expect(shop).toContainText('E2E pane note');
    await expect(shop).toBeFocused();
    expect(await scrollY(page)).toBe(before);
  });

  test('j and k move between rows; Enter opens; j switches the form; Back closes it', async ({
    page,
  }) => {
    await page.goto(LIST);
    await expect(rows(page).first()).toBeVisible();
    await page.keyboard.press('j');
    await expect(rows(page).nth(0)).toBeFocused();
    await page.keyboard.press('j');
    await expect(rows(page).nth(1)).toBeFocused();
    await page.keyboard.press('k');
    await expect(rows(page).nth(0)).toBeFocused();

    const first = await rows(page).nth(0).getAttribute('data-txn-id');
    const second = await rows(page).nth(1).getAttribute('data-txn-id');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`txn=${first}`));
    await expect(pane(page)).toBeVisible();

    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`txn=${second}`));
    await expect(rows(page).nth(1)).toBeFocused();
    await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true');

    // Switching replaced the entry: Back closes the form instead of going to the first row.
    await page.goBack();
    await expect(pane(page)).toBeHidden();
    await expect(page).not.toHaveURL(/txn=/);
    await expect(page).toHaveURL(new RegExp(`month=${MONTH}`));
  });

  test('unsaved changes ask before switching; Esc closes; / searches', async ({ page }) => {
    await page.goto(LIST);
    await rows(page).nth(0).click();
    const form = pane(page);
    await expect(form).toBeVisible();
    const first = await rows(page).nth(0).getAttribute('data-txn-id');
    const second = await rows(page).nth(1).getAttribute('data-txn-id');
    await openDetails(form);
    await form.getByLabel('Note').fill('Not saved');

    await rows(page).nth(0).focus();
    await page.keyboard.press('j');
    const discard = page.getByRole('alertdialog', { name: 'Discard changes?' });
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page).toHaveURL(new RegExp(`txn=${first}`));
    await expect(form.getByLabel('Note')).toHaveValue('Not saved');
    // Back asks too.
    await page.goBack();
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page).toHaveURL(new RegExp(`txn=${first}`));
    await expect(form.getByLabel('Note')).toHaveValue('Not saved');

    await rows(page).nth(0).focus();
    await page.keyboard.press('j');
    await discard.getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(new RegExp(`txn=${second}`));
    await expect(rows(page).nth(1)).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(pane(page)).toBeHidden();
    await expect(page).not.toHaveURL(/txn=/);

    await page.keyboard.press('/');
    await expect(page.getByLabel('Search merchant or note')).toBeFocused();

    // Elsewhere, / opens ⌘K (which searches transactions too).
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await page.keyboard.press('/');
    await expect(page.getByRole('dialog', { name: 'Go to' })).toBeVisible();
  });

  test('unsaved changes ask before the sidebar or ⌘K leaves the list', async ({ page }) => {
    await page.goto(LIST);
    await row(page, 'City Cab').click();
    const form = pane(page, 'Edit expense');
    await openDetails(form);
    await form.getByLabel('Note').fill('Not saved either');
    const discard = page.getByRole('alertdialog', { name: 'Discard changes?' });

    await page.locator('aside').getByRole('link', { name: 'Home', exact: true }).click();
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page).toHaveURL(/\/transactions\?.*txn=/);
    await expect(form.getByLabel('Note')).toHaveValue('Not saved either');

    // N opens Add over the list without asking (the pane stays underneath).
    await row(page, 'City Cab').focus();
    await page.keyboard.press('n');
    const add = page.getByRole('dialog', { name: 'Add transaction' });
    await expect(add).toBeVisible();
    await expect(discard).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(add).toBeHidden();
    await expect(form.getByLabel('Note')).toHaveValue('Not saved either');

    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Go to' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('stats');
    await page.keyboard.press('Enter');
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  });

  test('a filter changed with the form open: closing it leaves one list entry', async ({
    page,
  }) => {
    await page.goto('/');
    await page.goto(LIST);
    await row(page, 'City Cab').click();
    await expect(pane(page)).toBeVisible();
    await filterBy(page, 'Type', 'Expense');
    await expect(page).toHaveURL(/type=expense/);
    await expect(pane(page)).toBeVisible();

    await pane(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(pane(page)).toBeHidden();
    await expect(page).not.toHaveURL(/txn=/);
    await expect(page).toHaveURL(/type=expense/);
    await expect(filterChip(page, 'Type')).toHaveText('Type: Expense');
    // Back leaves the list rather than stepping through the list before the filter.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  });

  test('🧪 4: Home, Net worth, Stats and ⌘K open the list on their filters', async ({ page }) => {
    // Home: a category's sheet → See all.
    await page.goto(`/?month=${MONTH}`);
    await page
      .locator('[data-testid="budget-row"][data-category="Transport"]')
      .getByRole('button', { name: 'Open Transport' })
      .click();
    await page.getByTestId('category-sheet').getByRole('button', { name: 'See all' }).click();
    await expect(page).toHaveURL(new RegExp(`/transactions\\?month=${MONTH}&categoryId=`));
    await expect(filterChip(page, 'Category')).toHaveText('Category: Transport');
    await expect(page.getByTestId('list-summary')).toHaveText('1 transaction · Spent ₹320');
    await expect(row(page, 'City Cab')).toBeVisible();

    // Net worth: Cash → the Accounts list (U11) → an account's page (U10) → See all → its
    // transactions (its latest month).
    await page.goto('/net-worth');
    await page.getByTestId('nw-class-cash').getByRole('link').click();
    await expect(page).toHaveURL(/\/accounts\?group=bank$/);
    await page.getByRole('link', { name: /E2E List Bank/ }).click();
    await expect(page).toHaveURL(/\/accounts\/[^/?]+$/);
    await page.getByRole('link', { name: 'See all' }).click();
    await expect(page).toHaveURL(/\/transactions\?accountId=.*&month=/);
    await expect(filterChip(page, 'Account')).toHaveText('Account: E2E List Bank');
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page).toHaveURL(/accountId=.*month=|month=.*accountId=/);
    await expect(filterChip(page, 'Account')).toHaveText('Account: E2E List Bank');

    // Stats: Where it went → the category's sheet → the range chip and the Category chip.
    await page.goto(`/stats?period=custom&from=${MONTH}&to=${MONTH}`);
    await page
      .getByTestId('category-breakdown')
      .getByRole('button', { name: /Groceries/ })
      .click();
    await statsSelection(page).getByRole('link', { name: 'View transactions' }).click();
    await expect(page.getByTestId('range-chip')).toContainText(
      '1 Jul 2017 – 31 Jul 2017 · spending',
    );
    await expect(filterChip(page, 'Category')).toHaveText('Category: Groceries');
    await expect(page.getByTestId('list-summary')).toHaveText('15 transactions · Spent ₹1,500');

    // ⌘K: "Search transactions for “Tasty”".
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Go to' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('Tasty');
    await palette.getByRole('option', { name: /Search transactions for “Tasty”/ }).click();
    await expect(page).toHaveURL(/\/transactions\?q=Tasty$/);
    await expect(page.getByLabel('Search merchant or note')).toHaveValue('Tasty');
  });

  test('the Amount column sorts by amount: one list, with each row’s date', async ({ page }) => {
    await page.goto(LIST);
    const amount = page.getByRole('button', { name: 'Amount', exact: true });
    const date = page.getByRole('button', { name: 'Date', exact: true });
    await expect(date).toHaveAttribute('aria-pressed', 'true');
    await amount.click();
    await expect(page).toHaveURL(/sort=amount/);
    await expect(amount).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('day-header')).toHaveCount(0);
    const titles = page.getByTestId('row-title');
    await expect(titles.nth(0)).toHaveText('Acme Payroll');
    await expect(titles.nth(1)).toHaveText('Tasty Bowl');
    await expect(row(page, 'Acme Payroll').getByTestId('txn-date')).toHaveText(/11 Jul 2017/);

    await date.click();
    await expect(page).not.toHaveURL(/sort=/);
    await expect(page.getByTestId('day-header').first()).toBeVisible();
  });

  test('a link with ?txn= opens the form; on a phone the same link opens a sheet', async ({
    page,
  }) => {
    const res = await page.request.get(`/api/transactions?month=${MONTH}&q=City%20Cab`);
    const id = ((await res.json()) as { id: string }[])[0]!.id;
    await page.goto(`${LIST}&txn=${id}`);
    await expect(pane(page, 'Edit expense')).toBeVisible();
    await expect(row(page, 'City Cab')).toHaveAttribute('aria-current', 'true');
    // Opened directly, Close removes it from the URL and stays on the list.
    await pane(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(pane(page)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`^[^?]*/transactions\\?month=${MONTH}$`));

    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto(`${LIST}&txn=${id}`);
    const sheet = page.getByRole('dialog', { name: 'Edit expense' });
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('transaction-pane')).toHaveCount(0);
  });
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
