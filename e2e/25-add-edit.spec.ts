/**
 * UX_PLAN U7: the Add and Edit form as a side panel (desktop) or a sheet with a keypad (phone).
 * The owner's 🧪 steps 2–8. Synthetic accounts and messages only (R10). The E2E server's fixed
 * rates: 1 USD = ₹85.5 = AED 3.6725.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  accountChip,
  chooseType,
  expectToast,
  openDetails,
  pickCategory,
  selectAccount,
  setCurrency,
  setDate,
  reviewForm,
} from './helpers';

test.describe.configure({ mode: 'serial' });
// The bank prints Indian time; the form shows it in Dubai's.
test.use({ timezoneId: 'Asia/Dubai' });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const CARD = 'E2E AE Card';
const BANK = 'E2E AE Bank';
const DUBAI = 'E2E AE Dubai';

const panel = (page: Page) => page.getByRole('dialog', { name: /^(Add transaction|Edit )/ });
const amount = (page: Page) => page.getByLabel('Amount', { exact: true });
const picker = (page: Page) => page.getByRole('group', { name: 'Category', exact: true });
const row = (page: Page, text: string) => page.getByRole('link').filter({ hasText: text });

async function categoryId(page: Page, name: string): Promise<string> {
  const res = await page.request.get('/api/categories');
  const list = (await res.json()) as { id: string; name: string }[];
  return list.find((c) => c.name === name)!.id;
}

test.beforeAll(async ({ request }) => {
  for (const [name, type, currency, last4, openingBalance] of [
    [CARD, 'credit_card', 'INR', '5611', 0],
    [BANK, 'bank', 'INR', '5612', 5_00_000_00],
    [DUBAI, 'bank', 'AED', null, 10_000_00],
  ] as const) {
    const res = await request.post('/api/accounts', {
      data: {
        name,
        type,
        currency,
        institution: currency === 'AED' ? 'Mashreq' : 'HDFC Bank',
        ...(last4 ? { last4 } : {}),
        openingBalance,
        openingDate: `${YMD.slice(0, 7)}-01`,
      },
    });
    expect(res.status(), name).toBe(201);
  }
});

test('🧪 2: USD 37 through the currency chip is an estimate; Actual charge makes it actual', async ({
  page,
}) => {
  await page.goto('/add');
  await chooseType(page, 'Expense');
  await selectAccount(page, 'Account', CARD);
  await setCurrency(page, 'USD');
  await amount(page).fill('37');
  // The card stays; the line shows the card's amount, the rate and the date.
  await expect(accountChip(page, 'Account')).toContainText(CARD);
  const line = page.getByTestId('amount-mode');
  await expect(line).toContainText('Estimated ≈ ₹3,163.50');
  await expect(line).toContainText('1 USD = 85.5 INR');
  await pickCategory(page, 'Shopping');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  await expect(row(page, 'USD 37.00 · est.')).toContainText('−₹3,163.50');
  await row(page, 'USD 37.00').click();
  await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
  await page.getByTestId('amount-mode').getByRole('button', { name: 'Actual charge' }).click();
  await page.getByLabel('Actual charge').fill('3170');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, 'Saved');
  await expect(panel(page)).toBeHidden();
  await expect(row(page, 'USD 37.00')).toContainText('−₹3,170');
  await expect(row(page, 'USD 37.00')).not.toContainText('est.');
});

test('🧪 3: Food → Other saves Food, shown as "Food › Other"', async ({ page }) => {
  await page.goto('/add');
  await selectAccount(page, 'Account', CARD);
  await amount(page).fill('58');
  await pickCategory(page, 'Food');
  await picker(page).getByRole('button', { name: 'Other', exact: true }).click();
  await expect(picker(page).getByTestId('category-chosen')).toHaveText('Food › Other');
  await openDetails(page);
  await page.getByLabel('Merchant').fill('E2E OTHERFOOD');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');

  await page.goto('/transactions');
  await expect(row(page, 'E2E OTHERFOOD')).toContainText('Food');
  await row(page, 'E2E OTHERFOOD').click();
  // Edit starts collapsed with the category as the first chip; All opens its level.
  const chips = page.getByRole('group', { name: 'Suggested categories' }).getByRole('button');
  await expect(chips.first()).toHaveText('Food');
  await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
  await picker(page).getByRole('button', { name: 'All categories' }).click();
  await expect(picker(page).getByTestId('category-chosen')).toHaveText('Food › Other');
  await expect(picker(page).getByRole('button', { name: 'Other', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('🧪 6: N opens the panel over the list, which stays; amount, Tab, "gro", Enter, Enter', async ({
  page,
}) => {
  await page.goto('/transactions?type=expense');
  await expect(page.getByRole('heading', { name: 'Transactions', level: 1 })).toBeVisible();
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await expect(page).toHaveURL(/\/add$/);
  // The list is still there underneath, with its filter.
  await expect(page.locator('main h1')).toHaveText('Transactions');

  await expect(amount(page)).toBeFocused();
  await page.keyboard.type('333');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Search categories' })).toBeFocused();
  await page.keyboard.type('gro');
  await page.keyboard.press('Enter');
  await expect(picker(page).getByTestId('category-chosen')).toHaveText('Groceries');
  await page.keyboard.press('Enter');
  await expectToast(page, 'Added');
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL(/\/transactions\?type=expense$/);
  await expect(row(page, '₹333').first()).toBeVisible();
});

test('⌘Enter saves and starts the next one: same type and account, the amount cleared', async ({
  page,
}) => {
  await page.goto('/transactions');
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await selectAccount(page, 'Account', CARD);
  await amount(page).fill('41');
  await pickCategory(page, 'Groceries');
  await amount(page).press('ControlOrMeta+Enter');
  await expectToast(page, 'Added');
  await expect(panel(page)).toBeVisible();
  await expect(amount(page)).toHaveValue('');
  await expect(amount(page)).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Expense', exact: true })).toBeChecked();
  await expect(accountChip(page, 'Account')).toContainText(CARD);
});

test('Back with unsaved changes asks first; Esc closes, asking only when something was typed', async ({
  page,
}) => {
  await page.goto('/transactions');
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await amount(page).fill('12');

  // The browser's Back.
  await page.goBack();
  const ask = page.getByRole('alertdialog', { name: 'Discard changes?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(ask).toBeHidden();
  await expect(amount(page)).toHaveValue('12');
  await expect(page).toHaveURL(/\/add$/);

  // Esc.
  await amount(page).press('Escape');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL(/\/transactions$/);

  // Nothing typed: Esc closes at once.
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(ask).toBeHidden();
  await expect(page).toHaveURL(/\/transactions$/);
});

/** A date `days` from today in Dubai, `YYYY-MM-DD`. */
const shifted = (days: number) =>
  new Date(Date.parse(`${YMD}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test('U7b: Add points out a transaction that may already be recorded, and still saves', async ({
  page,
}) => {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as Array<{
    id: string;
    name: string;
  }>;
  const bankId = accounts.find((a) => a.name === BANK)!.id;
  const res = await page.request.post('/api/transactions', {
    data: {
      date: YMD,
      type: 'expense',
      accountId: bankId,
      amount: 4_321_00,
      categoryId: await categoryId(page, 'Shopping'),
      merchant: 'E2E DUPE',
    },
  });
  expect(res.status()).toBe(201);

  await page.goto('/transactions');
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await chooseType(page, 'Expense');
  await selectAccount(page, 'Account', BANK);
  const line = page.getByTestId('maybe-duplicate');
  await amount(page).fill('4321');
  // Same day, then a day apart: named with its amount and day.
  await expect(line).toHaveText('May already be recorded: E2E DUPE · ₹4,321 · Today');
  await setDate(page, shifted(-1));
  await expect(line).toContainText('E2E DUPE · ₹4,321 · Today');
  // Three days apart, another amount, another account: gone.
  await setDate(page, shifted(-3));
  await expect(line).toBeHidden();
  await setDate(page, YMD);
  await expect(line).toBeVisible();
  await amount(page).fill('4322');
  await expect(line).toBeHidden();
  await amount(page).fill('4321');
  await expect(line).toBeVisible();
  await selectAccount(page, 'Account', CARD);
  await expect(line).toBeHidden();
  await selectAccount(page, 'Account', BANK);
  await expect(line).toBeVisible();

  // Saving is never blocked.
  await pickCategory(page, 'Shopping');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expectToast(page, 'Added');
  await expect(panel(page)).toBeHidden();
  const list = (await (
    await page.request.get(`/api/transactions?accountId=${bankId}&from=${YMD}&to=${YMD}`)
  ).json()) as Array<{ amount: number }>;
  expect(list.filter((t) => t.amount === 4_321_00)).toHaveLength(2);

  // Now two: the closest named, "and 1 more"; the match opens after Discard changes?.
  await page.keyboard.press('n');
  await expect(panel(page)).toBeVisible();
  await selectAccount(page, 'Account', BANK);
  await amount(page).fill('4321');
  await expect(line).toContainText('(and 1 more)');
  await line.getByRole('link').click();
  const ask = page.getByRole('alertdialog', { name: 'Discard changes?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  await expect(amount(page)).toHaveValue(/^4,?321$/);
  await line.getByRole('link').click();
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
  await expect(page).toHaveURL(/\/transactions\/[^/?]+$/);
  // On Edit there is no line, though the other one matches it.
  await expect(amount(page)).toHaveValue(/^4,?321(\.00)?$/);
  await expect(line).toBeHidden();
});

test('🧪 7: Record refund prefills the category, account and merchant', async ({ page }) => {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as Array<{
    id: string;
    name: string;
  }>;
  const res = await page.request.post('/api/transactions', {
    data: {
      date: YMD,
      type: 'expense',
      accountId: accounts.find((a) => a.name === CARD)!.id,
      amount: 2_499_00,
      categoryId: await categoryId(page, 'Shopping'),
      merchant: 'E2E REFUNDME',
    },
  });
  expect(res.status()).toBe(201);

  await page.goto('/transactions?q=E2E%20REFUNDME');
  await row(page, 'E2E REFUNDME').click();
  await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Record refund' }).click();

  await expect(page.getByRole('heading', { name: 'Add transaction' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Refund', exact: true })).toBeChecked();
  await expect(accountChip(page, 'Account')).toContainText(CARD);
  await expect(picker(page).getByTestId('category-chosen')).toHaveText(/^Shopping\b/);
  // (On the desktop the expense's form stays in the page under Add: look in Add's panel.)
  await expect(panel(page).getByTestId('details').locator('summary')).toContainText('E2E REFUNDME');

  await panel(page).getByLabel('Amount', { exact: true }).fill('2499');
  await panel(page).getByRole('button', { name: 'Add refund' }).click();
  await expectToast(page, 'Added');
  // Back on the list it was opened from, with the expense still open beside it (U9.5).
  // (The row's link writes the query back with `+` for the space.)
  await expect(page).toHaveURL(/\/transactions\?q=E2E(%20|\+)REFUNDME&txn=[^&]+$/);
  await expect(page.getByRole('region', { name: 'Edit expense' })).toBeVisible();
  await expect(row(page, 'E2E REFUNDME').filter({ hasText: '+₹2,499' })).toBeVisible();
});

test('🧪 5: Transfer shows its presets; a transfer to the AED account asks for Received', async ({
  page,
}) => {
  await page.goto('/add');
  const presets = page.getByRole('group', { name: 'Transfer presets' });
  await expect(presets).toBeHidden();
  await chooseType(page, 'Transfer');
  for (const name of ['Pay card bill', 'Lend', 'Get repaid']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await selectAccount(page, 'From', BANK);
  await selectAccount(page, 'To', DUBAI);
  // A transfer's currency is its From account's: no currency chip.
  await expect(page.getByRole('button', { name: /^Currency: / })).toHaveCount(0);
  await amount(page).fill('23000');
  await page.getByLabel('Received').fill('1000');
  await expect(page.getByTestId('implied-rate')).toContainText('Rate obtained: 1 INR = 0.0435 AED');
  await page.getByRole('button', { name: 'Add transfer' }).click();
  await expectToast(page, 'Added');
});

test('from the Inbox: Details is closed and names the merchant; the date chip has the time', async ({
  page,
}) => {
  await page.goto('/inbox/paste');
  await page
    .getByLabel('Bank messages')
    .fill(`Spent Rs.275 On HDFC Bank Card 5611 At E2E ADDEDIT On ${YMD}:13:05:00`);
  await page.getByRole('button', { name: 'Add 1 message' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await page
    .getByTestId('inbox-item')
    .filter({ hasText: 'E2E ADDEDIT' })
    .getByTestId('inbox-row')
    .click();

  const form = reviewForm(page);
  await expect(form.getByRole('heading', { name: 'Review message' })).toBeVisible();
  await expect(amount(page)).toHaveValue('275.00');
  await expect(accountChip(page, 'Account')).toContainText(CARD);
  const details = form.getByTestId('details');
  await expect(details).not.toHaveAttribute('open');
  await expect(details.locator('summary')).toContainText('E2E ADDEDIT');
  await expect(form.getByRole('button', { name: /^Date ?:/ })).toContainText('11:35');
  await pickCategory(form, 'Groceries');
  await form.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');
  await expect(page).toHaveURL(/\/inbox(\?|$)/);
});

test('🧪 8: Invest from an instrument’s page records the shares and charges, then returns', async ({
  page,
}) => {
  await page.goto('/investments');
  // The empty list offers a second one once it has loaded; the page's own comes first.
  await page.getByRole('button', { name: 'Add instrument' }).first().click();
  const instrumentDialog = page.getByRole('dialog', { name: 'Add instrument' });
  await page.getByLabel('Name').fill('Echo Grid');
  await page.getByLabel('NSE symbol').fill('echogrid');
  await page.getByLabel('Sector', { exact: true }).selectOption('Power');
  await page.getByLabel('Held on (platform)').fill('Broker');
  await instrumentDialog.getByRole('button', { name: 'Add instrument' }).click();
  await expectToast(page, 'Echo Grid added');
  const title = page.getByRole('heading', { level: 1, name: 'Echo Grid' });
  await expect(title).toBeVisible();

  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await expect(panel(page)).toBeVisible();
  // The instrument's page stays underneath.
  await expect(page.locator('main h1')).toHaveText('Echo Grid');
  // The sidebar marks the page underneath, not the form's URL (the modal panel hides it from
  // role queries, so by CSS).
  await expect(page.locator('aside a[aria-current="page"]')).toHaveText('Investments');
  await expect(page.getByRole('radio', { name: 'Invest', exact: true })).toBeChecked();
  await expect(page.getByLabel('Holding').locator('option:checked')).toHaveText(
    'Echo Grid · Broker',
  );
  await amount(page).fill('1500');
  await page.getByLabel('Shares').fill('15');
  await page.getByLabel('Charges').fill('20');
  await selectAccount(page, 'Paid from', BANK);
  await page.getByRole('button', { name: 'Add investment' }).click();
  await expectToast(page, 'Added');
  await expect(panel(page)).toBeHidden();
  await expect(title).toBeVisible();
  await expect(page.getByTestId('instrument-quantity')).toHaveText('15');
  // The amount paid includes the charges: ₹1,480 for the shares + ₹20.
  await expect(page.getByTestId('trade-row').first()).toContainText('₹1,480 @ ₹98.6667 + ₹20');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('🧪 4: the keypad adds up 120 + 45 = 165', async ({ page }) => {
    await page.goto('/add');
    const keypad = page.getByRole('group', { name: 'Keypad' });
    await expect(keypad).toBeVisible();
    for (const key of ['1', '2', '0', 'Plus', '4', '5']) {
      await keypad.getByRole('button', { name: key, exact: true }).click();
    }
    await expect(amount(page)).toHaveValue('120+45');
    await expect(page.getByTestId('sum-result')).toContainText('165');
    await selectAccount(page, 'Account', CARD);
    await pickCategory(page, 'Groceries');
    await openDetails(page);
    await page.getByLabel('Merchant').fill('E2E KEYPAD');
    await page.getByRole('button', { name: 'Add expense' }).click();
    await expectToast(page, 'Added');

    await page.goto('/transactions?q=E2E%20KEYPAD');
    await expect(row(page, 'E2E KEYPAD')).toContainText('₹165');
  });

  test('U7b: the "May already be recorded" line fits the footer at 375 px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/add');
    const keypad = page.getByRole('group', { name: 'Keypad' });
    for (const key of ['4', '3', '2', '1']) {
      await keypad.getByRole('button', { name: key, exact: true }).click();
    }
    await selectAccount(page, 'Account', BANK);
    const line = page.getByTestId('maybe-duplicate');
    // Both are today: the newest (the one saved from the form, without a merchant) first.
    await expect(line).toContainText('Shopping · ₹4,321 · Today (and 1 more)');
    const box = (await line.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    // It sits right above the save button.
    const save = (await page.getByRole('button', { name: 'Add expense' }).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(save.y);
  });

  test('From message opens in the sheet (a press on it is not a swipe)', async ({ page }) => {
    await page.goto('/transactions?q=E2E%20ADDEDIT');
    await row(page, 'E2E ADDEDIT').click();
    await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
    const from = page.getByTestId('from-message');
    await from.locator('summary').click();
    await expect(from).toHaveAttribute('open', '');
    await expect(from).toContainText('Spent Rs.275 On HDFC Bank Card 5611');
    await page.getByTestId('details').locator('summary').click();
    await expect(page.getByTestId('details')).toHaveAttribute('open', '');
  });
});
