/**
 * "Sync first" (Phase 13e, SPEC §7.4 v0.60): importing a statement, resetting a balance and locking
 * a month work from the server's figures, so they wait while this device has entries that the
 * server doesn't: one line says why, with Sync now, or Review for a refused entry. What is typed or
 * ticked stays, and the line goes by itself. Offline they say that they need a connection. Sets up
 * its own accounts through the API. Synthetic data only (R10).
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { hdfcBankGrid, workbook } from '../packages/parsers/test/statements/build';
import { expectToast, pickCategory } from './helpers';
import { addExpense, outbox, recorded, syncEntry } from './offline';

const PHONE = { width: 390, height: 844 };
const MAC = { width: 1440, height: 900 };
test.use({ viewport: MAC });

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const MONTH = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
/** Unique per run, so the spec can be repeated on one database (`--repeat-each`). */
const named = (name: string) => `${name} ${test.info().repeatEachIndex + 1}`;
const day = (n: number) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function createAccount(page: Page, name: string, data: Record<string, unknown> = {}) {
  const res = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_000_00,
      openingDate: `${MONTH}-01`,
      ...data,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/**
 * The server can't be reached for new entries, or refuses them; everything else works, so the app
 * is online with an entry waiting. `null` lets them through again.
 */
let entries: 'lost' | 'refused' | null = null;
test.beforeEach(async ({ context }) => {
  entries = null;
  await context.route('**/api/transactions', (route) => {
    if (route.request().method() !== 'POST' || entries === null) return route.fallback();
    if (entries === 'lost') return route.abort('failed');
    return route.fulfill({
      status: 409,
      json: { error: { code: 'CONFLICT', message: 'March 2001 is locked.' } },
    });
  });
});

/** An entry that waits, made in another tab: the page under test stays as it is. */
async function entryElsewhere(context: BrowserContext, account: string, merchant: string) {
  entries = 'lost';
  const other = await context.newPage();
  await other.setViewportSize(PHONE);
  await other.goto('/transactions');
  await addExpense(other, account, '25', merchant);
  await expect.poll(() => outbox(other)).toContainEqual({ state: 'waiting', error: 'NETWORK' });
  await other.close();
}

const line = (scope: Page | Locator) => scope.getByTestId('sync-first');
const WAITING = '1 entry is waiting and isn’t in these figures yet. Send it first.';
const REFUSED = '1 entry needs attention. Settle it first.';

async function pickStatement(page: Page, number: string) {
  const grid = hdfcBankGrid({
    from: day(6),
    to: day(0),
    opening: 1_000_00,
    rows: [
      { date: day(4), amount: -120_00, text: 'UPI-E2E SFONE-A@OKTEST-ZZZZ0000002-711111111101-T' },
      { date: day(3), amount: -130_00, text: 'UPI-E2E SFTWO-A@OKTEST-ZZZZ0000002-711111111102-T' },
    ],
    number,
  });
  await page.getByTestId('statement-file').setInputFiles({
    name: 'statement.xls',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await workbook(grid, 'xls')),
  });
}

test('a statement: choosing one and adding wait for the entry; the review keeps its ticks', async ({
  page,
  context,
}) => {
  const bank = named('E2E SF Bank');
  const digits = String(5270 + test.info().repeatEachIndex);
  const id = await createAccount(page, bank, {
    institution: 'HDFC Bank',
    last4: digits,
    openingDate: day(30),
  });
  await page.goto('/statements');
  await pickStatement(page, `3141000${digits}`);
  await expect(page.getByTestId('statement-counts')).toHaveText('2 rows · 2 to add');
  await page.getByRole('button', { name: 'Set category for 2…' }).click();
  await pickCategory(page.getByRole('dialog', { name: 'Category' }), 'Groceries');
  // One row unticked, by hand.
  const ticks = page.getByRole('checkbox', { name: /SFONE|SFTWO/i });
  await expect(ticks).toHaveCount(2);
  await ticks.first().click();
  const state = () => ticks.evaluateAll((els) => els.map((e) => e.getAttribute('aria-checked')));
  const before = await state();
  await expect(line(page)).toHaveCount(0);

  await entryElsewhere(context, bank, named('E2E SF WAITS'));
  await expect(line(page)).toContainText(WAITING);
  await expect(page.getByRole('button', { name: 'Add 1', exact: true })).toBeDisabled();
  expect(await state()).toEqual(before);

  // Another tab at the first step: no file can be chosen either.
  const first = await context.newPage();
  await first.goto('/statements');
  await expect(line(first)).toContainText(WAITING);
  await expect(first.getByRole('button', { name: 'Choose a statement' })).toBeDisabled();

  entries = null;
  await line(page).getByRole('button', { name: 'Sync now' }).click();
  await expect(line(page)).toHaveCount(0);
  await expect(line(first)).toHaveCount(0);
  await expect(first.getByRole('button', { name: 'Choose a statement' })).toBeEnabled();
  expect(await state()).toEqual(before);
  await expect(page.getByRole('button', { name: 'Add 1', exact: true })).toBeEnabled();
  expect(await recorded(page, id)).toMatchObject([{ amount: 25_00 }]);

  // Offline it says so, and nothing is lost either.
  await context.setOffline(true);
  await expect(line(page)).toHaveText('You’re offline. Adding needs a connection.');
  await expect(line(first)).toHaveText(
    'You’re offline. Comparing a statement with the app needs a connection.',
  );
  await context.setOffline(false);
  await expect(line(page)).toHaveCount(0);
  expect(await state()).toEqual(before);
});

for (const [where, viewport] of [
  ['on a phone', PHONE],
  ['on the Mac', MAC],
] as const) {
  test(`Reset balance ${where}: waits, then for a refused entry; what is typed stays`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(viewport);
    const bank = named(`E2E SF Reset ${viewport.width}`);
    const id = await createAccount(page, bank);
    await page.goto(`/accounts/${id}`);
    await page
      .getByTestId('account-actions')
      .getByRole('button', { name: 'Reset balance' })
      .click();
    const dialog = page.getByRole('dialog', { name: /^Reset balance: / });
    await dialog.getByLabel('Balance', { exact: true }).fill('950');
    await dialog.getByLabel('Reason').fill('Cash not noted');
    const save = dialog.getByRole('button', { name: 'Reset balance' });
    // Never checked: it asks which one it is.
    const radios = dialog.getByRole('radio');
    if ((await radios.count()) > 0) await radios.first().click();
    await expect(save).toBeEnabled();
    const typed = async () => {
      await expect(dialog.getByLabel('Balance', { exact: true })).toHaveValue('950');
      await expect(dialog.getByLabel('Reason')).toHaveValue('Cash not noted');
    };

    const merchant = named('E2E SF REFUSED');
    await entryElsewhere(context, bank, merchant);
    await expect(line(dialog)).toContainText(WAITING);
    await expect(save).toBeDisabled();
    await typed();

    // Sent and refused: only the owner can settle it, in the sync sheet over the dialog.
    entries = 'refused';
    await line(dialog).getByRole('button', { name: 'Sync now' }).click();
    await expect(line(dialog)).toContainText(REFUSED);
    await expect(save).toBeDisabled();
    await line(dialog).getByRole('button', { name: 'Review' }).click();
    const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
    await expect(syncEntry(sheet, merchant)).toContainText('March 2001 is locked.');
    // Back out once without settling it: the dialog is still there, as it was.
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(dialog).toBeVisible();
    await typed();
    await line(dialog).getByRole('button', { name: 'Review' }).click();
    await syncEntry(sheet, merchant).getByRole('button', { name: 'Discard' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
    await expect(sheet).toContainText('Nothing is waiting on this device.');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    await expect(line(dialog)).toHaveCount(0);
    await typed();

    await context.setOffline(true);
    await expect(line(dialog)).toHaveText(
      'You’re offline. Resetting a balance needs a connection.',
    );
    await context.setOffline(false);
    await expect(line(dialog)).toHaveCount(0);
    await expect(save).toBeEnabled();
    await save.click();
    await expect(dialog).toBeHidden();
    await expectToast(page, `${bank} updated`);
    await expect(page.getByTestId('account-hero')).toContainText('₹950');
  });
}

test('Reset balance: Edit from the sheet over it, then back to what was typed', async ({
  page,
  context,
}) => {
  await page.setViewportSize(PHONE);
  const bank = named('E2E SF Edit');
  const id = await createAccount(page, bank);
  await page.goto(`/accounts/${id}`);
  await page.getByTestId('account-actions').getByRole('button', { name: 'Reset balance' }).click();
  const dialog = page.getByRole('dialog', { name: /^Reset balance: / });
  await dialog.getByLabel('Balance', { exact: true }).fill('950');
  await dialog.getByLabel('Reason').fill('Cash not noted');
  const merchant = named('E2E SF EDITED');
  await entryElsewhere(context, bank, merchant);
  entries = 'refused';
  await line(dialog).getByRole('button', { name: 'Sync now' }).click();
  await expect(line(dialog)).toContainText(REFUSED);
  await line(dialog).getByRole('button', { name: 'Review' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
  await syncEntry(sheet, merchant).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByTestId('entry-refused')).toBeVisible();
  entries = null;
  await page.getByLabel('Amount', { exact: true }).fill('26');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('entry-refused')).toBeHidden();
  await expect.poll(async () => (await recorded(page, id)).map((t) => t.amount)).toEqual([26_00]);
  await expect(dialog.getByLabel('Balance', { exact: true })).toHaveValue('950');
  await expect(dialog.getByLabel('Reason')).toHaveValue('Cash not noted');
  await expect(line(dialog)).toHaveCount(0);
});

test('Lock month waits for the entry and keeps the notes', async ({ page, context }) => {
  // Long before the other specs' accounts, so only this account needs a month-end balance.
  const month = `${2008 - 2 * test.info().repeatEachIndex}-03`;
  const bank = named('E2E SF Lock');
  const id = await createAccount(page, bank, { openingDate: `${month}-01` });
  const put = await page.request.put(`/api/months/${month}/snapshots`, {
    data: { balances: [{ accountId: id, balance: 1_000_00 }] },
  });
  expect(put.ok(), await put.text()).toBe(true);
  await page.goto(`/months/${month}/close`);
  const lock = page.getByRole('button', { name: `Lock March ${month.slice(0, 4)}` });
  await expect(lock).toBeEnabled();
  await lock.click();
  const dialog = page.getByRole('dialog', { name: /Lock/ });
  await dialog.getByRole('textbox').fill('Paid the annual insurance');

  await entryElsewhere(context, bank, named('E2E SF LOCK'));
  await expect(line(dialog)).toContainText(WAITING);
  const submit = dialog.getByRole('button', { name: 'Lock month' });
  await expect(submit).toBeDisabled();
  entries = null;
  await line(dialog).getByRole('button', { name: 'Sync now' }).click();
  await expect(line(dialog)).toHaveCount(0);
  await expect(dialog.getByRole('textbox')).toHaveValue('Paid the annual insurance');
  await context.setOffline(true);
  await expect(line(dialog)).toHaveText('You’re offline. Locking a month needs a connection.');
  await context.setOffline(false);
  await submit.click();
  await expect(page).toHaveURL(new RegExp(`/months/${month}$`));
  // Left open, so other specs can change its transactions.
  const res = await page.request.post(`/api/months/${month}/unlock`, {
    data: { reason: 'E2E sync first' },
  });
  expect(res.ok(), await res.text()).toBe(true);
});
