/**
 * Offline entry (Phase 13, SPEC §7.4 v0.53): an entry made without a connection is kept on the
 * device, counts in lists and balances at once, and ends as exactly one record: after a restart,
 * a lost answer, or with two tabs open. Sets up its own accounts through the API, so it also runs
 * on its own. Synthetic data only (R10).
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { accountRow, openDetails, pickCategory, selectAccount } from './helpers';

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
}

async function createAccount(page: Page, name: string): Promise<string> {
  const res = await page.request.post('/api/accounts', {
    data: {
      name,
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_000_00,
      openingDate: `${month(-1)}-01`,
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
  await page.goto('/transactions');
  await copy;
}

const row = (page: Page, text: string) => page.getByTestId('txn-row').filter({ hasText: text });

async function addExpense(page: Page, account: string, amount: string, merchant: string) {
  await page.getByRole('link', { name: 'Add transaction' }).click();
  await page.getByLabel('Amount', { exact: true }).fill(amount);
  await selectAccount(page, 'Account', account);
  await pickCategory(page, 'Food');
  await openDetails(page);
  await page.getByLabel('Merchant').fill(merchant);
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByLabel('Amount', { exact: true })).toBeHidden();
}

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
  expect(await recorded(page, id)).toHaveLength(1);
  await expect(row(page, named('E2E LOST ANSWER'))).toHaveCount(1);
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
