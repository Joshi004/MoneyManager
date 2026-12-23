/**
 * Reset balance (Phase 11e, SPEC §6.1 v0.54): the sheet says what will be recorded before saving
 * (the starting balance's part and the unaccounted part), asks an account that was never checked
 * which one it is, and Undo in the toast puts everything back. Sets up its own accounts through
 * the API, so it also runs on its own. Synthetic data only (R10).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectToast, importMonth } from './helpers';

test.describe.configure({ mode: 'serial' });

const pad = (n: number) => String(n).padStart(2, '0');
/** `YYYY-MM` of the local month `n` months from now. */
function month(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
}
const now = new Date();
const TODAY = `${month(0)}-${pad(now.getDate())}`;

async function post<T>(page: Page, path: string, data: unknown): Promise<T> {
  const res = await page.request.post(`/api${path}`, { data });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as T;
}

async function createAccount(page: Page, data: Record<string, unknown>): Promise<string> {
  const { id } = await post<{ id: string }>(page, '/accounts', {
    type: 'bank',
    currency: 'INR',
    openingBalance: 0,
    openingDate: `${month(0)}-01`,
    ...data,
  });
  return id;
}

async function spend(page: Page, accountId: string, amount: number, date = TODAY) {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  await post(page, '/transactions', {
    type: 'expense',
    accountId,
    currency: 'INR',
    amount,
    categoryId: categories.find((c) => c.name === 'Food')!.id,
    date,
  });
}

async function closeAt(page: Page, accountId: string, balances: Record<string, number>) {
  for (const [m, balance] of Object.entries(balances)) {
    const res = await page.request.put(`/api/months/${m}/snapshots`, {
      data: { balances: [{ accountId, balance }] },
    });
    expect(res.status(), await res.text()).toBe(200);
  }
}

/**
 * An account like an imported one: starting balance 0, ₹5,000 at the last two month-ends, then
 * ₹200 spent today. The app has −₹200; the month expects ₹4,800.
 */
async function wrongStart(page: Page, name: string): Promise<string> {
  const id = await createAccount(page, { name, openingDate: `${month(-1)}-01` });
  await closeAt(page, id, { [month(-2)]: 5_000_00, [month(-1)]: 5_000_00 });
  await spend(page, id, 200_00);
  return id;
}

/** What the month shows for the account, and the month's totals, from the server. */
async function monthFigures(page: Page, accountId: string) {
  const { tally } = (await (await page.request.get(`/api/months/${month(0)}`)).json()) as {
    tally: { totals: unknown; accounts: { accountId: string; expected: number }[] };
  };
  return { totals: tally.totals, row: tally.accounts.find((a) => a.accountId === accountId)! };
}

async function openReset(page: Page, id: string): Promise<Locator> {
  await page.goto(`/accounts/${id}`);
  await page.getByTestId('account-actions').getByRole('button', { name: 'Reset balance' }).click();
  const dialog = page.getByRole('dialog', { name: /^Reset balance: / });
  await expect(dialog.getByText(/^In the app on /)).toBeVisible();
  return dialog;
}

const hero = (page: Page) => page.getByTestId('account-hero');
const undo = (page: Page, name: string) =>
  page
    .locator('[data-sonner-toast]')
    .filter({ hasText: `${name} updated` })
    .getByRole('button', { name: 'Undo' });

test('both parts: said before saving, recorded as said, and taken back by Undo', async ({
  page,
}) => {
  const NAME = 'E2E Reset Both';
  const id = await wrongStart(page, NAME);
  const before = await monthFigures(page, id);
  const dialog = await openReset(page, id);
  await expect(dialog.getByTestId('value-preview')).toHaveText('Type the real balance to compare.');
  // Checked before: no question.
  await expect(dialog.getByRole('radio')).toHaveCount(0);

  const balance = dialog.getByLabel('Balance', { exact: true });
  await balance.fill('4800');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    'Starting balance corrected by ₹5,000.',
  );
  await expect(dialog.getByTestId('value-start')).toContainText(
    '₹0 → ₹5,000. Not spending or income.',
  );
  await balance.fill('4500');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    'Starting balance corrected by ₹5,000. ₹300 recorded as unaccounted spending.',
  );
  await dialog.getByLabel('Reason').fill('Cash not noted');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog).toBeHidden();
  await expectToast(page, '₹300 recorded as unaccounted spending.');
  await expect(hero(page)).toContainText('₹4,500');
  const row = page
    .getByRole('region', { name: 'Recent' })
    .getByRole('link')
    .filter({ hasText: 'Cash not noted' });
  await expect(row).toContainText('Unaccounted');
  expect((await monthFigures(page, id)).row.expected).toBe(4_500_00);

  await undo(page, NAME).click();
  await expectToast(page, `${NAME} is as it was`);
  await expect(hero(page)).toContainText('₹200');
  await expect(row).toHaveCount(0);
  expect(await monthFigures(page, id)).toEqual(before);
});

test('only the starting balance: the balance is right and the month is unchanged', async ({
  page,
}) => {
  const id = await wrongStart(page, 'E2E Reset Start');
  const before = await monthFigures(page, id);
  const dialog = await openReset(page, id);
  // The keyboard alone, as on the Mac.
  await dialog.getByLabel('Balance', { exact: true }).fill('4800');
  await dialog.getByLabel('Reason').fill('Bank app');
  await dialog.getByRole('button', { name: 'Reset balance' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(hero(page)).toContainText('₹4,800');
  await expect(page.getByRole('region', { name: 'Recent' }).getByRole('link')).toHaveCount(2);
  expect(await monthFigures(page, id)).toEqual(before);
});

test('an outdated preview is refused with a message, and refreshed', async ({ page }) => {
  const id = await wrongStart(page, 'E2E Reset Stale');
  const dialog = await openReset(page, id);
  await dialog.getByLabel('Balance', { exact: true }).fill('4500');
  await dialog.getByLabel('Reason').fill('Bank app');
  await expect(dialog.getByTestId('value-preview')).toContainText('₹300 recorded');
  // Recorded elsewhere meanwhile, on another device.
  await spend(page, id, 100_00);
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog.getByRole('alert')).toContainText('has changed since');
  await expect(dialog.getByTestId('value-preview')).toContainText('₹200 recorded');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(dialog).toBeHidden();
  await expect(hero(page)).toContainText('₹4,500');
});

test('Undo is refused once the adjustment was edited', async ({ page }) => {
  const NAME = 'E2E Reset Edited';
  const id = await wrongStart(page, NAME);
  const dialog = await openReset(page, id);
  await dialog.getByLabel('Balance', { exact: true }).fill('4500');
  await dialog.getByLabel('Reason').fill('Bank app');
  await dialog.getByRole('button', { name: 'Reset balance' }).click();
  await expect(undo(page, NAME)).toBeVisible();
  // The toast stays while the pointer is on it.
  await undo(page, NAME).hover();
  const list = (await (
    await page.request.get(`/api/transactions?accountId=${id}&q=Bank%20app`)
  ).json()) as { id: string }[];
  const res = await page.request.patch(`/api/transactions/${list[0]!.id}`, {
    data: { note: 'ATM' },
  });
  expect(res.status(), await res.text()).toBe(200);
  await undo(page, NAME).click();
  await expectToast(page, 'edited or deleted since');
  await page.reload();
  await expect(hero(page)).toContainText('₹4,500');
});

test('dates and months: later transactions, the day it opened, a month that keeps the start', async ({
  page,
}) => {
  const id = await createAccount(page, { name: 'E2E Reset Month', openingDate: `${month(-1)}-01` });
  await spend(page, id, 50_00);
  const dialog = await openReset(page, id);
  const date = dialog.getByLabel('On', { exact: true });
  await date.fill(`${month(-1)}-10`);
  await dialog.getByLabel('Balance', { exact: true }).fill('10');
  await expect(dialog.getByText('1 later transaction stays on top.')).toBeVisible();
  await date.fill(`${month(-2)}-10`);
  await expect(dialog.getByText(/choose a later date/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Reset balance' })).toBeDisabled();

  // Last month has its own gap and opens from the starting balance: it is named, with a link.
  await closeAt(page, id, { [month(-1)]: 900_00 });
  const again = await openReset(page, id);
  await again.getByLabel('Balance', { exact: true }).fill('850');
  await expect(again.getByTestId('value-problem')).toContainText('The starting balance is off');
  await expect(again.getByRole('button', { name: 'Reset balance' })).toBeDisabled();
  await again.getByTestId('value-problem').getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/months/${month(-1)}`));
});

test('a month still open in between is said, with the way to close it; it does not block', async ({
  page,
}) => {
  const id = await createAccount(page, {
    name: 'E2E Reset Unclosed',
    openingDate: `${month(-1)}-01`,
  });
  // The latest actual balance is two months back; last month isn't closed.
  await closeAt(page, id, { [month(-2)]: 1_000_00 });
  const dialog = await openReset(page, id);
  await dialog.getByLabel('Balance', { exact: true }).fill('900');
  await expect(dialog.getByTestId('value-preview')).toHaveText(
    'Starting balance corrected by ₹1,000. ₹100 recorded as unaccounted spending.',
  );
  await expect(dialog.getByRole('button', { name: 'Reset balance' })).toBeEnabled();
  await expect(dialog.getByTestId('value-unclosed')).toContainText('isn’t closed yet');
  await expect(dialog.getByTestId('value-unclosed').getByRole('link')).toHaveAttribute(
    'href',
    `/months/${month(-1)}/close`,
  );
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('an imported account: the cash sheet’s figure was off, so this month has no spending from it', async ({
    page,
  }) => {
    const NAME = 'E2E Reset Imported';
    const id = await createAccount(page, { name: NAME, openingDate: `${month(-1)}-01` });
    await spend(page, id, 200_00);
    // The sheet had ₹5,000 at the end of last month; the bank says ₹4,100 today.
    const restore = importMonth(month(-1), { [id]: 5_000_00 });
    try {
      const before = await monthFigures(page, id);
      const spent = async () =>
        (await page.request.get(`/api/spending?month=${month(0)}`)).json() as Promise<unknown>;
      const spentBefore = await spent();
      const dialog = await openReset(page, id);
      await dialog.getByLabel('Balance', { exact: true }).fill('4100');
      await expect(dialog.getByTestId('value-sheet')).toContainText('The cash sheet had ₹5,000 on');
      await expect(dialog.getByTestId('value-sheet')).toContainText('it was ₹4,300.');
      const start = dialog.getByRole('radio', { name: /Correct the starting balance/ });
      await expect(start).toBeChecked();
      await expect(dialog.getByTestId('value-preview')).toContainText(
        'Starting balance set to ₹4,300 on',
      );
      await expect(dialog.getByTestId('value-start')).toContainText('Not spending or income');
      await dialog.getByRole('radio', { name: /Record as unaccounted/ }).check();
      await expect(dialog.getByTestId('value-preview')).toContainText(
        '₹700 recorded as unaccounted',
      );
      await start.check();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(375);
      await dialog.getByLabel('Reason').fill('Bank app');
      await dialog.getByRole('button', { name: 'Reset balance' }).tap();
      await expect(dialog).toBeHidden();
      await expect(hero(page)).toContainText('₹4,100');
      expect((await monthFigures(page, id)).row.expected).toBe(4_100_00);
      expect(await spent()).toEqual(spentBefore);

      await undo(page, NAME).tap();
      await expectToast(page, `${NAME} is as it was`);
      expect(await monthFigures(page, id)).toEqual(before);
    } finally {
      restore();
    }
  });

  test('a card never checked: typed as outstanding, the starting balance preselected, Undo', async ({
    page,
  }) => {
    const NAME = 'E2E Reset Card';
    const id = await createAccount(page, { name: NAME, type: 'credit_card' });
    await spend(page, id, 500_00);
    const dialog = await openReset(page, id);
    await expect(dialog.getByText('Outstanding ₹500')).toBeVisible();
    await dialog.getByLabel('Outstanding', { exact: true }).fill('18500');
    const start = dialog.getByRole('radio', { name: /Correct the starting balance/ });
    await expect(start).toBeChecked();
    await expect(dialog.getByTestId('value-preview')).toHaveText(
      'Starting balance corrected by ₹18,000.',
    );
    await expect(dialog.getByTestId('value-start')).toContainText('₹0 → ₹18,000');
    await dialog.getByRole('radio', { name: /Record as unaccounted/ }).check();
    await expect(dialog.getByTestId('value-preview')).toHaveText(
      '₹18,000 recorded as unaccounted spending.',
    );
    await start.check();

    const save = dialog.getByRole('button', { name: 'Reset balance' });
    await expect(save).toBeInViewport();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(375);

    await dialog.getByLabel('Reason').fill('Card app');
    await save.tap();
    await expect(dialog).toBeHidden();
    await expect(hero(page)).toContainText('Outstanding');
    await expect(hero(page)).toContainText('₹18,500');
    await undo(page, NAME).tap();
    await expectToast(page, `${NAME} is as it was`);
    await expect(hero(page)).toContainText('₹500');
  });
});
