/**
 * Owed in the Add and Edit form (Phase 15a–15b, SPEC §6.2 *Owed*, v0.63–0.64): somebody else's part
 * of an expense, the part of an income that pays back what is owed, what a repayment brings beyond
 * it, Lend and Get repaid with a person, and the same form for an Inbox item, on the Mac and a phone.
 * Accounts are made through the API and every test has people of its own, so it also runs by
 * itself. Synthetic data only (R10).
 *
 * The E2E server's rates are fixed: 1 AED = ₹85.5 ÷ 3.6725 = ₹23.2811.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountChip,
  chooseType,
  expectToast,
  inboxItem,
  openDetails,
  pickCategory,
  reviewForm,
  selectAccount,
  setCurrency,
} from './helpers';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({ timezoneId: 'Asia/Kolkata' });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const MAC = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true };

const DIRHAM = 'E2E Form Dirham';
const CARD = 'E2E Form Card';
const BANK = 'E2E Form Bank';
const ids: Record<string, string> = {};

interface Balance {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: number;
}
interface Txn {
  id: string;
  type: string;
  accountId: string;
  counterAccountId: string | null;
  amount: number;
  counterAmount: number | null;
  originalAmount: number | null;
  originalCurrency: string | null;
  categoryId: string | null;
  part: { accountId: string; amount: number; note: string | null } | null;
}

async function post(page: Page, path: string, data: unknown): Promise<string> {
  const res = await page.request.post(path, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}
const account = (page: Page, name: string, type: string, currency: string, openingBalance = 0) =>
  post(page, '/api/accounts', {
    name,
    type,
    currency,
    openingBalance,
    openingDate: `${YMD.slice(0, 7)}-01`,
    ...(type === 'credit_card' ? { institution: 'HDFC Bank', last4: '7742' } : {}),
  });
/** Somebody who owes this much (less than 0: who is owed). */
const owes = (page: Page, name: string, amount: number, currency = 'AED') =>
  account(page, name, 'lent', currency, amount);

/** What the server has: this person's balances ("AED 200"), and an account's payments. */
async function balances(page: Page, name: string): Promise<string[]> {
  const all = (await (await page.request.get('/api/accounts')).json()) as Balance[];
  return all
    .filter((a) => a.name === name && a.type === 'lent')
    .map((a) => `${a.currency} ${a.balance / 100}`)
    .sort();
}
async function payments(page: Page, accountId: string): Promise<Txn[]> {
  const res = await page.request.get(`/api/transactions?accountId=${accountId}`);
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as Txn[];
}
/** The one payment of this amount on an account. */
async function payment(page: Page, accountId: string, amount: number): Promise<Txn> {
  const found = (await payments(page, accountId)).filter((t) => t.amount === amount);
  expect(found).toHaveLength(1);
  return found[0]!;
}

const amount = (page: Page) => page.getByLabel('Amount', { exact: true });
const part = (page: Page) => page.getByTestId('owed-part');
const partAmount = (page: Page) => part(page).getByLabel(/^How much is/);
const own = (page: Page) => page.getByTestId('own-amount');
const owedRow = (page: Page) => page.getByRole('button', { name: 'Someone owes me part of this' });
const paidBackRow = (page: Page) =>
  page.getByRole('button', { name: 'Part of this pays back what I’m owed' });
const sheet = (page: Page, title: string) => page.getByRole('dialog', { name: title, exact: true });
const surplus = (page: Page) => page.getByTestId('owed-surplus');

/** Pick somebody in the sheet by typing the name: from the list, or as a new one. */
async function pick(page: Page, title: string, name: string, isNew = false) {
  const who = sheet(page, title);
  await expect(who).toBeVisible();
  await who.getByLabel('Name').fill(name);
  await who.getByRole('option', { name: isNew ? `New: ${name}` : name }).click();
  await expect(who).toBeHidden();
}
async function save(page: Page, button: string, toast = 'Added') {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expectToast(page, toast);
}
/** The form's own keypad (touch screens). */
async function press(page: Page, keys: string) {
  for (const key of keys) {
    await page
      .getByRole('group', { name: 'Keypad' })
      .getByRole('button', { name: key, exact: true })
      .tap();
  }
}
/** Big enough for a thumb (R21). */
async function expectTappable(...targets: Locator[]) {
  for (const target of targets) {
    const box = (await target.boundingBox())!;
    expect(Math.round(box.height), await target.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test('setup: a dirham bank, a rupee card and bank', async ({ page }) => {
  ids.dirham = await account(page, DIRHAM, 'bank', 'AED', 50_000_00);
  ids.card = await account(page, CARD, 'credit_card', 'INR');
  ids.bank = await account(page, BANK, 'bank', 'INR', 1_00_000_00);
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  for (const name of ['Food', 'Salary', 'Interest', 'Other income']) {
    ids[name] = categories.find((c) => c.name === name)!.id;
  }
});

test.describe('on the Mac', () => {
  test.use(MAC);

  test('an expense with a part owed by somebody new, by keyboard; then all of it; then none', async ({
    page,
  }) => {
    const meera = 'E2E Form Meera';
    await page.goto(`/add?accountId=${ids.dirham}`);
    await amount(page).fill('301');
    await pickCategory(page, 'Food');
    // One quiet row until it's used.
    await expect(part(page)).toHaveCount(0);
    await owedRow(page).focus();
    await page.keyboard.press('Enter');
    const who = sheet(page, 'Who owes you?');
    await expect(who.getByRole('combobox', { name: 'Name' })).toBeFocused();
    await page.keyboard.type(meera);
    await expect(who.getByRole('option')).toHaveText([`New: ${meera}`]);
    await page.keyboard.press('Enter');
    await expect(who).toBeHidden();
    // On to how much: all of it until something else is typed.
    await expect(partAmount(page)).toBeFocused();
    await expect(partAmount(page)).toHaveAttribute('placeholder', '301');
    await expect(own(page)).toHaveText(/^Your expense: AED\s0$/);
    await expect(part(page)).toContainText(`Starts a balance in AED for ${meera}.`);
    await page.keyboard.type('200');
    await expect(own(page)).toHaveText(/^Your expense: AED\s101$/);
    await part(page).getByLabel('What it’s for (optional)').fill('Dinner');
    await save(page, 'Add expense');

    let saved = await payment(page, ids.dirham!, 301_00);
    expect(saved).toMatchObject({
      type: 'expense',
      categoryId: ids.Food,
      part: { amount: 200_00, note: 'Dinner' },
    });
    expect(await balances(page, meera)).toEqual(['AED 200']);

    // Edited to all of it.
    await page.goto(`/transactions/${saved.id}`);
    await expect(part(page).getByRole('button', { name: /^Owed by/ })).toContainText(meera);
    await expect(partAmount(page)).toHaveValue(/^200(\.00)?$/);
    await expect(part(page).getByLabel('What it’s for (optional)')).toHaveValue('Dinner');
    await partAmount(page).fill('301');
    await expect(own(page)).toHaveText(/AED\s0$/);
    await save(page, 'Save changes', 'Saved');
    expect(await balances(page, meera)).toEqual(['AED 301']);

    // And taken off again: the expense is the owner's.
    await page.goto(`/transactions/${saved.id}`);
    await part(page).getByRole('button', { name: 'Remove the owed part' }).click();
    await expect(part(page)).toHaveCount(0);
    await expect(owedRow(page)).toBeFocused();
    await save(page, 'Save changes', 'Saved');
    saved = await payment(page, ids.dirham!, 301_00);
    expect(saved.part).toBeNull();
    expect(await balances(page, meera)).toEqual(['AED 0']);
  });

  test('picking nobody leaves no part; the list has who owes, the most first', async ({ page }) => {
    await owes(page, 'E2E Form Small', 5_00);
    await owes(page, 'E2E Form Large', 9_00_000_00);
    await page.goto(`/add?accountId=${ids.dirham}`);
    await owedRow(page).click();
    const who = sheet(page, 'Who owes you?');
    await expect(who.getByRole('option').first()).toHaveText(
      /^E2E Form Large\s*Owes you AED\s9,00,000$/,
    );
    // Upper or lower case, any part of the name; an exact name is not offered as a new one.
    await who.getByLabel('Name').fill('form small');
    await expect(who.getByRole('option')).toHaveText([/^E2E Form Small/, 'New: form small']);
    await who.getByLabel('Name').fill('e2e form small');
    await expect(who.getByRole('option')).toHaveText([/^E2E Form Small/]);
    // Esc clears the name, then closes the sheet: nobody was picked, so there is no part.
    await page.keyboard.press('Escape');
    await expect(who.getByLabel('Name')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(who).toBeHidden();
    await expect(part(page)).toHaveCount(0);
    await expect(sheet(page, 'Add transaction')).toBeVisible();
    await expect(owedRow(page)).toBeFocused();
  });

  test('a new note on a saved estimate moves no figure; a new amount is estimated again', async ({
    page,
  }) => {
    // Saved when a dirham was ₹23; today's rate is ₹23.2811.
    const id = await post(page, '/api/transactions', {
      date: YMD,
      type: 'expense',
      accountId: ids.card,
      categoryId: ids.Food,
      originalAmount: 100_00,
      originalCurrency: 'AED',
      amount: 2_300_00,
      amountIsEstimate: true,
      part: { accountId: await owes(page, 'E2E Form Idris', 0), amount: 40_00 },
    });
    const stored = async () => {
      const t = (await (await page.request.get(`/api/transactions/${id}`)).json()) as Txn & {
        note: string | null;
        part: { baseAmount: number };
      };
      return { note: t.note, amount: t.amount, theirs: t.part.baseAmount };
    };
    const line = page.getByTestId('amount-mode');
    await page.goto(`/transactions/${id}`);
    await expect(line).toContainText(/Estimated ≈ ₹2,300\D.*when it was added/);
    await openDetails(page);
    await page.getByLabel('Note').fill('Taxi');
    await save(page, 'Save changes', 'Saved');
    expect(await stored()).toEqual({ note: 'Taxi', amount: 2_300_00, theirs: 920_00 });

    await page.goto(`/transactions/${id}`);
    await amount(page).fill('200');
    await expect(line).toContainText(/Estimated ≈ ₹4,656\.23\D.*1 AED = 23\.2811 INR/);
    await save(page, 'Save changes', 'Saved');
    expect(await stored()).toMatchObject({ amount: 4_656_23, theirs: 931_25 });
  });

  test('a dirham spend on the rupee card: the part is in dirhams, and never more than the amount', async ({
    page,
  }) => {
    const noor = 'E2E Form Noor';
    await owes(page, noor, 1_000_00, 'INR');
    await page.goto(`/add?accountId=${ids.card}`);
    await amount(page).fill('302');
    await pickCategory(page, 'Food');
    await owedRow(page).click();
    await pick(page, 'Who owes you?', noor);
    await expect(part(page)).not.toContainText('Starts a balance');
    // The part is in the currency paid: this person's balance in that one.
    await setCurrency(page, 'AED');
    await expect(part(page)).toContainText(`Starts a balance in AED for ${noor}.`);
    await partAmount(page).fill('200');
    await expect(own(page)).toHaveText(/^Your expense: AED\s102$/);

    // A smaller amount than the part: said at the part, and not saved.
    await amount(page).click();
    await amount(page).fill('150');
    await expect(part(page)).toContainText(/More than the payment \(AED\s150\)/);
    await expect(partAmount(page)).toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Add expense', exact: true }).click();
    await expect(part(page)).toContainText("The part can't be more than the payment");
    await amount(page).click();
    await amount(page).fill('302');
    await expect(partAmount(page)).toHaveAttribute('aria-invalid', 'false');
    await save(page, 'Add expense');

    const [saved] = (await payments(page, ids.card!)).filter((t) => t.originalAmount === 302_00);
    expect(saved).toMatchObject({
      type: 'expense',
      originalCurrency: 'AED',
      // 302 × 85.5 ÷ 3.6725.
      amount: 7_030_91,
      part: { amount: 200_00 },
    });
    expect(await balances(page, noor)).toEqual(['AED 200', 'INR 1000']);
  });

  test('a salary that pays back a part, and opens again as that income', async ({ page }) => {
    const co = 'E2E Form Employer';
    await owes(page, co, 420_00);
    await page.goto(`/add?type=income&accountId=${ids.dirham}`);
    await amount(page).fill('10001');
    await pickCategory(page, 'Salary');
    await paidBackRow(page).click();
    await pick(page, 'Who paid you back?', co);
    // Starts at what they owe.
    await expect(part(page)).toContainText(/E2E Form Employer owes you AED\s420\./);
    await expect(partAmount(page)).toHaveAttribute('placeholder', '420');
    await expect(own(page)).toHaveText(/^Your income: AED\s9,581$/);
    await save(page, 'Add income');
    const saved = await payment(page, ids.dirham!, 10_001_00);
    expect(saved).toMatchObject({ type: 'income', part: { amount: 420_00 } });
    expect(await balances(page, co)).toEqual(['AED 0']);

    await page.goto(`/transactions/${saved.id}`);
    await expect(page.getByRole('radio', { name: 'Income', exact: true })).toBeChecked();
    await expect(amount(page)).toHaveValue(/^10,?001(\.00)?$/);
    await expect(part(page).getByRole('button', { name: /^Paid back by/ })).toContainText(co);
    await expect(partAmount(page)).toHaveValue(/^420(\.00)?$/);
    // More than they owed: allowed, and said.
    await partAmount(page).fill('500');
    await expect(part(page).getByTestId('owed-below')).toHaveText(
      /^E2E Form Employer will be at [-−]AED\s80: you owe them\.$/,
    );
    await save(page, 'Save changes', 'Saved');
    expect(await balances(page, co)).toEqual(['AED -80']);

    // All of it, on the saved income: it becomes the transfer it is, in place.
    await page.goto(`/transactions/${saved.id}`);
    await partAmount(page).fill('10001');
    await expect(page.getByTestId('saved-as-transfer')).toBeVisible();
    await save(page, 'Save changes', 'Saved');
    expect(await payment(page, ids.dirham!, 10_001_00)).toMatchObject({
      id: saved.id,
      type: 'transfer',
      counterAccountId: ids.dirham,
      categoryId: null,
      part: null,
    });
    expect(await balances(page, co)).toEqual(['AED -9581']);
  });

  test('an income that is all paid back is saved as a transfer, said before', async ({ page }) => {
    const co = 'E2E Form Payer';
    const id = await owes(page, co, 430_00);
    await page.goto(`/add?type=income&accountId=${ids.dirham}`);
    await amount(page).fill('403');
    await paidBackRow(page).click();
    await pick(page, 'Who paid you back?', co);
    await expect(page.getByTestId('saved-as-transfer')).toHaveText(
      `All of it pays you back: this is saved as a transfer from ${co}, not as income.`,
    );
    await expect(own(page)).toHaveText(/AED\s0$/);
    // No category is asked for: there is no income.
    await save(page, 'Add transfer');
    expect(await payment(page, id, 403_00)).toMatchObject({
      type: 'transfer',
      accountId: id,
      counterAccountId: ids.dirham,
      categoryId: null,
      part: null,
    });
    expect(await balances(page, co)).toEqual(['AED 27']);
  });

  test('repaid with more than they owe: the rest is asked for, as income or kept as theirs', async ({
    page,
  }) => {
    const [first, second] = ['E2E Form Tenant', 'E2E Form Lodger'];
    const tenant = await owes(page, first!, 420_00);
    const lodger = await owes(page, second!, 420_00);
    await page.goto(
      `/add?type=transfer&accountId=${tenant}&toAccountId=${ids.dirham}&amount=50100`,
    );
    await expect(surplus(page)).toContainText(
      /^E2E Form Tenant owes you AED\s420\. What is the other AED\s81\?/,
    );
    await page.getByRole('button', { name: 'Add transfer', exact: true }).click();
    await expect(surplus(page)).toContainText('Choose what the rest is');
    // The amount changes what the rest is, or that there is one.
    await amount(page).click();
    await amount(page).fill('420');
    await expect(surplus(page)).toHaveCount(0);
    await amount(page).fill('501');
    await surplus(page).getByRole('radio', { name: 'Income' }).click();
    await expect(own(page)).toHaveText(/^Your income: AED\s81$/);
    await page.getByRole('button', { name: 'Add income', exact: true }).click();
    await expect(page.getByText('Choose a category')).toBeVisible();
    await pickCategory(page, 'Interest');
    await save(page, 'Add income');
    expect(await payment(page, ids.dirham!, 501_00)).toMatchObject({
      type: 'income',
      categoryId: ids.Interest,
      part: { accountId: tenant, amount: 420_00 },
    });
    expect(await balances(page, first!)).toEqual(['AED 0']);

    await page.goto(
      `/add?type=transfer&accountId=${lodger}&toAccountId=${ids.dirham}&amount=50200`,
    );
    await surplus(page).getByRole('radio', { name: 'Keep it as theirs' }).click();
    await expect(surplus(page).getByTestId('owed-below')).toHaveText(
      /^E2E Form Lodger will be at [-−]AED\s82: you owe them\.$/,
    );
    await expect(page.getByRole('group', { name: 'Category', exact: true })).toHaveCount(0);
    await save(page, 'Add transfer');
    const kept = await payment(page, lodger, 502_00);
    expect(kept).toMatchObject({ type: 'transfer', part: null });
    expect(await balances(page, second!)).toEqual(['AED -82']);
    // Answered already: another edit doesn't have to answer it again.
    await page.goto(`/transactions/${kept.id}`);
    await expect(surplus(page).getByRole('radio', { name: 'Keep it as theirs' })).toBeChecked();
    // It was income after all.
    await surplus(page).getByRole('radio', { name: 'Income' }).click();
    await pickCategory(page, 'Interest');
    await save(page, 'Save changes', 'Saved');
    expect(await payment(page, ids.dirham!, 502_00)).toMatchObject({
      id: kept.id,
      type: 'income',
      part: { accountId: lodger, amount: 420_00 },
    });
    expect(await balances(page, second!)).toEqual(['AED 0']);
  });

  test('repaid in rupees with more than they owe in dirhams', async ({ page }) => {
    const guest = 'E2E Form Guest';
    const id = await owes(page, guest, 100_00);
    await page.goto(`/add?type=transfer&accountId=${id}&toAccountId=${ids.bank}&amount=15000`);
    await page.getByLabel('Received').fill('3510');
    await surplus(page).getByRole('radio', { name: 'Income' }).click();
    await expect(own(page)).toHaveText(/^Your income: AED\s50$/);
    await pickCategory(page, 'Other income');
    await save(page, 'Add income');
    // The payment as it arrived, with the part in what they owed.
    expect(await payment(page, ids.bank!, 3_510_00)).toMatchObject({
      type: 'income',
      originalAmount: 150_00,
      originalCurrency: 'AED',
      part: { accountId: id, amount: 100_00 },
    });
    expect(await balances(page, guest)).toEqual(['AED 0']);
  });

  test('spending what somebody owes: more than it holds is allowed, and said', async ({ page }) => {
    const homes = 'E2E Form Homes';
    const id = await owes(page, homes, 1_950_00);
    await page.goto(`/add?accountId=${id}`);
    await amount(page).fill('2000');
    await expect(page.getByTestId('owed-below')).toHaveText(
      /^E2E Form Homes will be at [-−]AED\s50: you owe them\.$/,
    );
    await amount(page).click();
    await amount(page).fill('1950');
    await expect(page.getByTestId('owed-below')).toHaveCount(0);
  });

  test('⌘Enter adds it and starts the next one without a part', async ({ page }) => {
    await page.goto(`/add?accountId=${ids.dirham}`);
    await amount(page).fill('309');
    await pickCategory(page, 'Food');
    await owedRow(page).click();
    await pick(page, 'Who owes you?', 'E2E Form Next', true);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expectToast(page, 'Added');
    await expect(amount(page)).toHaveValue('');
    await expect(amount(page)).toBeFocused();
    await expect(part(page)).toHaveCount(0);
    expect(await payment(page, ids.dirham!, 309_00)).toMatchObject({ part: { amount: 309_00 } });
    // The next one finds the balance just made.
    await page.keyboard.type('91');
    await pickCategory(page, 'Food');
    await owedRow(page).click();
    await pick(page, 'Who owes you?', 'E2E Form Next');
    await expect(part(page)).not.toContainText('Starts a balance');
    // The first one's "Added" may still show: the form closes once this one is saved.
    await page.getByRole('button', { name: 'Add expense', exact: true }).click();
    await expect(amount(page)).toBeHidden();
    expect(await balances(page, 'E2E Form Next')).toEqual(['AED 400']);
  });

  test('a type that can’t have a part leaves it out, and says so', async ({ page }) => {
    await page.goto(`/add?accountId=${ids.dirham}`);
    await amount(page).fill('304');
    await owedRow(page).click();
    await pick(page, 'Who owes you?', 'E2E Form Gone', true);
    await chooseType(page, 'Transfer');
    await expect(part(page)).toHaveCount(0);
    await expect(page.getByTestId('part-left-out')).toHaveText(
      'E2E Form Gone’s part is left out: only an expense or income can have one.',
    );
    await expect(owedRow(page)).toHaveCount(0);
    await selectAccount(page, 'To', BANK);
    await page.getByLabel('Received').fill('7000');
    await save(page, 'Add transfer');
    expect(await payment(page, ids.dirham!, 304_00)).toMatchObject({
      type: 'transfer',
      part: null,
    });
    expect(await balances(page, 'E2E Form Gone')).toEqual([]);
  });

  test('a refusal lands at its field in the part', async ({ page }) => {
    await page.goto(`/add?accountId=${ids.dirham}`);
    await amount(page).fill('305');
    await pickCategory(page, 'Food');
    await owedRow(page).click();
    await pick(page, 'Who owes you?', 'E2E Form Refused', true);
    let field = 'part.amount';
    await page.route('**/api/transactions', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 400,
            json: { error: { code: 'invalid', message: `Refused at ${field}`, field } },
          })
        : route.fallback(),
    );
    for (field of ['part.amount', 'part.accountId', 'part', 'newOwed']) {
      await page.getByRole('button', { name: 'Add expense', exact: true }).click();
      await expect(part(page)).toContainText(`Refused at ${field}`);
    }
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  });

  test('when its part of the app can’t load, the form stays, with what was typed', async ({
    page,
  }) => {
    const nils = 'E2E Form Nils';
    const id = await post(page, '/api/transactions', {
      type: 'expense',
      accountId: ids.dirham,
      amount: 311_00,
      categoryId: ids.Food,
      date: YMD,
      part: { accountId: await owes(page, nils, 0), amount: 11_00, note: 'Taxi' },
    });
    // As offline before the app has all its files, or after a new version replaced them.
    await page.route(/transaction-form\/(owed|duplicates)\.tsx/, (route) => route.abort());
    await page.goto(`/add?accountId=${ids.dirham}`);
    await amount(page).fill('311');
    await pickCategory(page, 'Food');
    await owedRow(page).click();
    await expectToast(page, 'This part of the form couldn’t load. Try again when you’re online.');
    await expect(amount(page)).toHaveValue('311');
    // The same amount on the same day is looked up; its line is only a hint.
    await save(page, 'Add expense');

    // A saved part is kept when the payment is edited without seeing it.
    await page.goto(`/transactions/${id}`);
    await expect(page.getByText('This part of the form couldn’t load.')).toBeVisible();
    await amount(page).click();
    await amount(page).fill('312');
    await save(page, 'Save changes', 'Saved');
    expect(await payment(page, ids.dirham!, 312_00)).toMatchObject({
      part: { amount: 11_00, note: 'Taxi' },
    });
    expect(await balances(page, nils)).toEqual(['AED 11']);
  });

  test('Lend asks who: somebody new, who owes it in another currency', async ({ page }) => {
    const zara = 'E2E Form Zara';
    await page.addInitScript(
      (v) => localStorage.setItem('mm.lastAccountId.transfer', v),
      ids.bank!,
    );
    await page.goto('/add?type=transfer');
    await page.getByRole('button', { name: 'Lend', exact: true }).click();
    await expect(sheet(page, 'Lend to').getByLabel('Name')).toBeFocused();
    await page.keyboard.type(zara);
    await page.keyboard.press('Enter');
    await expect(accountChip(page, 'From')).toContainText(BANK);
    await expect(accountChip(page, 'To')).toContainText(zara);
    await expect(amount(page)).toBeFocused();
    await page.keyboard.type('5000');
    await expect(page.getByLabel('Received')).toHaveCount(0);

    await page.getByRole('button', { name: `${zara} owes it in another currency` }).click();
    const currency = sheet(page, 'Currency');
    await currency
      .getByRole('button', { name: /^AED\b/ })
      .first()
      .click();
    await expect(currency).toBeHidden();
    // At the latest rate, until something is typed.
    await expect(page.getByLabel('Received')).toHaveAttribute('placeholder', '214.77');
    await expect(page.getByTestId('implied-rate')).toHaveText(
      'At the latest rate: 1 INR = 0.042953 AED',
    );
    await save(page, 'Add transfer');
    expect(await payment(page, ids.bank!, 5_000_00)).toMatchObject({
      type: 'transfer',
      counterAmount: 214_77,
    });
    // Only the balance that was used was made.
    expect(await balances(page, zara)).toEqual(['AED 214.77']);

    // The same person again: the balance they have, by name.
    await page.goto('/add?type=transfer');
    await page.getByRole('button', { name: 'Lend', exact: true }).click();
    await pick(page, 'Lend to', zara);
    await amount(page).fill('1001');
    await save(page, 'Add transfer');
    expect(await balances(page, zara)).toEqual(['AED 214.77', 'INR 1001']);
  });

  test('Get repaid: who paid back, and all they owe to start with', async ({ page }) => {
    const omar = 'E2E Form Omar';
    const id = await owes(page, omar, 777_00);
    await owes(page, 'E2E Form Even', 0);
    await page.addInitScript(
      (v) => localStorage.setItem('mm.lastAccountId.transfer', v),
      ids.dirham!,
    );
    await page.goto('/add?type=transfer');
    await page.getByRole('button', { name: 'Get repaid', exact: true }).click();
    const who = sheet(page, 'Who paid you back?');
    await expect(who.getByRole('option', { name: omar })).toContainText(/Owes you AED\s777/);
    // Only who owes something, and no new names.
    await who.getByLabel('Name').fill('E2E Form Even');
    await expect(who.getByRole('option')).toHaveCount(0);
    await expect(who).toContainText('Nobody by that name.');
    await who.getByLabel('Name').fill('omar');
    await page.keyboard.press('Enter');
    await expect(who).toBeHidden();
    await expect(accountChip(page, 'From')).toContainText(omar);
    await expect(accountChip(page, 'To')).toContainText(DIRHAM);
    await expect(amount(page)).toHaveValue(/^777(\.00)?$/);
    await expect(surplus(page)).toHaveCount(0);
    await save(page, 'Add transfer');
    expect(await payment(page, id, 777_00)).toMatchObject({
      type: 'transfer',
      accountId: id,
      counterAccountId: ids.dirham,
    });
    expect(await balances(page, omar)).toEqual(['AED 0']);
  });

  test('from the Transactions list: added to and taken from in the pane', async ({ page }) => {
    const pane = 'E2E Form Pane';
    const id = await post(page, '/api/transactions', {
      type: 'expense',
      accountId: ids.dirham,
      amount: 306_00,
      categoryId: ids.Food,
      date: YMD,
      merchant: 'E2E Form Cafe',
    });
    await page.goto(`/transactions?q=E2E+Form+Cafe&txn=${id}`);
    const form = page.getByRole('region', { name: 'Edit expense' });
    await form.getByRole('button', { name: 'Someone owes me part of this' }).click();
    await pick(page, 'Who owes you?', pane, true);
    await expect(partAmount(page)).toBeFocused();
    await page.keyboard.type('/2');
    await expect(own(page)).toHaveText(/^Your expense: AED\s153$/);
    await page.keyboard.press('Enter');
    await expectToast(page, 'Saved');
    await expect(page.getByTestId('row-owed')).toContainText(/AED\s153/);
    expect(await balances(page, pane)).toEqual(['AED 153']);
  });
});

// --- The Inbox

const spend = (rupees: number, merchant: string, time: string) =>
  `Spent Rs.${rupees} On HDFC Bank Card 7742 At ${merchant} On ${YMD}:${time}`;
/** Empty the Inbox, then put these messages in it. */
async function inboxOf(page: Page, bodies: string[]) {
  const { messages } = (await (await page.request.get('/api/inbox')).json()) as {
    messages: { id: string; status: string }[];
  };
  const messageIds = messages.filter((m) => m.status === 'pending').map((m) => m.id);
  if (messageIds.length > 0) await post(page, '/api/inbox/ignore', { messageIds });
  await post(page, '/api/inbox', {
    messages: bodies.map((body) => ({ channel: 'paste', sender: 'HDFCBK', body })),
  });
}
const confirm = (where: Locator) => where.getByRole('button', { name: 'Confirm', exact: true });

test.describe('an Inbox item on the Mac', () => {
  test.use(MAC);

  test('Confirm on its card saves the part entered in the form', async ({ page }) => {
    const ravi = 'E2E Form Ravi';
    // A payee the app remembers, so the item is ready.
    await post(page, '/api/transactions', {
      type: 'expense',
      accountId: ids.card,
      amount: 1_00,
      categoryId: ids.Food,
      date: YMD,
      merchant: 'E2E FORMKNOWN',
    });
    await inboxOf(page, [
      spend(4201, 'E2E FORMKNOWN', '08:00:00'),
      spend(4202, 'E2E FORMKNOWN', '07:00:00'),
    ]);
    await page.goto('/inbox');
    const item = inboxItem(page, '₹4,201');
    await expect(item).toHaveAttribute('data-selected', 'true');
    await expect(item.getByTestId('inbox-ready')).toBeVisible();
    await owedRow(page).click();
    // Nothing is entered until somebody is picked.
    await pick(page, 'Who owes you?', ravi, true);
    await expect(item.getByTestId('inbox-edited')).toHaveText('Edited in the form');
    // An edited item is not part of Confirm all ready.
    await expect(page.getByTestId('inbox-counts')).toHaveText('2 to review · 1 ready');
    await page.keyboard.type('4000');
    await expect(own(page)).toHaveText(/^Your expense: ₹201$/);
    await confirm(item).click();
    await expectToast(page, 'Confirmed');
    await expect(item).toHaveCount(0);
    expect(await payment(page, ids.card!, 4_201_00)).toMatchObject({
      categoryId: ids.Food,
      part: { amount: 4_000_00 },
    });
    expect(await balances(page, ravi)).toEqual(['INR 4000']);
  });

  test('Confirm in the form; the part never hides that the payment is already recorded', async ({
    page,
  }) => {
    const tara = 'E2E Form Tara';
    await inboxOf(page, [spend(4211, 'E2E FORMKNOWN', '09:00:00')]);
    await page.goto('/inbox');
    await expect(inboxItem(page, '₹4,211')).toHaveAttribute('data-selected', 'true');
    // The same payment, added by hand meanwhile.
    await post(page, '/api/transactions', {
      type: 'expense',
      accountId: ids.card,
      amount: 4_211_00,
      categoryId: ids.Food,
      date: YMD,
      merchant: 'E2E FORMKNOWN',
    });
    await owedRow(page).click();
    await pick(page, 'Who owes you?', tara, true);
    await confirm(reviewForm(page)).click();
    const asks = page.getByRole('dialog', { name: 'May already be recorded' });
    await asks.getByRole('button', { name: 'Add anyway', exact: true }).click();
    await expectToast(page, 'Confirmed');
    const twice = (await payments(page, ids.card!)).filter((t) => t.amount === 4_211_00);
    expect(twice.map((t) => t.part?.amount ?? null).sort()).toEqual([4_211_00, null]);
    expect(await balances(page, tara)).toEqual(['INR 4211']);
  });
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('an expense with a part, typed with the form’s keypad', async ({ page }) => {
    const lena = 'E2E Form Lena';
    // High up in the list, so it's in view without a search.
    await owes(page, lena, 8_00_000_00);
    await page.goto(`/add?accountId=${ids.dirham}`);
    await press(page, '307');
    await pickCategory(page, 'Food');
    await expectTappable(owedRow(page));
    await owedRow(page).tap();
    const who = sheet(page, 'Who owes you?');
    await expectTappable(who.getByRole('option', { name: lena }));
    // The keyboard waits for a tap: it would cover the list.
    await expect(who.getByLabel('Name')).not.toBeFocused();
    await who.getByRole('option', { name: lena }).tap();
    await expect(who).toBeHidden();
    // The keypad is back, for the part; it stays in view above it.
    await expect(page.getByRole('group', { name: 'Keypad' })).toBeVisible();
    await expect(partAmount(page)).toBeInViewport({ ratio: 1 });
    await press(page, '200');
    await expect(partAmount(page)).toHaveValue('200');
    await expect(own(page)).toHaveText(/^Your expense: AED\s107$/);
    await expect(amount(page)).toHaveValue('307');
    await expectTappable(
      partAmount(page).locator('..'),
      part(page).getByRole('button', { name: 'Remove the owed part' }),
    );
    // The amount again: the keypad types there.
    await amount(page).tap();
    await press(page, '0');
    await expect(amount(page)).toHaveValue('3,070');
    await expect(partAmount(page)).toHaveValue('200');
    await save(page, 'Add expense');
    expect(await payment(page, ids.dirham!, 3_070_00)).toMatchObject({ part: { amount: 200_00 } });
    expect(await balances(page, lena)).toEqual(['AED 800200']);
  });

  test('repaid with more than they owe, and an income that is all paid back', async ({ page }) => {
    const hana = 'E2E Form Hana';
    const id = await owes(page, hana, 420_00);
    await page.goto(`/add?type=transfer&accountId=${id}&toAccountId=${ids.dirham}&amount=50300`);
    const income = surplus(page).getByRole('radio', { name: 'Income' });
    // The keypad makes room for the answer.
    await income.tap();
    await expect(page.getByRole('group', { name: 'Keypad' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Get repaid', exact: true })).toBeVisible();
    await pickCategory(page, 'Interest');
    await save(page, 'Add income');
    expect(await payment(page, ids.dirham!, 503_00)).toMatchObject({
      type: 'income',
      part: { accountId: id, amount: 420_00 },
    });

    await owes(page, 'E2E Form Hari', 50_00);
    await page.goto(`/add?type=income&accountId=${ids.dirham}`);
    await press(page, '41');
    await paidBackRow(page).tap();
    await pick(page, 'Who paid you back?', 'E2E Form Hari');
    await expect(page.getByTestId('saved-as-transfer')).toBeVisible();
    await save(page, 'Add transfer');
    expect(await balances(page, 'E2E Form Hari')).toEqual(['AED 9']);
  });

  // `pick` clicks: a mouse in a narrow window works in the sheet as a finger does.
  test('Lend to somebody new', async ({ page }) => {
    const sana = 'E2E Form Sana';
    await page.addInitScript(
      (v) => localStorage.setItem('mm.lastAccountId.transfer', v),
      ids.dirham!,
    );
    await page.goto('/add?type=transfer');
    await page.getByRole('button', { name: 'Lend', exact: true }).tap();
    await pick(page, 'Lend to', sana, true);
    await press(page, '308');
    await expect(accountChip(page, 'To')).toContainText(sana);
    await save(page, 'Add transfer');
    expect(await balances(page, sana)).toEqual(['AED 308']);
  });

  test('an Inbox item with a part, from its form', async ({ page }) => {
    const kiran = 'E2E Form Kiran';
    await inboxOf(page, [spend(4221, 'E2E FORMPHONE', '10:00:00')]);
    await page.goto('/inbox');
    await inboxItem(page, '₹4,221').getByTestId('inbox-row').tap();
    await expect(reviewForm(page)).toBeVisible();
    await pickCategory(reviewForm(page), 'Food');
    await owedRow(page).tap();
    await pick(page, 'Who owes you?', kiran, true);
    await press(page, '4000');
    await expect(own(page)).toHaveText(/^Your expense: ₹221$/);
    await confirm(reviewForm(page)).tap();
    await expectToast(page, 'Confirmed');
    expect(await payment(page, ids.card!, 4_221_00)).toMatchObject({ part: { amount: 4_000_00 } });
    expect(await balances(page, kiran)).toEqual(['INR 4000']);
  });
});
