/**
 * UX_PLAN U4: the app shell. Renamed pages and their redirects; the desktop sidebar, N, ⌘K and ?;
 * the tablet rail; on the phone the tab bar's scroll memory, re-tap, hiding under a sheet, and
 * the large title collapsing into the bar.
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
  // Budgets leads Planning: right after Investments, before Stats and Month close.
  const links = (await sidebar.getByRole('link').allTextContents()).map((t) => t.trim());
  const at = (name: string) => links.findIndex((t) => t.startsWith(name));
  expect([at('Investments') + 1, at('Budgets') + 1, at('Stats')]).toEqual([
    at('Budgets'),
    at('Stats'),
    at('Month close') - 1,
  ]);
  await sidebar.getByRole('link', { name: 'Budgets' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeVisible();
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

test.describe('desktop keys', () => {
  test('N opens Add, except while typing or with a dialog open', async ({ page }) => {
    await page.goto('/inbox/paste');
    const field = page.getByRole('textbox', { name: 'Bank messages' });
    await field.click();
    await page.keyboard.press('n');
    await expect(field).toHaveValue('n');
    await expect(page).toHaveURL(/\/inbox\/paste$/);

    await page.goto('/accounts');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.keyboard.press('n');
    await expect(page).toHaveURL(/\/add$/);
  });

  test('⌘K opens a page, an action, or a transaction search', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Go to' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('stats');
    await expect(palette.getByRole('option').first()).toHaveText(/Stats/);
    await page.keyboard.press('Enter');
    await expect(palette).toBeHidden();
    await expect(page).toHaveURL(/\/stats$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();

    // A page by a keyword: "limits" → Budgets.
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('limits');
    await expect(palette.getByRole('option').first()).toHaveText(/Budgets/);
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // An action by its words: "add inc" → Add income.
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('add inc');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/add\?type=income$/);
    // The form opens over Stats (UX_PLAN U7); Esc closes it and goes back.
    await expect(page.getByRole('dialog', { name: 'Add transaction' })).toBeVisible();
    // (Under a modal panel the page is hidden from the accessibility tree, not from view.)
    await expect(page.locator('main h1')).toHaveText('Stats');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/stats$/);

    // Anything else searches the transactions; the sidebar's Go to… opens it too.
    await page.locator('aside').getByRole('button', { name: /Go to/ }).click();
    await expect(palette).toBeVisible();
    await page.keyboard.type('swiggy');
    await palette.getByRole('option', { name: /Search transactions for “swiggy”/ }).click();
    await expect(page).toHaveURL(/\/transactions\?q=swiggy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();

    // ⌘K again closes it.
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette).toBeHidden();
  });

  test('? lists the keys', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await page.keyboard.press('Shift+?');
    const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(keys).toBeVisible();
    await expect(keys).toContainText('New transaction');
    await expect(keys).toContainText('Go to a page');
  });
});

test.describe('on a tablet', () => {
  test.use({ viewport: { width: 800, height: 900 } });

  test('an icon rail replaces the sidebar and the tab bar', async ({ page }) => {
    await page.goto('/');
    const rail = page.getByTestId('nav-rail');
    await expect(rail).toBeVisible();
    await expect(page.locator('aside')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(1);

    await rail.getByRole('link', { name: 'Wealth' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Net worth' })).toBeVisible();
    await expect(rail.getByRole('link', { name: 'Wealth' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Wealth's segments show on tablets.
    await expect(page.getByRole('radiogroup', { name: 'Wealth' })).toBeVisible();

    await rail.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('dialog', { name: 'Go to' })).toBeVisible();
    await page.keyboard.press('Escape');

    await rail.getByRole('link', { name: 'Add transaction' }).click();
    await expect(page).toHaveURL(/\/add$/);
  });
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

  test('the large title collapses into the bar as the page scrolls', async ({ page }) => {
    await page.goto('/transactions?month=2018-02');
    await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
    // One heading: the bar's small title is hidden from assistive tech.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const bar = page.getByTestId('compact-bar');
    await expect(bar).not.toHaveAttribute('data-collapsed');
    // Once the list has loaded (the scroll test above added it).
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBeGreaterThan(1500);
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(bar).toHaveAttribute('data-collapsed', 'true');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).not.toHaveAttribute('data-collapsed');
  });
});
