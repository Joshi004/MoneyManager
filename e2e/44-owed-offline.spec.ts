/**
 * Owed without a connection (Phase 15, SPEC §6.2 *Owed*, §7.4): a payment with somebody else's part
 * is one entry on the device, whole in the list, with its part on that person's balance and out of
 * spending at once. A balance for a new person exists while it waits, for the next entries too, and
 * the server ends up with exactly one, whichever entry arrives first and whoever made it. Sets up
 * its own accounts and messages through the API, so it also runs on its own. Synthetic data only
 * (R10).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accountRow,
  expectToast,
  homeSpent,
  inboxItem,
  openDetails,
  pickCategory,
  reviewForm,
  selectAccount,
} from './helpers';
import {
  banner,
  openSync,
  openWithCopy,
  outbox,
  recorded,
  row,
  SAVED_HERE,
  syncEntry,
  waitingMark,
} from './offline';

// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({
  timezoneId: 'Asia/Kolkata',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const MONTH_START = `${YMD.slice(0, 7)}-01`;
/** Unique per run, so the spec can be repeated on one database (`--repeat-each`). */
const named = (name: string) => `${name} ${test.info().repeatEachIndex + 1}`;

interface Balance {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: number;
  openingBalance: number;
  openingDate: string;
}

async function post(page: Page, path: string, data: Record<string, unknown>): Promise<string> {
  const res = await page.request.post(path, { data });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const createAccount = (page: Page, name: string, more: Record<string, unknown> = {}) =>
  post(page, '/api/accounts', {
    name,
    type: 'bank',
    currency: 'INR',
    openingBalance: 10_000_00,
    openingDate: MONTH_START,
    ...more,
  });

/** The server's balances of this name. */
async function balancesOf(page: Page, name: string): Promise<Balance[]> {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as Balance[];
  return accounts.filter((a) => a.name.toLowerCase() === name.toLowerCase());
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
async function goTo(page: Page, where: 'Home' | 'Transactions' | 'Inbox' | 'Accounts') {
  if (where !== 'Accounts') {
    await nav(page).getByRole('link', { name: where }).click();
  } else {
    await nav(page).getByRole('link', { name: 'Wealth' }).click();
    const segment = page.getByRole('radio', { name: 'Accounts' });
    await segment.click();
  }
  await expect(page.getByRole('heading', { level: 1, name: where, exact: true })).toBeVisible();
}

/** Open the pages used offline once: a build has their code in the service worker, the dev server doesn't. */
async function prepare(page: Page, balance?: string) {
  await openWithCopy(page);
  await page.getByRole('link', { name: 'Add transaction' }).click();
  await expect(page.getByRole('button', { name: 'Someone owes me part of this' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.goBack();
  await goTo(page, 'Accounts');
  if (balance) {
    await accountRow(page, balance).click();
    await expect(page.getByRole('heading', { name: balance }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.goBack();
  }
  await goTo(page, 'Home');
  await page.waitForLoadState('networkidle');
}

/** Whose part it is and how much, in the form that is open. No amount: all of it. */
async function owedBy(page: Page, person: { name: string; isNew: boolean }, amount?: string) {
  await page.getByRole('button', { name: 'Someone owes me part of this' }).click();
  const sheet = page.getByRole('dialog', { name: 'Who owes you?' });
  // Typed also for a known one: the list has those who owe the most first, some below the fold.
  await sheet.getByLabel('Name').fill(person.name);
  await sheet
    .getByRole('option', { name: person.isNew ? `New: ${person.name}` : person.name })
    .click();
  await expect(sheet).toBeHidden();
  if (amount) await page.getByLabel('How much is owed').fill(amount);
}

async function addOwed(
  page: Page,
  entry: { bank: string; amount: string; merchant: string },
  person: { name: string; isNew: boolean },
  part?: string,
) {
  await page.getByRole('link', { name: 'Add transaction' }).click();
  await page.getByLabel('Amount', { exact: true }).fill(entry.amount);
  await selectAccount(page, 'Account', entry.bank);
  await pickCategory(page, 'Food');
  await openDetails(page);
  await page.getByLabel('Merchant').fill(entry.merchant);
  await owedBy(page, person, part);
  await page.getByRole('button', { name: 'Add expense' }).click();
  // Closed, and back on the page under it.
  await expect(page.getByLabel('Amount', { exact: true })).toBeHidden();
  await expect(page).not.toHaveURL(/\/add/);
}

const owedLine = (entry: Locator) => entry.getByTestId('row-owed');

test('two entries for a new person: counted at once, recorded once, on one balance; then one is deleted', async ({
  page,
  context,
}) => {
  const bank = named('E2E Away bank');
  const friend = named('E2E Away Friend');
  const [dinner, tickets] = [named('E2E AWAY DINNER'), named('E2E AWAY TICKETS')];
  const bankId = await createAccount(page, bank);
  const other = named('E2E Away Other');
  await createAccount(page, other, { type: 'lent', openingBalance: 100 });
  await prepare(page, other);
  const spent = await homeSpent(page);
  const posts: number[] = [];
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/api/transactions'))
      posts.push(r.status());
  });

  await context.setOffline(true);
  await addOwed(
    page,
    { bank, amount: '300', merchant: dinner },
    { name: friend, isNew: true },
    '200',
  );
  await expectToast(page, SAVED_HERE);
  await goTo(page, 'Transactions');
  await expect(row(page, dinner)).toContainText('₹300');
  await expect(owedLine(row(page, dinner))).toHaveText(`₹200 owed by ${friend}`);
  await expect(waitingMark(page, dinner)).toBeVisible();
  await goTo(page, 'Accounts');
  await expect(accountRow(page, bank)).toContainText('₹9,700');
  await expect(accountRow(page, friend)).toContainText(/Owes you\s*₹200/);
  await goTo(page, 'Home');
  expect(await homeSpent(page)).toBe(spent + 100);

  // The person is there for the next entry, which is all theirs.
  await addOwed(page, { bank, amount: '50', merchant: tickets }, { name: friend, isNew: false });
  await goTo(page, 'Home');
  expect(await homeSpent(page)).toBe(spent + 100);
  await goTo(page, 'Accounts');
  await expect(accountRow(page, bank)).toContainText('₹9,650');
  await expect(accountRow(page, friend)).toHaveCount(1);
  await expect(accountRow(page, friend)).toContainText(/Owes you\s*₹250/);
  // Its page has the parts, not the payments.
  await accountRow(page, friend).click();
  await expect(page.getByRole('heading', { name: friend }).first()).toBeVisible();
  await expect(row(page, dinner)).toContainText('+₹200');
  await expect(row(page, tickets)).toContainText('+₹50');
  await expect(waitingMark(page, dinner)).toBeVisible();
  const sheet = await openSync(page);
  await expect(syncEntry(sheet, dinner)).toContainText(`₹200 owed by ${friend}`);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  expect(await balancesOf(page, friend)).toEqual([]);

  await context.setOffline(false);
  await expectToast(page, 'Synced · 2 entries');
  await expect(banner(page)).toBeHidden();
  expect(posts).toEqual([201, 201]);
  const [balance, ...others] = await balancesOf(page, friend);
  expect(others).toEqual([]);
  expect(balance).toMatchObject({
    type: 'lent',
    currency: 'INR',
    balance: 250_00,
    openingBalance: 0,
    openingDate: MONTH_START,
  });
  const part = (amount: number) => expect.objectContaining({ accountId: balance!.id, amount });
  expect(await recorded(page, bankId)).toMatchObject([
    { merchant: tickets, amount: 50_00, part: part(50_00) },
    { merchant: dinner, amount: 300_00, part: part(200_00) },
  ]);
  await expect(row(page, dinner)).toHaveCount(1);
  await expect(row(page, tickets)).toHaveCount(1);

  // Deleted offline: both entries go, here at once and then there.
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await row(page, dinner).click();
  const form = page.getByRole('dialog', { name: 'Edit expense' });
  await form.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete transaction' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  // The form goes back to this page once it has closed.
  await expect(form).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/accounts/${balance!.id}$`));
  await expect(row(page, dinner)).toHaveCount(0);
  await goTo(page, 'Accounts');
  await expect(accountRow(page, bank)).toContainText('₹9,950');
  await expect(accountRow(page, friend)).toContainText(/Owes you\s*₹50/);
  await goTo(page, 'Home');
  expect(await homeSpent(page)).toBe(spent);
  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  await expect(banner(page)).toBeHidden();
  expect(await recorded(page, bankId)).toMatchObject([{ merchant: tickets }]);
  expect(await recorded(page, balance!.id)).toMatchObject([{ merchant: tickets, amount: 50_00 }]);
  expect(await balancesOf(page, friend)).toMatchObject([{ balance: 50_00 }]);
  expect(await homeSpent(page)).toBe(spent);
});

test('the first entry discarded: the second still makes the balance', async ({ page, context }) => {
  const bank = named('E2E Drop bank');
  const friend = named('E2E Drop Friend');
  const [first, second] = [named('E2E DROP ONE'), named('E2E DROP TWO')];
  const bankId = await createAccount(page, bank);
  await prepare(page);

  await context.setOffline(true);
  await addOwed(page, { bank, amount: '80', merchant: first }, { name: friend, isNew: true });
  await addOwed(
    page,
    { bank, amount: '90', merchant: second },
    { name: friend, isNew: false },
    '40',
  );
  const sheet = await openSync(page);
  await sheet
    .getByRole('button', { name: `Discard ₹80 · ${first} · ₹80 owed by ${friend}` })
    .click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(syncEntry(sheet, first)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await goTo(page, 'Accounts');
  await expect(accountRow(page, friend)).toContainText(/Owes you\s*₹40/);

  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  expect(await recorded(page, bankId)).toMatchObject([{ merchant: second, amount: 90_00 }]);
  expect(await balancesOf(page, friend)).toMatchObject([{ type: 'lent', balance: 40_00 }]);
});

test('a person another device added meanwhile: the entries go to that balance', async ({
  page,
  context,
}) => {
  const bank = named('E2E Twin bank');
  const friend = named('E2E Twin Friend');
  const merchant = named('E2E TWIN LUNCH');
  const bankId = await createAccount(page, bank);
  await prepare(page);

  await context.setOffline(true);
  await addOwed(page, { bank, amount: '70', merchant }, { name: friend, isNew: true }, '30');
  // `request` is the other device.
  const there = await createAccount(page, friend.toUpperCase(), {
    type: 'lent',
    openingBalance: 5_00,
  });
  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  await expect(banner(page)).toBeHidden();

  expect(await balancesOf(page, friend)).toMatchObject([{ id: there, balance: 35_00 }]);
  expect(await recorded(page, bankId)).toMatchObject([
    { merchant, part: { accountId: there, amount: 30_00 } },
  ]);
  await goTo(page, 'Accounts');
  await expect(accountRow(page, friend.toUpperCase())).toContainText(/Owes you\s*₹35/);
  await expect(accountRow(page, friend)).toHaveCount(0);
});

test('an Inbox item confirmed offline with an owed part; Undo takes both back', async ({
  page,
  context,
}) => {
  const card = named('E2E Away Card');
  const friend = named('E2E Away Employer');
  const last4 = String(7750 + test.info().repeatEachIndex);
  const merchant = `E2E AWAYCAB${test.info().repeatEachIndex + 1}`;
  const cardId = await createAccount(page, card, {
    type: 'credit_card',
    institution: 'HDFC Bank',
    last4,
    openingBalance: 0,
  });
  await post(page, '/api/inbox', {
    messages: [
      {
        channel: 'paste',
        sender: 'HDFCBK',
        body: `Spent Rs.640 On HDFC Bank Card ${last4} At ${merchant} On ${YMD}:08:00:00`,
      },
    ],
  });
  await prepare(page);
  await goTo(page, 'Inbox');
  const item = inboxItem(page, merchant);
  const form = reviewForm(page);
  await item.getByTestId('inbox-row').click();
  await expect(form.getByRole('button', { name: 'Someone owes me part of this' })).toBeVisible();
  await page.goBack();
  await expect(form).toBeHidden();
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  const confirm = async () => {
    await item.getByTestId('inbox-row').click();
    await pickCategory(form, 'Travel');
    await owedBy(page, { name: friend, isNew: true });
    await form.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(item).toHaveCount(0);
  };
  await confirm();
  await goTo(page, 'Accounts');
  await expect(accountRow(page, friend)).toContainText(/Owes you\s*₹640/);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'Confirmed on this device' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(accountRow(page, friend)).toHaveCount(0);
  await expect.poll(() => outbox(page)).toEqual([]);

  await goTo(page, 'Inbox');
  await confirm();
  await goTo(page, 'Transactions');
  await expect(owedLine(row(page, merchant))).toHaveText(`₹640 owed by ${friend}`);
  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  await expect(banner(page)).toBeHidden();
  expect(await balancesOf(page, friend)).toMatchObject([{ type: 'lent', balance: 640_00 }]);
  expect(await recorded(page, cardId)).toMatchObject([
    { amount: 640_00, source: 'sms', part: { amount: 640_00 } },
  ]);
});
