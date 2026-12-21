/**
 * UX_PLAN U4: the app shell. Renamed pages and their redirects, the desktop sidebar, and on
 * the phone the tab bar's scroll memory, re-tap and hiding under a sheet.
 */
import { expect, test, type Page } from '@playwright/test';

test.describe('renamed pages', () => {
  test('/reports opens Stats, keeping the query', async ({ page }) => {
    await page.goto('/reports?period=custom&from=2019-01&to=2019-06');
    await expect(page).toHaveURL(/\/stats\?period=custom&from=2019-01&to=2019-06$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  });

  test('/portfolio… opens Investments…, keeping the path and the hash', async ({ page }) => {
    await page.goto('/portfolio');
    await expect(page).toHaveURL(/\/investments$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Investments' })).toBeVisible();

    // The Kite check returns with its figures in the hash.
    await page.goto('/portfolio/kite#error=Test');
    await expect(page).toHaveURL(/\/investments\/kite#error=Test$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Kite check' })).toBeVisible();
  });
});

test('the desktop sidebar groups the pages; Wealth has no segments there', async ({ page }) => {
  await page.goto('/');
  const sidebar = page.getByRole('navigation', { name: 'Main' });
  await expect(page.locator('aside')).toBeVisible();
  for (const group of ['Wealth', 'Planning', 'Setup']) {
    await expect(sidebar.getByRole('heading', { name: group })).toBeVisible();
  }
  await sidebar.getByRole('link', { name: 'Net worth' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Net worth' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Net worth' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('radiogroup', { name: 'Wealth' })).toHaveCount(0);

  await page.locator('aside').getByRole('link', { name: 'New transaction' }).click();
  await expect(page).toHaveURL(/\/add$/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

  test('each tab keeps its scroll position; tapping the current tab scrolls it to the top', async ({
    page,
  }) => {
    // A month long enough to scroll: 40 expenses on their own account.
    const account = await page.request.post('/api/accounts', {
      data: {
        name: 'Shell Scroll',
        type: 'bank',
        currency: 'INR',
        openingDate: '2018-01-01',
        openingBalance: 0,
      },
    });
    expect(account.status()).toBe(201);
    const accountId = ((await account.json()) as { id: string }).id;
    const categories = (await (await page.request.get('/api/categories')).json()) as Array<{
      id: string;
      name: string;
    }>;
    const categoryId = categories.find((c) => c.name === 'Groceries')!.id;
    for (let i = 1; i <= 40; i++) {
      const res = await page.request.post('/api/transactions', {
        data: {
          type: 'expense',
          accountId,
          categoryId,
          amount: i * 100,
          date: `2018-02-${String((i % 28) + 1).padStart(2, '0')}`,
          merchant: `Shop ${i}`,
        },
      });
      expect(res.status()).toBe(201);
    }

    const nav = page.getByRole('navigation', { name: 'Main' });
    await page.goto('/transactions?month=2018-02');
    await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBeGreaterThan(1500);
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect.poll(() => scrollY(page)).toBe(500);

    await nav.getByRole('link', { name: 'Home' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

    // Back to the same list, where it was.
    await nav.getByRole('link', { name: 'Transactions' }).click();
    await expect(page).toHaveURL(/\/transactions\?month=2018-02$/);
    await expect.poll(() => scrollY(page)).toBe(500);

    // Tapping it again scrolls to the top.
    await nav.getByRole('link', { name: 'Transactions' }).click();
    await expect.poll(() => scrollY(page)).toBe(0);
    await expect(page).toHaveURL(/\/transactions\?month=2018-02$/);
  });

  test('tapping the current tab on a page inside it goes back to the tab', async ({ page }) => {
    await page.goto('/more');
    await page.getByRole('link', { name: /^System status/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'System status' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'More' })
      .click();
    await expect(page).toHaveURL(/\/more$/);
  });

  test('the tab bar and the add button step aside while a sheet is open', async ({ page }) => {
    await page.goto('/accounts');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const add = page.getByRole('link', { name: 'Add transaction' });
    await expect(nav).toBeVisible();
    await expect(add).toBeVisible();

    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(nav).toBeHidden();
    await expect(add).toBeHidden();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(nav).toBeVisible();
  });
});
