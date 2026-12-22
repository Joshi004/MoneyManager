/** The same app at iPhone size: the tab bar and add button (D1), Wealth, More, an account sheet. */
import { expect, test } from '@playwright/test';
import { expectToast, homeSpending, homeSpent, pickCategory } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('the tab bar has five tabs; the sidebar is hidden', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toBeVisible();
  await expect(page.locator('aside')).toBeHidden();
  await expect(nav.getByRole('link')).toHaveText([
    'Home',
    'Transactions',
    'Inbox',
    'Wealth',
    'More',
  ]);

  await nav.getByRole('link', { name: 'Transactions' }).click();
  await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
  await nav.getByRole('link', { name: 'Inbox' }).click();
  await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});

test('Wealth: Net worth, Accounts and Investments by its segments; the tab reopens the last one', async ({
  page,
}) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Wealth' }).click();
  await expect(page).toHaveURL(/\/net-worth$/);
  await expect(page.getByRole('heading', { name: 'Net worth', exact: true })).toBeVisible();
  await expect(page.getByTestId('net-worth-total')).toBeVisible();

  const segments = page.getByRole('radiogroup', { name: 'Wealth' });
  await segments.getByRole('radio', { name: 'Accounts' }).click();
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  await segments.getByRole('radio', { name: 'Investments' }).click();
  await expect(page.getByRole('heading', { name: 'Investments', exact: true })).toBeVisible();

  await nav.getByRole('link', { name: 'Home' }).click();
  await nav.getByRole('link', { name: 'Wealth' }).click();
  await expect(page).toHaveURL(/\/investments$/);
});

test('More lists Planning, Setup and Data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
  for (const [group, items] of [
    ['Planning', ['Budgets', 'Stats', 'Month close']],
    ['Setup', ['Categories', 'Settings']],
    ['Data', ['Backup & export', 'System status', 'Refresh']],
  ] as const) {
    const section = page.getByRole('region', { name: group });
    for (const item of items) await expect(section.getByText(item, { exact: true })).toBeVisible();
  }
  // Accounts and Investments moved to the Wealth tab.
  await expect(page.getByRole('link', { name: /^Accounts/ })).toHaveCount(0);
  await page.getByRole('link', { name: /^Stats/ }).click();
  await expect(page.getByRole('heading', { name: 'Stats', exact: true })).toBeVisible();
});

test('add an expense with the add button on a phone', async ({ page }) => {
  await page.goto('/');
  const before = await homeSpent(page);

  // The add button sits beside the tab bar, not in it (D1).
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Add transaction' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Add transaction' }).click();
  // The keypad types the amount (UX_PLAN U7): the iPhone's own keyboard stays down.
  await expect(page.getByLabel('Amount')).toHaveAttribute('inputmode', 'none');
  await expect(page.getByRole('group', { name: 'Keypad' })).toBeVisible();
  // Not on the form itself.
  await expect(page.getByRole('link', { name: 'Add transaction' })).toHaveCount(0);
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: '0', exact: true }).click();
  await page.getByRole('button', { name: '0', exact: true }).click();
  await expect(page.getByLabel('Amount')).toHaveValue('100');
  await pickCategory(page, 'Groceries');
  const save = page.getByRole('button', { name: 'Add expense' });
  await expect(save).toBeInViewport();
  await save.click();
  await expectToast(page, 'Added');
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(homeSpending(page)).toHaveText(`₹${(before + 100).toLocaleString('en-US')}`);
});

test('the account form opens and works on a phone', async ({ page }) => {
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Name').fill('Paytm');
  await dialog.getByLabel('Type').selectOption({ label: 'Wallet' });
  await dialog.getByLabel('Opening balance').fill('250');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expectToast(page, 'Paytm added');
  await expect(
    page.getByRole('button').filter({ has: page.getByText('Paytm', { exact: true }) }),
  ).toContainText('₹250');
});
