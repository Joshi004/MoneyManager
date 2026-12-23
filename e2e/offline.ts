/**
 * What the offline specs share (Phase 13, SPEC §7.4): opening the app with its offline copy, adding
 * an entry, the banner, the sync sheet and the outbox on the device.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { openDetails, pickCategory, selectAccount, setDate } from './helpers';

export interface Stored {
  id: string;
  amount: number;
  merchant: string | null;
  note: string | null;
  date: string;
}

/** What the server has recorded for an account. */
export async function recorded(page: Page, accountId: string): Promise<Stored[]> {
  const res = await page.request.get(`/api/transactions?accountId=${accountId}`);
  return (await res.json()) as Stored[];
}

/** Open the app and wait until it has its offline copy (fetched a few seconds after the start). */
export async function openWithCopy(page: Page) {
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

export const row = (page: Page, text: string) =>
  page.getByTestId('txn-row').filter({ hasText: text });

export async function addExpense(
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

export const banner = (page: Page) => page.getByTestId('sync-status');
export const waitingMark = (page: Page, text: string) =>
  row(page, text).getByLabel('Waiting to sync');
export const SAVED_HERE = 'Saved on this device · sends when connected';

/** Open the sync sheet from the banner. */
export async function openSync(page: Page): Promise<Locator> {
  await banner(page).getByRole('button').first().click();
  const sheet = page.getByRole('dialog', { name: 'Sync', exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}
export const syncEntry = (sheet: Locator, text: string) =>
  sheet.getByTestId('sync-entry').filter({ hasText: text });

/** The outbox on the device (apps/web/src/data/outbox.ts): each entry's state and last failure. */
export async function outbox(page: Page): Promise<{ state: string; error: string | null }[]> {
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
