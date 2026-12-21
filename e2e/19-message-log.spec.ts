/**
 * UX_PLAN U2 (SPEC §6.7, §6.10, v0.30–0.31): every Inbox decision is logged with what the app
 * proposed; a transaction shows the message it came from; Backup & export saves the Message
 * dataset. Synthetic accounts and messages only (R10).
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectToast } from './helpers';

test.describe.configure({ mode: 'serial' });
test.use({ timezoneId: 'Asia/Dubai' });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const CAFE = `Spent Rs.320 On HDFC Bank Card 5601 At E2E LOGCAFE On ${YMD}:09:10:00`;
const UNDO = `Spent Rs.75 On HDFC Bank Card 5601 At E2E LOGUNDO On ${YMD}:09:20:00`;

interface Line {
  input: { messages: { body: string }[] };
  proposal: {
    templateIds: (string | null)[];
    parserVersion: string;
    draft: { categoryId: string | null; amount: number | null };
    spans: { field: string; start: number; end: number }[][];
  } | null;
  decision: { kind: string; editorOpened: boolean | null; changedFields: string[] | null };
  history: { kind: string }[];
  result: { categoryId?: string; id?: string } | null;
  current: { id: string; categoryId: string } | null;
}

const item = (page: Page, text: string) => page.getByTestId('inbox-item').filter({ hasText: text });

async function categoryId(page: Page, name: string): Promise<string> {
  const res = await page.request.get('/api/categories');
  const list = (await res.json()) as { id: string; name: string }[];
  return list.find((c) => c.name === name)!.id;
}

async function paste(page: Page, text: string) {
  await page.goto('/inbox/paste');
  await page.getByLabel('Bank messages').fill(text);
  await page.getByRole('button', { name: 'Add 1 message' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
}

/** Save the Message dataset and return its lines. */
async function dataset(page: Page): Promise<{ name: string; lines: Line[] }> {
  await page.goto('/more/backup');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Message dataset' }).click(),
  ]);
  const text = readFileSync((await file.path())!, 'utf8');
  return {
    name: file.suggestedFilename(),
    lines: text
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Line),
  };
}
const lineFor = (lines: Line[], text: string) =>
  lines.filter((l) => l.input.messages.some((m) => m.body.includes(text)));

test('change the category in the form and confirm: the transaction shows its message, the dataset the change', async ({
  page,
}) => {
  const card = await page.request.post('/api/accounts', {
    data: {
      name: 'E2E Log Card',
      type: 'credit_card',
      institution: 'HDFC Bank',
      last4: '5601',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(card.status()).toBe(201);
  const cardId = ((await card.json()) as { id: string }).id;
  // The payee's last category, so the app proposes Coffee & snacks.
  const coffee = await categoryId(page, 'Coffee & snacks');
  const groceries = await categoryId(page, 'Groceries');
  const earlier = await page.request.post('/api/transactions', {
    data: {
      date: `${YMD.slice(0, 7)}-01`,
      type: 'expense',
      accountId: cardId,
      amount: 10000,
      categoryId: coffee,
      merchant: 'E2E LOGCAFE',
    },
  });
  expect(earlier.status()).toBe(201);

  await paste(page, CAFE);
  await item(page, 'E2E LOGCAFE').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review message' })).toBeVisible();
  // Groceries may be both a recent and an "All categories" chip; both pick the same category.
  await page.getByRole('button', { name: 'Groceries', exact: true }).last().click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');

  // The transaction shows the SMS under From message.
  await page.goto('/transactions');
  await page
    .getByRole('link')
    .filter({ hasText: 'E2E LOGCAFE' })
    .filter({ hasText: '₹320' })
    .click();
  await expect(page.getByRole('heading', { name: 'Edit transaction' })).toBeVisible();
  const from = page.getByTestId('from-message');
  await expect(from).toBeVisible();
  await from.getByText('From message').click();
  await expect(from).toContainText('E2E LOGCAFE');
  await expect(from).toContainText('Pasted');

  // The dataset: proposed Coffee & snacks, saved Groceries, from the form.
  const { name, lines } = await dataset(page);
  expect(name).toBe(`money-manager-messages-${YMD}.jsonl`);
  const [line, ...more] = lineFor(lines, 'E2E LOGCAFE');
  expect(more).toEqual([]);
  expect(line!.proposal).toMatchObject({
    templateIds: ['hdfc-card-spent'],
    draft: { categoryId: coffee, amount: 32000 },
  });
  expect(line!.proposal!.parserVersion).toBeTruthy();
  const amount = line!.proposal!.spans[0]!.find((s) => s.field === 'amount')!;
  expect(CAFE.slice(amount.start, amount.end)).toBe('320');
  expect(line!.decision).toEqual(
    expect.objectContaining({
      kind: 'confirmed',
      editorOpened: true,
      changedFields: ['categoryId'],
    }),
  );
  expect(line!.result).toMatchObject({ categoryId: groceries });
  expect(line!.current).toMatchObject({ categoryId: groceries });
  expect(line!.history).toEqual([]);
});

test('ignore and Undo: one line with both events', async ({ page }) => {
  await paste(page, UNDO);
  await item(page, 'E2E LOGUNDO').getByRole('button', { name: 'Ignore', exact: true }).click();
  await expect(item(page, 'E2E LOGUNDO')).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'Ignored' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(item(page, 'E2E LOGUNDO')).toHaveCount(1);

  const { lines } = await dataset(page);
  const [line, ...more] = lineFor(lines, 'E2E LOGUNDO');
  expect(more).toEqual([]);
  expect(line!.decision.kind).toBe('restored');
  expect(line!.history.map((h) => h.kind)).toEqual(['ignored']);
  // The proposal of the ignore is kept.
  expect(line!.proposal?.templateIds).toEqual(['hdfc-card-spent']);
  expect(line!.current).toBeNull();

  // Leave the Inbox clean for later specs.
  await page.goto('/inbox');
  await item(page, 'E2E LOGUNDO').getByRole('button', { name: 'Ignore', exact: true }).click();
  await expect(item(page, 'E2E LOGUNDO')).toHaveCount(0);
});
