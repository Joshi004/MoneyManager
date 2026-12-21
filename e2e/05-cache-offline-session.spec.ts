/**
 * Phase 2 behaviour in the browser: data freshness and refresh, the on-device cache, the
 * offline message when saving, and "Session expired — Log in again".
 * (Local dev has no Cloudflare Access; an expired login is simulated with 401 responses.)
 */
import { expect, type Page, test } from '@playwright/test';
import { accountRow, addAccount, expectToast } from './helpers';

/** The persisted query cache in IndexedDB (apps/web/src/data/persist.ts), as text. */
async function persistedCache(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('money-manager');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('query-cache')) return resolve('');
          const get = db
            .transaction('query-cache', 'readonly')
            .objectStore('query-cache')
            .get('money-manager-queries');
          get.onsuccess = () => resolve(typeof get.result === 'string' ? get.result : '');
          get.onerror = () => reject(get.error);
        };
      }),
  );
}

test('no banner while all is well; More shows how fresh the data is and refreshes it', async ({
  page,
}) => {
  await page.goto('/more');
  await expect(page.getByTestId('sync-status')).toBeHidden();
  const refresh = page.getByRole('button', { name: 'Refresh' });
  await expect(refresh).toContainText(/Updated just now/);

  const refetch = page.waitForRequest((r) => r.url().includes('/api/'));
  await refresh.click();
  await refetch;
  await expect(refresh).toContainText(/Updated just now/);
});

test('a refresh that fails shows "Couldn\'t refresh" with Retry', async ({ page }) => {
  await page.goto('/more');
  await expect(page.getByRole('button', { name: 'Refresh' })).toContainText(/Updated/);

  await page.route('**/api/**', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Down' } }),
    }),
  );
  await page.getByRole('button', { name: 'Refresh' }).click();
  const banner = page.getByTestId('sync-status');
  await expect(banner).toContainText("Couldn't refresh");
  // The data already on screen stays.
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();

  await page.unroute('**/api/**');
  await banner.getByRole('button', { name: 'Retry' }).click();
  await expect(banner).toBeHidden();
});

test('cached data shows on reopening, even when the server is unreachable', async ({ page }) => {
  await addAccount(page, { name: 'Cached Wallet', type: 'Wallet', currency: 'INR', opening: '75' });
  await page.goto('/accounts');
  await expect(accountRow(page, 'Cached Wallet')).toBeVisible();
  // The cache is written to IndexedDB about once a second.
  await expect.poll(() => persistedCache(page)).toContain('Cached Wallet');

  await page.route('**/api/**', (route) => route.abort('failed'));
  await page.reload();
  await expect(accountRow(page, 'Cached Wallet')).toContainText('₹75');
  await page.unroute('**/api/**');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('reading works offline; saving says "You\'re offline"', async ({ page, context }) => {
    await page.goto('/');
    // Everything loaded once, so the screens below open from the cache.
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('sync-status')).toBeHidden();

    await context.setOffline(true);
    try {
      // Cached screens still open (client-side navigation; no server needed).
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Transactions' })
        .click();
      await expect(page.getByRole('heading', { name: 'Transactions', exact: true })).toBeVisible();
      await expect(page.getByTestId('sync-status')).toHaveText(/^Offline/);

      await page.getByRole('link', { name: 'Add transaction' }).click();
      await page.getByLabel('Amount').fill('42');
      await page.getByRole('button', { name: 'Groceries', exact: true }).click();
      await page.getByRole('button', { name: 'Add expense' }).click();
      await expectToast(page, "You're offline — try again when connected");
      // Still on the form, nothing lost.
      await expect(page.getByLabel('Amount')).toHaveValue('42');
    } finally {
      await context.setOffline(false);
    }
  });
});

test('an expired login shows "Log in again", which reloads the app', async ({ page }) => {
  await page.goto('/more');
  await expect(page.getByRole('button', { name: 'Refresh' })).toContainText(/Updated/);
  await expect(page.getByTestId('session-expired')).toBeHidden();

  // Cloudflare Access answers 401 once its session has ended.
  await page.route('**/api/**', (route) => route.fulfill({ status: 401, body: '' }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  const banner = page.getByTestId('session-expired');
  await expect(banner).toContainText('Session expired');
  // The data already on screen stays visible behind the banner, which is the only one.
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
  await expect(page.getByTestId('sync-status')).toBeHidden();

  await page.unroute('**/api/**');
  await banner.getByRole('button', { name: 'Log in again' }).click();
  // Reloads through the network (`?relogin=`), then tidies the address.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('session-expired')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});
