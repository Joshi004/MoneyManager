/**
 * Offline entry (Phase 13, SPEC §7.4 v0.53): an entry made without a connection is kept on the
 * device, counts in lists and balances at once, and ends as exactly one record: after a restart,
 * a lost answer, or with two tabs open. What waits is always visible (the banner, the marks on
 * rows, the sync sheet), and an entry the server refuses can be edited, sent again, added as new
 * or discarded. Sets up its own accounts through the API, so it also runs
 * on its own. Synthetic data only (R10).
 */
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  accountRow,
  expectToast,
  homeSpent,
  openDetails,
  pickCategory,
  selectAccount,
  setDate,
} from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const pad = (n: number) => String(n).padStart(2, '0');
/** `YYYY-MM` of the local month `n` months from now. */
function month(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
}
/** Unique per run, so the spec can be repeated on one database (`--repeat-each`). */
const named = (name: string) => `${name} ${test.info().repeatEachIndex + 1}`;
const TODAY = `${month(0)}-${pad(new Date().getDate())}`;

interface Stored {
  id: string;
  amount: number;
  merchant: string | null;
  note: string | null;
  date: string;
}

async function createAccount(
  page: Page,
  name: string,
  openingDate = `${month(-1)}-01`,
): Promise<string> {
  const res = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_000_00,
      openingDate,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  created.push(id);
  return id;
}

/** Closed at the end: the account sheet opens at half height, and leftovers fill it. */
const created: string[] = [];
test.afterEach(async ({ page }) => {
  for (const id of created.splice(0)) {
    const res = await page.request.post(`/api/accounts/${id}/close`);
    expect(res.ok(), await res.text()).toBe(true);
  }
});

async function createExpense(page: Page, accountId: string, data: Record<string, unknown>) {
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const res = await page.request.post('/api/transactions', {
    data: {
      type: 'expense',
      accountId,
      categoryId: categories.find((c) => c.name === 'Food')!.id,
      date: TODAY,
      ...data,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
}

/** What the server has recorded for an account. */
async function recorded(page: Page, accountId: string): Promise<Stored[]> {
  const res = await page.request.get(`/api/transactions?accountId=${accountId}`);
  return (await res.json()) as Stored[];
}

/** Open the app and wait until it has its offline copy (fetched a few seconds after the start). */
async function openWithCopy(page: Page) {
  const copy = page.waitForResponse(
    (r) => /\/api\/transactions\?from=[^&]+&limit=1000$/.test(r.url()) && r.ok(),
  );
  // The sync sheet's code too: a build has it in the service worker, the dev server doesn't.
  const sheet = page.waitForResponse((r) => r.url().includes('/lib/sync-items'));
  await page.goto('/transactions');
  await copy;
  await sheet;
  await page.waitForLoadState('networkidle');
}

const row = (page: Page, text: string) => page.getByTestId('txn-row').filter({ hasText: text });

async function addExpense(
  page: Page,
  account: string,
  amount: string,
  merchant: string,
  date?: string,
) {
  await page.getByRole('link', { name: 'Add transaction' }).click();
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  await selectAccount(page, 'Account', account);
  await pickCategory(page, 'Food');
  await openDetails(page);
  await page.getByLabel('Merchant').fill(merchant);
  if (date) await setDate(page, date);
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByLabel('Amount', { exact: true })).toBeHidden();
}

const banner = (page: Page) => page.getByTestId('sync-status');
const waitingMark = (page: Page, text: string) => row(page, text).getByLabel('Waiting to sync');
/** An edit the server has. */
const SAVED = /Saved(?! on this device)/;
const SAVED_HERE = 'Saved on this device · sends when connected';

/** Open the sync sheet from the banner. */
async function openSync(page: Page): Promise<Locator> {
  await banner(page).getByRole('button').first().click();
  const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}
const syncEntry = (sheet: Locator, text: string) =>
  sheet.getByTestId('sync-entry').filter({ hasText: text });

/** The outbox on the device (apps/web/src/data/outbox.ts): each entry's state and last failure. */
async function outbox(page: Page): Promise<{ state: string; error: string | null }[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('money-manager-outbox');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('ops', 'readonly').objectStore('ops').get('ops');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            const ops = (get.result ?? []) as { state: string; error: { code: string } | null }[];
            resolve(ops.map((op) => ({ state: op.state, error: op.error?.code ?? null })));
          };
          open.result.close();
        };
      }),
  );
}

/** The status of every POST of a transaction from this context. */
function watchPosts(context: BrowserContext): number[] {
  const statuses: number[] = [];
  context.on('response', (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/api/transactions')) {
      statuses.push(r.status());
    }
  });
  return statuses;
}

test('an entry made offline counts at once, survives a restart and is recorded once', async ({
  page,
  context,
}) => {
  const id = await createAccount(page, named('E2E Offline bank'));
  const posts = watchPosts(context);
  await openWithCopy(page);

  await context.setOffline(true);
  await addExpense(page, named('E2E Offline bank'), '420', named('E2E OFFLINE ONE'));
  await expect(row(page, named('E2E OFFLINE ONE'))).toHaveCount(1);
  await expect(row(page, named('E2E OFFLINE ONE'))).toContainText('420');
  expect(await recorded(page, id)).toEqual([]);

  // Connected, but the server can't be reached: still waiting after the app starts again.
  await context.route('**/api/**', (route) => route.abort('failed'));
  await context.setOffline(false);
  // A request cut off by a restart is left alone for 30 s, so let each attempt fail first.
  const failed = [{ state: 'waiting', error: 'NETWORK' }];
  await expect.poll(() => outbox(page)).toEqual(failed);
  await page.goto('/accounts');
  await expect(accountRow(page, named('E2E Offline bank'))).toContainText('₹580');
  await expect.poll(() => outbox(page)).toEqual(failed);
  await page.goto('/transactions');
  await expect(row(page, named('E2E OFFLINE ONE'))).toHaveCount(1);
  expect(await recorded(page, id)).toEqual([]);
  await expect.poll(() => outbox(page)).toEqual(failed);

  // Coming back to a reachable server sends it at the next start.
  await context.unroute('**/api/**');
  await page.goto('/accounts');
  await expect.poll(async () => (await recorded(page, id)).length).toBe(1);
  await expect(accountRow(page, named('E2E Offline bank'))).toContainText('₹580');
  expect(posts).toEqual([201]);
  expect(await recorded(page, id)).toMatchObject([
    { amount: 420_00, merchant: named('E2E OFFLINE ONE') },
  ]);
});

test('offline, a list never opened comes from the device, and an edit sends its change only', async ({
  page,
  context,
}) => {
  const id = await createAccount(page, named('E2E Window bank'));
  await createExpense(page, id, {
    amount: 55_00,
    merchant: named('E2E LAST MONTH'),
    date: `${month(-1)}-15`,
  });
  await createExpense(page, id, { amount: 77_00, merchant: named('E2E TO EDIT') });
  await openWithCopy(page);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(row(page, named('E2E LAST MONTH'))).toHaveCount(1);
  await page.getByRole('button', { name: 'Next month' }).click();
  await row(page, named('E2E TO EDIT')).click();
  await openDetails(page);
  await page.getByLabel('Merchant').fill(named('E2E EDITED'));
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(row(page, named('E2E EDITED'))).toHaveCount(1);
  await expect(row(page, named('E2E TO EDIT'))).toHaveCount(0);

  const patch = page.waitForRequest((r) => r.method() === 'PATCH');
  await context.setOffline(false);
  expect((await patch).postDataJSON()).toEqual({ merchant: named('E2E EDITED') });
  await expect
    .poll(async () => (await recorded(page, id)).map((t) => t.merchant))
    .toEqual([named('E2E EDITED'), named('E2E LAST MONTH')]);
  await expect(row(page, named('E2E EDITED'))).toHaveCount(1);
});

test('an answer lost after the server saved: sent again, one record', async ({ page, context }) => {
  const id = await createAccount(page, named('E2E Lost bank'));
  let lost = 0;
  await page.route('**/api/transactions', async (route) => {
    if (route.request().method() !== 'POST' || lost > 0) return route.fallback();
    lost += 1;
    await route.fetch();
    await route.abort('failed');
  });
  const posts = watchPosts(context);
  await page.goto('/transactions');
  await addExpense(page, named('E2E Lost bank'), '31', named('E2E LOST ANSWER'));
  // The server has it, the app doesn't know: it shows once either way.
  await expectToast(page, SAVED_HERE);
  expect(await recorded(page, id)).toHaveLength(1);
  await expect(row(page, named('E2E LOST ANSWER'))).toHaveCount(1);
  await expect(waitingMark(page, named('E2E LOST ANSWER'))).toBeVisible();
  // The replay finds the recorded entry (200, not 201).
  await expect.poll(() => posts, { timeout: 15_000 }).toEqual([200]);
  expect(lost).toBe(1);
  expect(await recorded(page, id)).toHaveLength(1);
  await expect(row(page, named('E2E LOST ANSWER'))).toHaveCount(1);
});

test('two tabs coming back online send each entry once', async ({ page, context }) => {
  const id = await createAccount(page, named('E2E Tabs bank'));
  const posts = watchPosts(context);
  const other = await context.newPage();
  await openWithCopy(page);
  await openWithCopy(other);

  await context.setOffline(true);
  await addExpense(page, named('E2E Tabs bank'), '11', named('E2E TAB ONE'));
  // The other tab shows it too, and adds its own.
  await expect(row(other, named('E2E TAB ONE'))).toHaveCount(1);
  await addExpense(other, named('E2E Tabs bank'), '12', named('E2E TAB TWO'));
  await expect(row(page, named('E2E TAB TWO'))).toHaveCount(1);

  await context.setOffline(false);
  await expect.poll(async () => (await recorded(page, id)).length).toBe(2);
  // A second sender would show up as a 200 for a known id.
  await page.waitForLoadState('networkidle');
  await other.waitForLoadState('networkidle');
  expect(posts).toEqual([201, 201]);
  for (const p of [page, other]) {
    await expect(row(p, named('E2E TAB ONE'))).toHaveCount(1);
    await expect(row(p, named('E2E TAB TWO'))).toHaveCount(1);
  }
  await page.goto('/accounts');
  await expect(accountRow(page, named('E2E Tabs bank'))).toContainText('₹977');
});

test('in airplane mode: 2 waiting, marked and counted; back online they are sent by themselves', async ({
  page,
  context,
}) => {
  const bank = named('E2E Plane bank');
  const id = await createAccount(page, bank);
  await openWithCopy(page);
  const main = page.getByRole('navigation', { name: 'Main' });
  await main.getByRole('link', { name: 'Home' }).click();
  const spent = await homeSpent(page);
  await expect(banner(page)).toBeHidden();

  await context.setOffline(true);
  await expect(banner(page)).toHaveText(/^Offline · updated /);
  await addExpense(page, bank, '120', named('E2E PLANE ONE'));
  await expectToast(page, SAVED_HERE);
  await expect(banner(page)).toHaveText('Offline · 1 waiting');
  await addExpense(page, bank, '80', named('E2E PLANE TWO'));
  await expect(banner(page)).toHaveText('Offline · 2 waiting');
  await expect.poll(() => homeSpent(page)).toBe(spent + 200);
  await main.getByRole('link', { name: 'Transactions' }).click();
  await expect(waitingMark(page, named('E2E PLANE ONE'))).toBeVisible();
  await expect(waitingMark(page, named('E2E PLANE TWO'))).toBeVisible();

  // More: the same in its row, which opens the sheet; a backup says what it leaves out.
  await main.getByRole('link', { name: 'More' }).click();
  const syncRow = page.getByRole('button', { name: /^Sync now/ });
  await expect(syncRow).toContainText('Offline · 2 waiting');
  await syncRow.click();
  const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
  await expect(sheet.getByTestId('sync-waiting').getByTestId('sync-entry')).toHaveCount(2);
  await expect(sheet).toContainText('while the app is open');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await main.getByRole('link', { name: 'Transactions' }).click();

  await context.setOffline(false);
  await expectToast(page, 'Synced · 2 entries');
  await expect(banner(page)).toBeHidden();
  for (const name of ['E2E PLANE ONE', 'E2E PLANE TWO']) {
    await expect(row(page, named(name))).toHaveCount(1);
    await expect(waitingMark(page, named(name))).toHaveCount(0);
  }
  expect((await recorded(page, id)).map((t) => t.amount).sort()).toEqual([120_00, 80_00]);
});

test('online, a save looks as it always did: Added, no banner, no mark', async ({ page }) => {
  const bank = named('E2E Online bank');
  await createAccount(page, bank);
  await page.goto('/transactions');
  // Every banner or mark that shows, however briefly.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    new MutationObserver(() => {
      for (const id of ['sync-status', 'txn-waiting', 'txn-rejected']) {
        if (document.querySelector(`[data-testid="${id}"]`) && !seen.includes(id)) seen.push(id);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await addExpense(page, bank, '15', named('E2E ONLINE'));
  await expectToast(page, 'Added');
  await expect(row(page, named('E2E ONLINE'))).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
});

test('an entry edited, then deleted, while it waits is never sent', async ({ page, context }) => {
  const bank = named('E2E Undone bank');
  const id = await createAccount(page, bank);
  await openWithCopy(page);
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) writes.push(r.method());
  });

  await context.setOffline(true);
  await addExpense(page, bank, '60', named('E2E FIRST'));
  // Edited from the sheet.
  await (
    await openSync(page)
  )
    .getByRole('button', { name: /E2E FIRST/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Edit expense' })).toBeVisible();
  await openDetails(page);
  await page.getByLabel('Merchant').fill(named('E2E SECOND'));
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(row(page, named('E2E SECOND'))).toHaveCount(1);
  await expect(row(page, named('E2E FIRST'))).toHaveCount(0);
  await expect(banner(page)).toHaveText('Offline · 1 waiting');
  // Discarded from the sheet, which asks first.
  const sheet = await openSync(page);
  await sheet.getByRole('button', { name: /^Discard ₹60 · E2E SECOND/ }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('It was never recorded.');
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(sheet).toContainText('Nothing is waiting on this device.');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(row(page, named('E2E SECOND'))).toHaveCount(0);

  await context.setOffline(false);
  await expect(banner(page)).toBeHidden();
  await page.waitForLoadState('networkidle');
  expect(writes).toEqual([]);
  expect(await recorded(page, id)).toEqual([]);
});

const LOCKED = /is locked\. Unlock it to change its transactions\./;

/**
 * Two entries made offline in a month that another device locks before they are sent. It lies long
 * before the other specs' accounts, so only this account needs a month-end balance to lock it.
 */
async function refusedPair(page: Page, context: BrowserContext, old: string, names: string[]) {
  const bank = named(`E2E Refused bank ${old}`);
  const id = await createAccount(page, bank, `${old}-01`);
  await openWithCopy(page);
  await context.setOffline(true);
  for (const [i, name] of names.entries()) {
    await addExpense(page, bank, String(31 + i), named(name), `${old}-10`);
  }
  const put = await page.request.put(`/api/months/${old}/snapshots`, {
    data: { balances: [{ accountId: id, balance: 1_000_00 }] },
  });
  expect(put.ok(), await put.text()).toBe(true);
  const lock = await page.request.post(`/api/months/${old}/lock`, { data: {} });
  expect(lock.ok(), await lock.text()).toBe(true);
  await context.setOffline(false);
  await expect(banner(page)).toContainText('2 entries need attention');
  return id;
}
/** Before any other spec's account (22 opens one in 2018), and further back on each repeat. */
const refusedMonth = (year: number) => `${year - 2 * test.info().repeatEachIndex}-03`;
async function unlock(page: Page, old: string) {
  const res = await page.request.post(`/api/months/${old}/unlock`, {
    data: { reason: 'E2E offline' },
  });
  expect(res.ok(), await res.text()).toBe(true);
}

test('refused, their month was locked meanwhile: Discard one, Edit the other', async ({
  page,
  context,
}) => {
  const old = refusedMonth(2011);
  const id = await refusedPair(page, context, old, ['E2E TO MOVE', 'E2E TO DROP']);
  try {
    const sheet = await openSync(page);
    await expect(syncEntry(sheet, named('E2E TO DROP'))).toContainText(LOCKED);
    await syncEntry(sheet, named('E2E TO DROP')).getByRole('button', { name: 'Discard' }).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText(`₹32 · ${named('E2E TO DROP')}`);
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(syncEntry(sheet, named('E2E TO DROP'))).toHaveCount(0);

    // Edit: the form says why, and stays editable although the month is locked.
    await syncEntry(sheet, named('E2E TO MOVE')).getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('entry-refused')).toContainText(LOCKED);
    await setDate(page, TODAY);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expectToast(page, SAVED);
    await expect(row(page, named('E2E TO MOVE'))).toHaveCount(1);
    await expect(row(page, named('E2E TO MOVE')).getByLabel(/Waiting|Not recorded/)).toHaveCount(0);
    await expect(banner(page)).toBeHidden();
    expect(await recorded(page, id)).toMatchObject([{ amount: 31_00, date: TODAY }]);
  } finally {
    await unlock(page, old);
  }
});

test('refused, then the month is unlocked: Retry sends it', async ({ page, context }) => {
  const old = refusedMonth(2010);
  const id = await refusedPair(page, context, old, ['E2E RETRY ONE', 'E2E RETRY TWO']);
  const sheet = await openSync(page);
  const one = syncEntry(sheet, named('E2E RETRY ONE'));
  try {
    // Still locked: it says so again and keeps the entry.
    await one.getByRole('button', { name: 'Retry' }).click();
    await expectToast(page, LOCKED);
    await expect(one).toContainText(LOCKED);
  } finally {
    await unlock(page, old);
  }
  await one.getByRole('button', { name: 'Retry' }).click();
  await expectToast(page, 'Synced · 1 entry');
  await expect(one).toHaveCount(0);
  await syncEntry(sheet, named('E2E RETRY TWO')).getByRole('button', { name: 'Retry' }).click();
  await expect(sheet).toContainText('Nothing is waiting on this device.');
  expect((await recorded(page, id)).map((t) => t.amount).sort()).toEqual([31_00, 32_00]);
});

test('an entry that another device recorded meanwhile is pointed out after the sync', async ({
  page,
  context,
}) => {
  const bank = named('E2E Twice bank');
  const id = await createAccount(page, bank);
  await openWithCopy(page);
  await context.setOffline(true);
  await addExpense(page, bank, '66', named('E2E TWICE HERE'));
  await createExpense(page, id, { amount: 66_00, merchant: named('E2E TWICE THERE') });
  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  await expectToast(page, '1 may already be recorded');
  await expect(row(page, named('E2E TWICE THERE'))).toHaveCount(1);
  await page.getByRole('button', { name: 'View' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit expense' })).toBeVisible();
  await openDetails(page);
  await expect(page.getByLabel('Merchant')).toHaveValue(named('E2E TWICE HERE'));
});

test('the banner coming and going leaves a scrolled page where it is', async ({
  page,
  context,
}) => {
  // As in Safari, which has no scroll anchoring.
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = ((...args: [string, string]) =>
      args[0] !== 'overflow-anchor' && supports(...args)) as typeof CSS.supports;
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.overflowAnchor = 'none';
      document.body.style.overflowAnchor = 'none';
    });
  });
  const id = await createAccount(page, named('E2E Scroll bank'));
  for (let i = 0; i < 14; i++) {
    await createExpense(page, id, { amount: 1_00 + i, merchant: named(`E2E SCROLL ${i}`) });
  }
  await openWithCopy(page);
  const target = row(page, named('E2E SCROLL 5'));
  await page.evaluate(() => window.scrollTo(0, 500));
  const y = async () => Math.round((await target.boundingBox())!.y);
  const before = await y();
  await context.setOffline(true);
  await expect(banner(page)).toHaveCount(1);
  expect(Math.abs((await y()) - before)).toBeLessThanOrEqual(1);
  await context.setOffline(false);
  await expect(banner(page)).toHaveCount(0);
  expect(Math.abs((await y()) - before)).toBeLessThanOrEqual(1);
});

test('a second device deletes a row: gone here after Sync now; an edit of it can be added as new', async ({
  page,
  context,
}) => {
  const bank = named('E2E Second bank');
  const id = await createAccount(page, bank);
  await createExpense(page, id, { amount: 21_00, merchant: named('E2E GONE') });
  await createExpense(page, id, { amount: 22_00, merchant: named('E2E EDITED HERE') });
  const idOf = async (merchant: string) =>
    (await recorded(page, id)).find((t) => t.merchant === merchant)!.id;
  const gone = await idOf(named('E2E GONE'));
  const edited = await idOf(named('E2E EDITED HERE'));
  await openWithCopy(page);
  await expect(row(page, named('E2E GONE'))).toHaveCount(1);

  // `request` is the other device: it has its own cookies and cache.
  expect((await page.request.delete(`/api/transactions/${gone}`)).ok()).toBe(true);
  const main = page.getByRole('navigation', { name: 'Main' });
  await main.getByRole('link', { name: 'More' }).click();
  await page.getByRole('button', { name: /^Sync now/ }).click();
  await main.getByRole('link', { name: 'Transactions' }).click();
  await expect(row(page, named('E2E GONE'))).toHaveCount(0);

  await context.setOffline(true);
  await row(page, named('E2E EDITED HERE')).click();
  await page.getByLabel('Amount', { exact: true }).fill('23');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expectToast(page, SAVED_HERE);
  await expect(waitingMark(page, named('E2E EDITED HERE'))).toBeVisible();
  expect((await page.request.delete(`/api/transactions/${edited}`)).ok()).toBe(true);
  await context.setOffline(false);

  await expect(banner(page)).toContainText('1 entry needs attention');
  await expect(row(page, named('E2E EDITED HERE')).getByLabel('Not recorded')).toBeVisible();
  const sheet = await openSync(page);
  await expect(syncEntry(sheet, named('E2E EDITED HERE'))).toContainText(
    'Deleted on another device',
  );
  await sheet.getByRole('button', { name: 'Add as new' }).click();
  await expectToast(page, 'Synced · 1 entry');
  const [added, ...others] = await recorded(page, id);
  expect(others).toEqual([]);
  expect(added).toMatchObject({ amount: 23_00, merchant: named('E2E EDITED HERE') });
  expect(added!.id).not.toBe(edited);
});

test('an expired login keeps the entry; it is sent after logging in again', async ({
  page,
  context,
}) => {
  const bank = named('E2E Login bank');
  const id = await createAccount(page, bank);
  await openWithCopy(page);
  await context.route('**/api/**', (route) => route.fulfill({ status: 401, body: '' }));
  await addExpense(page, bank, '44', named('E2E LOGGED OUT'));
  await expectToast(page, 'Saved on this device · sends after you log in again');
  const expired = page.getByTestId('session-expired');
  await expect(expired).toContainText('1 entry saved on this device is sent after that.');
  await expect(waitingMark(page, named('E2E LOGGED OUT'))).toBeVisible();
  expect(await recorded(page, id)).toEqual([]);

  await context.unroute('**/api/**');
  await expired.getByRole('button', { name: 'Log in again' }).click();
  await expectToast(page, 'Synced · 1 entry');
  await expect(expired).toBeHidden();
  expect(await recorded(page, id)).toMatchObject([{ amount: 44_00 }]);
});

test('a sync that lands during an edit keeps what is typed', async ({ page, context }) => {
  const bank = named('E2E Typing bank');
  const id = await createAccount(page, bank);
  await openWithCopy(page);
  await context.setOffline(true);
  await addExpense(page, bank, '70', named('E2E TYPING'));
  await row(page, named('E2E TYPING')).click();
  await openDetails(page);
  await page.getByLabel('Note').fill('typed while it was sent');

  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  await page.waitForLoadState('networkidle');
  await expect(page.getByLabel('Note')).toHaveValue('typed while it was sent');
  const patch = page.waitForRequest((r) => r.method() === 'PATCH');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await patch).postDataJSON()).toEqual({ note: 'typed while it was sent' });
  await expectToast(page, SAVED);
  expect(await recorded(page, id)).toMatchObject([
    { amount: 70_00, merchant: named('E2E TYPING'), note: 'typed while it was sent' },
  ]);
});

test('the first launch without a connection says to connect once', async ({ page, context }) => {
  // The app's files load, its data doesn't: as an installed app opened for the first time offline.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
  });
  await context.route('**/api/**', (route) => route.abort('internetdisconnected'));
  await page.goto('/add');
  await expect(page.getByText('Connect once to load your accounts')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading' })).toBeHidden();
  await context.unroute('**/api/**');
});

test.describe('on the Mac', () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

  test('a sync keeps what is typed in the pane; the table marks what waits; ⌘K syncs', async ({
    page,
    context,
  }) => {
    const bank = named('E2E Desk bank');
    const id = await createAccount(page, bank);
    await openWithCopy(page);
    // ⌘K's code loads the first time it opens (a build has it in the service worker).
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('combobox', { name: 'Go to' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('combobox', { name: 'Go to' })).toBeHidden();
    await context.setOffline(true);
    await page.keyboard.press('n');
    await page.getByLabel('Amount', { exact: true }).fill('90');
    await selectAccount(page, 'Account', bank);
    await pickCategory(page, 'Food');
    await openDetails(page);
    await page.getByRole('textbox', { name: 'Merchant', exact: true }).fill(named('E2E DESK'));
    await page.getByRole('button', { name: 'Add expense' }).click();
    await expectToast(page, SAVED_HERE);
    await expect(waitingMark(page, named('E2E DESK'))).toBeVisible();

    // ⌘K offline: the sheet, as a dialog.
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox', { name: 'Go to' }).fill('refresh');
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
    await expect(syncEntry(sheet, named('E2E DESK'))).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await row(page, named('E2E DESK')).click();
    const pane = page.getByTestId('transaction-pane');
    await openDetails(pane);
    await pane.getByLabel('Note').fill('typed in the pane');
    await context.setOffline(false);
    await expectToast(page, 'Synced · 1 entry');
    await page.waitForLoadState('networkidle');
    await expect(pane.getByLabel('Note')).toHaveValue('typed in the pane');
    await pane.getByRole('button', { name: 'Save changes' }).click();
    await expectToast(page, SAVED);
    expect(await recorded(page, id)).toMatchObject([{ amount: 90_00, note: 'typed in the pane' }]);
  });
});
