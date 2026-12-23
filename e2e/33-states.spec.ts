/**
 * Phase U16 (UX_PLAN U16.3): every data page has its error, empty and loading states. A page
 * whose main request fails shows the error with **Retry**, and Retry brings the page back; an
 * empty list says so in one sentence with one action; a slow request shows a skeleton first;
 * offline, a page never loaded on this device says why it waits. Each test runs in a fresh
 * browser context (no persisted cache), so the page can't fall back on cached data.
 * Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const FAILURE = { error: { code: 'internal', message: 'E2E failure' } };

/** Each data page and the request its content comes from. */
const PAGES: { path: string; api: string; heading: string }[] = [
  { path: '/', api: '**/api/spending?**', heading: 'Home' },
  { path: '/transactions', api: '**/api/transactions?**', heading: 'Transactions' },
  { path: '/inbox', api: '**/api/inbox', heading: 'Inbox' },
  { path: '/net-worth', api: '**/api/months**', heading: 'Net worth' },
  { path: '/accounts', api: '**/api/accounts', heading: 'Accounts' },
  { path: '/investments', api: '**/api/portfolio**', heading: 'Investments' },
  { path: '/budgets', api: '**/api/category-limits?**', heading: 'Budgets' },
  { path: '/stats', api: '**/api/reports?**', heading: 'Stats' },
  { path: '/months', api: '**/api/months', heading: 'Month close' },
  { path: '/more/categories', api: '**/api/categories', heading: 'Categories' },
  { path: '/more/system', api: '**/api/jobs**', heading: 'System status' },
];

// Pages such as Net worth show their first-run state without any account: make sure there is one
// (the earlier specs leave several; run alone, this adds one).
test.beforeAll(async ({ request }) => {
  const accounts = (await (await request.get('/api/accounts')).json()) as unknown[];
  if (accounts.length > 0) return;
  const d = new Date();
  const res = await request.post('/api/accounts', {
    data: {
      name: 'E2E States bank',
      type: 'bank',
      currency: 'INR',
      openingBalance: 1_000_00,
      openingDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`,
    },
  });
  expect(res.ok()).toBe(true);
});

function errors(page: Page) {
  return page.getByRole('alert').filter({ hasText: 'E2E failure' });
}

for (const p of PAGES) {
  test(`${p.path}: a failed load shows the error with Retry, and Retry brings it back`, async ({
    page,
  }) => {
    await page.route(p.api, (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 500, json: FAILURE })
        : route.fallback(),
    );
    await page.goto(p.path);
    await expect(page.getByRole('heading', { name: p.heading, exact: true }).first()).toBeVisible();
    // The query retries once on a server error before the page shows it.
    await expect(errors(page).first()).toBeVisible({ timeout: 10_000 });
    await expect(errors(page).first().getByRole('button', { name: 'Retry' })).toBeVisible();

    await page.unroute(p.api);
    // A page may show more than one failed part (Stats' cards): Retry each.
    while ((await errors(page).count()) > 0) {
      await errors(page).first().getByRole('button', { name: 'Retry' }).click();
      await expect(errors(page))
        .toHaveCount(0, { timeout: 5_000 })
        .catch(() => undefined);
    }
    await expect(errors(page)).toHaveCount(0);
    await expect(page.getByText('E2E failure')).toHaveCount(0);
  });
}

test('an empty month on Transactions says so, with Add a transaction', async ({ page }) => {
  await page.route('**/api/transactions?**', (route) => route.fulfill({ json: [] }));
  await page.goto('/transactions');
  await expect(page.getByText('No transactions this month')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add a transaction' })).toBeVisible();
});

test('an empty Inbox says All caught up, with Paste messages', async ({ page }) => {
  await page.route('**/api/inbox', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, messages: [] } });
  });
  await page.goto('/inbox');
  await expect(page.getByText('All caught up')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Paste messages' })).toBeVisible();
});

test('a slow load shows a skeleton first, then the page', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/transactions?**', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/transactions');
  const skeleton = page.getByRole('status', { name: 'Loading' });
  await expect(skeleton).toBeVisible();
  await expect(skeleton.locator('.animate-pulse').first()).toBeVisible();
  release();
  await expect(skeleton).toBeHidden();
  await expect(
    page.getByTestId('day-header').first().or(page.getByText('No transactions this month')),
  ).toBeVisible();
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('offline, a page never loaded says it waits for the connection', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    try {
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Transactions' })
        .click();
      // A month older than the three kept for offline use.
      for (let i = 0; i < 3; i++)
        await page.getByRole('button', { name: 'Previous month' }).click();
      await expect(page.getByTestId('sync-status')).toHaveText(
        'Offline · this page loads when you’re back online',
      );
      await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
    await expect(page.getByTestId('sync-status')).toBeHidden();
    await expect(page.getByRole('status', { name: 'Loading' })).toBeHidden();
  });
});
