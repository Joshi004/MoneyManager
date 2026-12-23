/**
 * Phase U3: the design foundation. Theme per device (D11); panels (a sheet on phones, a dialog
 * from 640 px) that Back closes and that ask before discarding changes. Session C adds icons and
 * logos.
 */
import { expect, test } from '@playwright/test';
import { addAccount, expectToast } from './helpers';

test.use({ colorScheme: 'light' });

test('Theme: Dark, Light and System apply at once and survive a reload', async ({ page }) => {
  const html = page.locator('html');
  await page.goto('/more/settings');
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await expect(theme.getByRole('radio', { name: /System/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(html).toHaveAttribute('data-theme', 'light');

  await theme.getByRole('radio', { name: /Dark/ }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // Set before the first paint by the inline script: no flash of the light theme.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  await theme.getByRole('radio', { name: /Light/ }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'light');

  // System follows the device, including changes while the app is open.
  await theme.getByRole('radio', { name: /System/ }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('Theme: the segmented control works with the arrow keys', async ({ page }) => {
  const html = page.locator('html');
  await page.goto('/more/settings');
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await theme.getByRole('radio', { name: 'System' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(theme.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  await expect(theme.getByRole('radio', { name: 'Light' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Home');
  await expect(theme.getByRole('radio', { name: 'System' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test.describe('panels on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true });

  test('a dialog is a sheet with a grabber, and Back closes it without leaving the page', async ({
    page,
  }) => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toHaveAttribute('data-panel', 'sheet');
    await expect(sheet.locator('[data-grabber]')).toBeAttached();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
  });

  test('closing with unsaved changes asks first: Keep editing, then Discard', async ({ page }) => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Name').fill('Half-typed');

    await page.keyboard.press('Escape');
    const ask = page.getByRole('alertdialog', { name: 'Discard changes?' });
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(ask).toBeHidden();
    await expect(sheet.getByLabel('Name')).toHaveValue('Half-typed');

    // Back asks too, and the sheet stays until the owner decides.
    await page.goBack();
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/accounts$/);

    // Discarded: the form starts empty next time, and closes without asking.
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet.getByLabel('Name')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  // The account form no longer holds a confirm (UX_PLAN U10): the transaction Edit sheet's
  // ⋯ menu → Delete transaction does.
  test('a confirm opened inside a sheet leaves the sheet open', async ({ page }) => {
    await addAccount(page, { name: 'Sheet Wallet', type: 'Wallet', currency: 'INR', opening: '0' });
    const accounts = (await (await page.request.get('/api/accounts')).json()) as Array<{
      id: string;
      name: string;
    }>;
    const categories = (await (await page.request.get('/api/categories')).json()) as Array<{
      id: string;
      name: string;
    }>;
    const res = await page.request.post('/api/transactions', {
      data: {
        date: new Date().toLocaleDateString('en-CA'),
        type: 'expense',
        accountId: accounts.find((a) => a.name === 'Sheet Wallet')!.id,
        amount: 12_00,
        categoryId: categories.find((c) => c.name === 'Food')!.id,
        merchant: 'E2E Sheet Cafe',
      },
    });
    expect(res.status()).toBe(201);

    await page.goto('/transactions?q=E2E%20Sheet%20Cafe');
    await page.getByRole('link').filter({ hasText: 'E2E Sheet Cafe' }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Edit expense' });
    await expect(sheet).toHaveAttribute('data-panel', 'sheet');
    await sheet.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete transaction' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test('on the desktop a dialog is centred, and Back closes it', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-panel', 'dialog');
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/more\/categories$/);
});

test('on the desktop the account form is a side panel, and Back closes it (U10.4)', async ({
  page,
}) => {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Add account' });
  await expect(panel).toHaveAttribute('data-panel', 'side');
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/accounts$/);
});

test('after adding an instrument, Back from its page returns to the list', async ({ page }) => {
  await page.goto('/investments');
  // The empty list offers a second one once it has loaded; the page's own comes first.
  await page.getByRole('button', { name: 'Add instrument' }).first().click();
  const instrumentDialog = page.getByRole('dialog', { name: 'Add instrument' });
  await page.getByLabel('Name').fill('Panel Test Ltd');
  await page.getByLabel('NSE symbol').fill('paneltest');
  await page.getByLabel('Sector', { exact: true }).selectOption('Power');
  await page.getByLabel('Held on (platform)').fill('Broker');
  await instrumentDialog.getByRole('button', { name: 'Add instrument' }).click();
  await expectToast(page, 'Panel Test Ltd added');
  await expect(page.getByRole('heading', { level: 1, name: 'Panel Test Ltd' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/investments$/);
  await expect(page.getByRole('dialog')).toBeHidden();
});
