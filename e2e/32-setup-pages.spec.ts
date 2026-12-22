/**
 * Phase U15 (SPEC §6.2 v0.48): the setup pages. Categories: reorder in Edit mode with ↑/↓ (Add's
 * picker and Home follow the order), Cancel discards, this month's figures and the limit from a
 * category's sheet, name suggestions and the reserved "Other". Leaves the starter order as it
 * found it and archives what it adds. Synthetic data only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import { expectToast, showAllCategories } from './helpers';

test.describe.configure({ mode: 'serial' });

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * A row of the Categories page: its accessible name is the name, then this month's figures
 * ("Food ₹250 this month…", not "Food delivery").
 */
function categoryRow(page: Page, name: string) {
  return page
    .getByRole('button', { name: new RegExp(`^${name}(?!\\p{L}| [\\p{L}&])`, 'u') })
    .first();
}

async function top(page: Page, name: string): Promise<number> {
  const box = await categoryRow(page, name).boundingBox();
  expect(box, name).not.toBeNull();
  return box!.y;
}

/** Edit → the moves → Done → "Order saved". */
async function reorder(page: Page, moves: string[]) {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  for (const move of moves) await page.getByRole('button', { name: move, exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expectToast(page, 'Order saved');
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
}

async function categoryIds(page: Page): Promise<Map<string, string>> {
  const all = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
    parentId: string | null;
  }[];
  return new Map(all.filter((c) => c.parentId === null).map((c) => [c.name, c.id]));
}

/** This spec's own account (so it also runs on its own: Add needs an account). */
async function setupAccount(page: Page): Promise<string> {
  const accounts = (await (await page.request.get('/api/accounts')).json()) as {
    id: string;
    name: string;
  }[];
  const found = accounts.find((a) => a.name === 'E2E Setup bank');
  if (found) return found.id;
  const res = await page.request.post('/api/accounts', {
    data: {
      name: 'E2E Setup bank',
      type: 'bank',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${thisMonth()}-01`,
    },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

test('reorder with ↑/↓: Add and Home follow', async ({ page }) => {
  await setupAccount(page);
  await reorder(page, ['Move Groceries up']);
  await page.reload();
  expect(await top(page, 'Groceries')).toBeLessThan(await top(page, 'Food'));

  await page.goto('/add');
  await showAllCategories(page);
  const tiles = (
    await page
      .getByRole('group', { name: 'Category', exact: true })
      .getByRole('button')
      .allInnerTexts()
  ).map((t) => t.trim());
  expect(tiles.indexOf('Groceries')).toBeGreaterThanOrEqual(0);
  expect(tiles.indexOf('Groceries')).toBeLessThan(tiles.indexOf('Food'));

  // Home orders by status and amount; the category order breaks ties: two equal rows.
  const ids: string[] = [];
  for (const name of ['E2E Order A', 'E2E Order B']) {
    const res = await page.request.post('/api/categories', { data: { name, kind: 'expense' } });
    expect(res.status()).toBe(201);
    const { id } = (await res.json()) as { id: string };
    ids.push(id);
    const limit = await page.request.put('/api/category-limits', {
      data: { categoryId: id, month: thisMonth(), amount: 500_00, currency: 'INR' },
    });
    expect(limit.status()).toBe(200);
  }
  const homeRow = (name: string) =>
    page.locator(`[data-testid="budget-row"][data-category="${name}"]`);
  await page.goto('/');
  expect((await homeRow('E2E Order A').boundingBox())!.y).toBeLessThan(
    (await homeRow('E2E Order B').boundingBox())!.y,
  );
  await reorder(page, ['Move E2E Order B up']);
  await page.goto('/');
  await expect(homeRow('E2E Order B')).toBeVisible();
  expect((await homeRow('E2E Order B').boundingBox())!.y).toBeLessThan(
    (await homeRow('E2E Order A').boundingBox())!.y,
  );

  // Back to the starter order; the two test categories go without their limits.
  await reorder(page, ['Move Groceries down']);
  await page.reload();
  expect(await top(page, 'Food')).toBeLessThan(await top(page, 'Groceries'));
  for (const id of ids) {
    const none = await page.request.put('/api/category-limits', {
      data: { categoryId: id, month: thisMonth(), amount: null, currency: 'INR' },
    });
    expect(none.status()).toBe(200);
    const archived = await page.request.patch(`/api/categories/${id}`, {
      data: { archived: true },
    });
    expect(archived.status()).toBe(200);
  }
});

test('Cancel discards a reorder, by ↑/↓ or by a drag', async ({ page }) => {
  await page.goto('/more/categories');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('radiogroup', { name: 'Kind' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Move Food up', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Move Groceries up', exact: true }).click();
  await expect(page.getByText('Groceries moved to position 1 of')).toBeAttached();
  await expect(
    page.getByRole('button', { name: 'Move Groceries down', exact: true }),
  ).toBeFocused();

  // Drag Food's handle above Groceries: Food is first again.
  const item = (name: string) =>
    page.locator('li[data-reorder-group="top"]').filter({ hasText: name });
  const handle = item('Restaurants').getByTestId('reorder-handle').first();
  const target = (await item('Groceries').boundingBox())!;
  const from = (await handle.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, target.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Food moved to position 1 of')).toBeAttached();
  await expect(page.getByRole('button', { name: 'Move Food up', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Move Groceries up', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('radiogroup', { name: 'Kind' })).toBeVisible();
  await page.reload();
  expect(await top(page, 'Food')).toBeLessThan(await top(page, 'Groceries'));
});

test("a category shows this month's spending and its limit", async ({ page }) => {
  const ids = await categoryIds(page);
  const today = new Date().toLocaleDateString('en-CA');
  const accountId = await setupAccount(page);
  const spent = await page.request.post('/api/transactions', {
    data: {
      type: 'expense',
      accountId,
      amount: 250_00,
      categoryId: ids.get('Food')!,
      date: today,
    },
  });
  expect(spent.ok()).toBe(true);
  const limit = await page.request.put('/api/category-limits', {
    data: { categoryId: ids.get('Food')!, month: thisMonth(), amount: 10_000_00, currency: 'INR' },
  });
  expect(limit.status()).toBe(200);

  await page.goto('/more/categories');
  await expect(categoryRow(page, 'Food')).toContainText(/₹[\d,]+ this month · limit ₹10,000/);
  await categoryRow(page, 'Food').click();
  const sheet = page.getByRole('dialog', { name: 'Food' });
  await expect(sheet).toHaveAttribute('data-panel', 'side');
  const limitRow = sheet.getByRole('button', { name: /^Monthly limit/ });
  await expect(limitRow).toContainText('₹10,000 from');
  await limitRow.click();
  const editor = page.getByRole('dialog', { name: 'Food' });
  await expect(editor.getByRole('radio', { name: 'From this month' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page).toHaveURL(/\/more\/categories$/);

  // Income categories show no figures.
  await page.getByRole('radio', { name: 'Income' }).click();
  await expect(page.getByRole('button', { name: /^Salary/ })).not.toContainText('this month');
});

test('a sub-category name used elsewhere is suggested, and Other is refused', async ({ page }) => {
  await page.goto('/more/categories');
  await categoryRow(page, 'Food').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add sub-category' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add sub-category to Food' });
  await dialog.getByLabel('Name').fill('Fu');
  await dialog.getByRole('button', { name: 'Fuel · Transport', exact: true }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Fuel');
  await expect(dialog.getByText('Fuel is also under Transport.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expectToast(page, 'Fuel added');
  await expect(page.getByRole('button', { name: /^Fuel/ })).toHaveCount(2);

  await categoryRow(page, 'Food').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add sub-category' }).click();
  await dialog.getByLabel('Name').fill('Other');
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expect(dialog.getByText(/already means Food itself/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // Food's Fuel (listed before Transport's) goes to the archive.
  await page.getByRole('button', { name: /^Fuel/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Fuel' });
  await expect(sheet).toContainText('Sub-category of Food');
  await sheet.getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archive' }).click();
  await expectToast(page, 'Fuel archived');
  await expect(page.getByRole('button', { name: /^Fuel/ })).toHaveCount(1);
});
