/**
 * UX_PLAN U8 (SPEC §6.7, v0.38): reviewing the Inbox. Confirm N ready and a single Confirm, each
 * with Undo; swipe to ignore on a phone; an Ignore reason in the Message dataset; the form for
 * an item; Merge with both sides shown; the Mac's pane and keys; Paste as a sheet; All caught
 * up. Synthetic accounts and messages only (R10).
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  expectToast,
  ignoreWithReason,
  inboxItem,
  openDetails,
  quickFixCategory,
  reviewForm,
} from './helpers';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({ timezoneId: 'Asia/Kolkata' });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const CARD = 'E2E Review Card';
const spend = (rupees: number, merchant: string, time: string) =>
  `Spent Rs.${rupees} On HDFC Bank Card 7701 At ${merchant} On ${YMD}:${time}`;

/** Ignore whatever earlier specs left pending, so each test sees only its own items. */
async function clearInbox(page: Page) {
  const res = await page.request.get('/api/inbox');
  const { messages } = (await res.json()) as { messages: { id: string; status: string }[] };
  const ids = messages.filter((m) => m.status === 'pending').map((m) => m.id);
  if (ids.length === 0) return;
  const ignored = await page.request.post('/api/inbox/ignore', { data: { messageIds: ids } });
  expect(ignored.ok()).toBe(true);
}

/** Paste messages through the API (the Paste sheet has its own test). */
async function paste(page: Page, bodies: string[]) {
  const res = await page.request.post('/api/inbox', {
    data: { messages: bodies.map((body) => ({ channel: 'paste', sender: 'HDFCBK', body })) },
  });
  expect(res.status()).toBe(201);
}

async function transactionsWith(page: Page, merchant: string) {
  const res = await page.request.get(
    `/api/transactions?month=${YMD.slice(0, 7)}&q=${encodeURIComponent(merchant)}`,
  );
  return (await res.json()) as { id: string; merchant: string | null; amount: number }[];
}

const undoIn = (page: Page, toast: string) =>
  page
    .locator('[data-sonner-toast]')
    .filter({ hasText: toast })
    .getByRole('button', { name: 'Undo' });

let cardId = '';
let groceriesId = '';

test('setup: a card, and payees the app remembers', async ({ page }) => {
  await clearInbox(page);
  const res = await page.request.post('/api/accounts', {
    data: {
      name: CARD,
      type: 'credit_card',
      institution: 'HDFC Bank',
      last4: '7701',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(res.status()).toBe(201);
  cardId = ((await res.json()) as { id: string }).id;
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  groceriesId = categories.find((c) => c.name === 'Groceries')!.id;
  // Earlier spends at these payees: their messages come with Groceries, so they're ready.
  for (const merchant of ['E2E RVMART', 'E2E RVCAFE', 'E2E RVSOLO', 'E2E RVTAP', 'E2E RVKEYS']) {
    const t = await page.request.post('/api/transactions', {
      data: {
        type: 'expense',
        accountId: cardId,
        amount: 1_00,
        categoryId: groceriesId,
        date: `${YMD.slice(0, 7)}-01`,
        merchant,
      },
    });
    expect(t.status()).toBe(201);
  }
});

test('Paste opens as a sheet over the Inbox', async ({ page }) => {
  await page.goto('/inbox');
  await page.getByRole('link', { name: 'Paste', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox\/paste$/);
  const sheet = page.getByRole('dialog', { name: 'Paste messages' });
  await expect(sheet).toBeVisible();
  // The Inbox stays underneath (hidden from assistive tech while the sheet is open).
  await expect(page.locator('h1', { hasText: 'Inbox' })).toBeAttached();
  await sheet.getByLabel('Bank messages').fill(spend(321, 'E2E RVPASTE', '07:00:00'));
  await sheet.getByRole('button', { name: 'Add 1 message' }).click();
  await expectToast(page, '1 added');
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(inboxItem(page, 'E2E RVPASTE')).toHaveCount(1);
});

test('Confirm N ready lists them; Undo takes them all back', async ({ page }) => {
  await clearInbox(page);
  await paste(page, [
    spend(111, 'E2E RVMART', '08:00:00'),
    spend(222, 'E2E RVCAFE', '08:30:00'),
    spend(333, 'E2E RVNEW', '09:00:00'),
  ]);
  await page.goto('/inbox');
  await expect(page.getByTestId('inbox-counts')).toHaveText('3 to review · 2 ready');
  await page.getByRole('button', { name: 'Confirm 2 ready' }).click();
  const sheet = page.getByRole('dialog', { name: 'Confirm 2 ready items' });
  await expect(sheet.getByTestId('bulk-row')).toHaveCount(2);
  await expect(sheet).toContainText('E2E RVMART');
  await expect(sheet).toContainText('E2E RVCAFE');
  await sheet.getByRole('button', { name: 'Confirm 2' }).click();
  await expectToast(page, '2 confirmed');
  // Checked before Undo, which the toast offers for a few seconds.
  expect((await transactionsWith(page, 'E2E RVMART')).map((t) => t.amount)).toContain(111_00);
  await expect(inboxItem(page, 'E2E RVMART')).toHaveCount(0);

  await undoIn(page, '2 confirmed').click();
  await expectToast(page, 'Back in the Inbox');
  await expect(inboxItem(page, 'E2E RVMART')).toHaveCount(1);
  await expect(inboxItem(page, 'E2E RVCAFE')).toHaveCount(1);
  expect((await transactionsWith(page, 'E2E RVMART')).map((t) => t.amount)).not.toContain(111_00);
  expect((await transactionsWith(page, 'E2E RVCAFE')).map((t) => t.amount)).not.toContain(222_00);
});

test('a single Confirm, then Undo', async ({ page }) => {
  await clearInbox(page);
  await paste(page, [spend(444, 'E2E RVSOLO', '09:30:00')]);
  await page.goto('/inbox');
  const item = inboxItem(page, 'E2E RVSOLO');
  await expect(item.getByTestId('inbox-ready')).toBeVisible();
  await item.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');
  await expect(item).toHaveCount(0);
  expect((await transactionsWith(page, 'E2E RVSOLO')).map((t) => t.amount)).toContain(444_00);
  await undoIn(page, 'Confirmed').click();
  await expect(inboxItem(page, 'E2E RVSOLO')).toHaveCount(1);
  expect((await transactionsWith(page, 'E2E RVSOLO')).map((t) => t.amount)).not.toContain(444_00);
});

test('an Ignore reason goes to the Message dataset', async ({ page }) => {
  await clearInbox(page);
  await paste(page, [spend(555, 'E2E RVREASON', '10:00:00')]);
  await page.goto('/inbox');
  await ignoreWithReason(page, inboxItem(page, 'E2E RVREASON'), 'Not mine');
  await expectToast(page, 'Ignored');
  await expect(inboxItem(page, 'E2E RVREASON')).toHaveCount(0);

  await page.goto('/more/backup');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Message dataset' }).click(),
  ]);
  const lines = readFileSync((await file.path())!, 'utf8')
    .trim()
    .split('\n')
    .map(
      (l) =>
        JSON.parse(l) as {
          input: { messages: { body: string }[] };
          decision: { kind: string; ignoreReason: string | null };
        },
    );
  const line = lines.find((l) => l.input.messages.some((m) => m.body.includes('E2E RVREASON')));
  expect(line?.decision).toMatchObject({ kind: 'ignored', ignoreReason: 'not_mine' });
});

test('Merge shows this message and the transaction already recorded', async ({ page }) => {
  await clearInbox(page);
  const existing = await page.request.post('/api/transactions', {
    data: {
      type: 'expense',
      accountId: cardId,
      amount: 666_00,
      categoryId: groceriesId,
      date: YMD,
      merchant: 'E2E RVDUP SHOP',
    },
  });
  expect(existing.status()).toBe(201);
  await paste(page, [spend(666, 'E2E RVDUP', '10:30:00')]);
  await page.goto('/inbox');
  const item = inboxItem(page, 'E2E RVDUP');
  await item.getByRole('button', { name: /Possible duplicate/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Merge with an existing transaction?' });
  await expect(sheet.getByTestId('merge-draft')).toContainText('E2E RVDUP');
  await expect(sheet.getByTestId('merge-draft')).toContainText('₹666');
  await expect(sheet.getByTestId('merge-candidate')).toContainText('E2E RVDUP SHOP');
  await expect(sheet.getByTestId('merge-candidate')).toContainText('Adds the time');
  await sheet.getByRole('button', { name: 'Merge', exact: true }).click();
  await expectToast(page, 'Merged');
  await expect(inboxItem(page, 'E2E RVDUP')).toHaveCount(0);
});

test.describe('on the Mac', () => {
  test('the pane shows the selected item; j/k move, Enter confirms, I ignores, ⌘Z undoes', async ({
    page,
  }) => {
    await clearInbox(page);
    await paste(page, [
      spend(701, 'E2E RVKEYS', '11:00:00'),
      spend(702, 'E2E RVKEYS', '11:10:00'),
      spend(703, 'E2E RVKEYS', '11:20:00'),
    ]);
    await page.goto('/inbox');
    const pane = reviewForm(page);
    const amount = pane.getByLabel('Amount', { exact: true });
    // Newest first: 703 is selected.
    await expect(amount).toHaveValue('703.00');
    await expect(page.locator('[data-testid="inbox-item"][data-selected]')).toContainText('₹703');

    await page.keyboard.press('j');
    await expect(amount).toHaveValue('702.00');
    await expect(page).toHaveURL(/\?item=/);
    await page.keyboard.press('k');
    await expect(amount).toHaveValue('703.00');
    await page.keyboard.press('ArrowDown');
    await expect(amount).toHaveValue('702.00');

    // Typing in the pane: the keys are letters there.
    await openDetails(pane);
    const merchant = pane.getByLabel('Merchant');
    await merchant.fill('E2E RVKEYS j');
    await merchant.press('j');
    await expect(merchant).toHaveValue('E2E RVKEYS jj');
    await expect(amount).toHaveValue('702.00');
    // Moving away from unsaved changes asks first.
    await page.getByTestId('inbox-counts').click();
    await page.keyboard.press('j');
    const discard = page.getByRole('alertdialog', { name: 'Discard changes?' });
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(merchant).toHaveValue('E2E RVKEYS jj');
    // Leaving the page through the sidebar asks too.
    await page.locator('aside').getByRole('link', { name: 'Home', exact: true }).click();
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page).toHaveURL(/\/inbox/);
    await expect(merchant).toHaveValue('E2E RVKEYS jj');
    await merchant.fill('E2E RVKEYS');

    // Enter confirms what the pane shows, and the next item is selected.
    await page.getByTestId('inbox-counts').click();
    await page.keyboard.press('Enter');
    await expectToast(page, 'Confirmed');
    await expect(inboxItem(page, '₹702')).toHaveCount(0);
    await expect(amount).toHaveValue('701.00');

    // I ignores; the selection moves to the one left.
    await page.keyboard.press('i');
    await expectToast(page, 'Ignored');
    await expect(inboxItem(page, '₹701')).toHaveCount(0);
    await expect(amount).toHaveValue('703.00');

    // ⌘Z undoes the Ignore.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(inboxItem(page, '₹701')).toHaveCount(1);

    // The keys are listed under ?.
    await page.keyboard.press('Shift+?');
    const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(keys).toContainText('Ignore the selected item');
    await page.keyboard.press('Escape');
    await expect(keys).toBeHidden();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });

  test('tap an item: the form is filled in; change the merchant and Confirm', async ({ page }) => {
    await clearInbox(page);
    await paste(page, [spend(808, 'E2E RVTAP', '12:00:00')]);
    await page.goto('/inbox');
    await inboxItem(page, 'E2E RVTAP').getByTestId('inbox-row').click();
    const form = page.getByRole('dialog', { name: 'Review message' });
    await expect(form.getByLabel('Amount', { exact: true })).toHaveValue('808.00');
    await expect(form.getByTestId('from-message')).toContainText('E2E RVTAP');
    await openDetails(page);
    await form.getByLabel('Merchant').fill('E2E Tapped Merchant');
    await form.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expectToast(page, 'Confirmed');
    await expect(form).toBeHidden();
    const saved = await transactionsWith(page, 'E2E Tapped Merchant');
    expect(saved.map((t) => t.amount)).toEqual([808_00]);
  });

  test('swipe an item away to ignore it; Undo brings it back', async ({ page }) => {
    await clearInbox(page);
    await paste(page, [spend(909, 'E2E RVSWIPE', '12:30:00')]);
    await page.goto('/inbox');
    const item = inboxItem(page, 'E2E RVSWIPE');
    // A long swipe: the track comes to rest at its very end.
    await item
      .getByTestId('swipe-full')
      .locator('..')
      .evaluate((track) => track.scrollTo({ left: track.scrollWidth }));
    await expectToast(page, 'Ignored');
    await expect(item).toHaveCount(0);
    await undoIn(page, 'Ignored').click();
    await expect(inboxItem(page, 'E2E RVSWIPE')).toHaveCount(1);
  });

  test('a missing category is picked on the card, and it turns Ready', async ({ page }) => {
    await clearInbox(page);
    await paste(page, [spend(919, 'E2E RVFIX', '12:40:00')]);
    await page.goto('/inbox');
    const item = inboxItem(page, 'E2E RVFIX');
    await expect(item.getByTestId('inbox-ready')).toHaveCount(0);
    await quickFixCategory(page, item, 'Groceries');
    await expect(item.getByTestId('inbox-ready')).toBeVisible();
  });
});

test('All caught up says when the last message came, and how', async ({ page }) => {
  await clearInbox(page);
  await page.goto('/inbox');
  await expect(page.getByText('All caught up')).toBeVisible();
  await expect(page.getByTestId('inbox-latest')).toContainText('Last message');
  await expect(page.getByTestId('inbox-latest')).toContainText('Pasted');
});
