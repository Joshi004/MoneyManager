/**
 * Budgets (UX_PLAN U5): limits carried forward or for one month, a limit in another currency,
 * Due at once, removing a limit, editing in place on the desktop, the sheet on a phone, and past
 * months read-only. Months come from the real clock; the E2E rate is 1 USD = ₹85.5.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectToast } from './helpers';

function monthOffset(n: number): string {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}

function label(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

const THIS = monthOffset(0);
const NEXT = monthOffset(1);
const AFTER = monthOffset(2);
const LAST = monthOffset(-1);

function row(page: Page, category: string) {
  return page.locator(`[data-testid="budget-row"][data-category="${category}"]`);
}

async function open(page: Page, month: string) {
  await page.goto(month === THIS ? '/budgets' : `/budgets?month=${month}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeVisible();
  await expect(row(page, 'Food')).toBeVisible();
}

async function edit(page: Page, category: string) {
  await row(page, category)
    .getByRole('button', { name: `Edit ${category}` })
    .click();
  const sheet = page.getByRole('dialog', { name: category });
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * Type an amount into a `MoneyInput`. Focus first: the field drops its grouping on focus, and
 * `fill` racing that re-render would append to the old digits instead of replacing them.
 */
async function typeAmount(field: Locator, text: string) {
  await field.click();
  await field.fill(text);
}

function limitField(page: Page, category: string) {
  return page.getByRole('textbox', { name: `Limit for ${category}` });
}

test('a limit from this month carries to the next month', async ({ page }) => {
  await open(page, THIS);
  await expect(page.getByTestId('budget-summary')).toContainText('No limits in this month');

  const sheet = await edit(page, 'Food');
  await typeAmount(sheet.getByLabel('Limit', { exact: true }), '10000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Limit saved');
  await expect(sheet).toBeHidden();
  await expect(limitField(page, 'Food')).toHaveValue('10,000');
  await expect(page.getByTestId('budget-summary')).toContainText('spent of ₹10,000');

  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page).toHaveURL(new RegExp(`month=${NEXT}`));
  await expect(limitField(page, 'Food')).toHaveValue('10,000');
});

test('only this month leaves the next month alone', async ({ page }) => {
  await open(page, THIS);
  const sheet = await edit(page, 'Food');
  await expect(sheet.getByLabel('Limit', { exact: true })).toHaveValue('10,000');
  await typeAmount(sheet.getByLabel('Limit', { exact: true }), '15000');
  await sheet.getByRole('radio', { name: 'Only this month' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Limit saved');
  await expect(limitField(page, 'Food')).toHaveValue('15,000');

  await open(page, NEXT);
  await expect(limitField(page, 'Food')).toHaveValue('10,000');
  const next = await edit(page, 'Food');
  const history = next.getByRole('region', { name: 'History' });
  await expect(history.getByText(`From ${label(NEXT)}`)).toBeVisible();
  await expect(history.getByText(`From ${label(THIS)}`)).toBeVisible();
});

test('a USD limit shows both amounts', async ({ page }) => {
  await open(page, THIS);
  const sheet = await edit(page, 'Travel');
  await sheet.getByRole('button', { name: 'Currency: INR' }).click();
  const picker = page.getByRole('dialog', { name: 'Currency' });
  await picker.getByRole('button', { name: /^USD/ }).first().click();
  await expect(picker).toBeHidden();
  await typeAmount(sheet.getByLabel('Limit', { exact: true }), '100');
  await expect(sheet.getByTestId('limit-rate')).toContainText('≈ ₹8,550 at 1 USD = 85.5 INR');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Limit saved');

  await expect(limitField(page, 'Travel')).toHaveValue('100');
  await expect(row(page, 'Travel')).toContainText('· ₹8,550');
  // The next month keeps the same rupee amount: converted once, when saved.
  await open(page, NEXT);
  await expect(row(page, 'Travel')).toContainText('· ₹8,550');
});

test('Due at once expects the whole limit from the start of the month', async ({ page }) => {
  await open(page, THIS);
  const sheet = await edit(page, 'Rent');
  await typeAmount(sheet.getByLabel('Limit', { exact: true }), '50000');
  await sheet.getByLabel('Due at once').check();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Limit saved');

  const rent = row(page, 'Rent');
  await expect(rent.getByText('Due at once')).toBeVisible();
  await expect(rent.getByRole('meter', { name: 'Rent' })).toHaveAttribute(
    'aria-valuetext',
    /₹50,000 expected by today/,
  );
});

test('removing a limit from next month leaves this month alone', async ({ page }) => {
  await open(page, NEXT);
  const sheet = await edit(page, 'Food');
  await sheet.getByRole('button', { name: 'Remove limit' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Remove the limit for Food?' });
  await ask.getByRole('button', { name: 'Remove' }).click();
  await expectToast(page, 'Limit removed');
  await expect(limitField(page, 'Food')).toHaveValue('');
  await expect(row(page, 'Food').getByRole('meter')).toHaveCount(0);

  await open(page, AFTER);
  await expect(limitField(page, 'Food')).toHaveValue('');
  await open(page, THIS);
  await expect(limitField(page, 'Food')).toHaveValue('15,000');
});

test('the desktop edits a limit in place: Enter saves, Esc puts it back', async ({ page }) => {
  await open(page, THIS);
  const field = limitField(page, 'Groceries');
  await typeAmount(field, '8000');
  await field.press('Enter');
  await expectToast(page, 'Groceries: limit saved');
  await page.reload();
  await expect(limitField(page, 'Groceries')).toHaveValue('8,000');

  await typeAmount(limitField(page, 'Groceries'), '9999');
  await limitField(page, 'Groceries').press('Escape');
  await expect(limitField(page, 'Groceries')).toHaveValue('8,000');
});

test('a past month is read-only', async ({ page }) => {
  await open(page, LAST);
  await expect(limitField(page, 'Food')).toBeDisabled();
  const sheet = await edit(page, 'Food');
  await expect(sheet.getByTestId('limit-readonly')).toHaveText('No limit');
  await expect(sheet.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('More opens Budgets; a category opens a sheet that Back closes', async ({ page }) => {
    await page.goto('/more');
    await page.getByRole('link', { name: /^Budgets/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeVisible();
    const limits = page.getByRole('region', { name: 'Limits' });
    await expect(limits.locator('[data-category="Food"]')).toContainText('/ ₹15,000');

    await row(page, 'Food').getByRole('button').click();
    const sheet = page.getByRole('dialog', { name: 'Food' });
    await expect(sheet).toHaveAttribute('data-panel', 'sheet');
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/budgets$/);
  });
});
