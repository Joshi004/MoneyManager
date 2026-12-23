/**
 * The Inbox without a connection (Phase 13e, SPEC §7.4 v0.60): Confirm and Ignore are kept on the
 * device, their messages leave the list and the badge at once, and Undo works both while they wait
 * and after they were sent. A message another device handled first is refused, counts nowhere and
 * can only be discarded. An entry in a foreign currency finds its rate offline. Sets up its own
 * account and messages through the API. Synthetic data only (R10).
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  accountRow,
  expectToast,
  inboxItem,
  openDetails,
  pickCategory,
  reviewForm,
  selectAccount,
} from './helpers';
import {
  banner,
  openSync,
  openWithCopy,
  outbox,
  recorded,
  row,
  syncEntry,
  waitingMark,
} from './offline';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({
  timezoneId: 'Asia/Kolkata',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const CARD = 'E2E Plane Card';
const spend = (rupees: number, merchant: string, time: string) =>
  `Spent Rs.${rupees} On HDFC Bank Card 7738 At ${merchant} On ${YMD}:${time}`;
const CONFIRMED_HERE = 'Confirmed on this device · sends when connected';
const IGNORED_HERE = 'Ignored on this device · sends when connected';

let cardId = '';

async function pendingMessages(page: Page) {
  const res = await page.request.get('/api/inbox');
  const { messages } = (await res.json()) as {
    messages: { id: string; status: string; body: string }[];
  };
  return messages.filter((m) => m.status === 'pending');
}
/** Empty the Inbox, then put these messages in it. */
async function inboxOf(page: Page, bodies: string[]) {
  const ids = (await pendingMessages(page)).map((m) => m.id);
  if (ids.length > 0) {
    const ignored = await page.request.post('/api/inbox/ignore', { data: { messageIds: ids } });
    expect(ignored.ok()).toBe(true);
  }
  const res = await page.request.post('/api/inbox', {
    data: { messages: bodies.map((body) => ({ channel: 'paste', sender: 'HDFCBK', body })) },
  });
  expect(res.status()).toBe(201);
}

/** The Inbox, with everything it needs offline. */
async function openInbox(page: Page, items: number) {
  await openWithCopy(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inbox' }).click();
  await expect(page.getByTestId('inbox-item')).toHaveCount(items);
  await page.waitForLoadState('networkidle');
}
const badge = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByTestId('inbox-badge');
const undoIn = (page: Page, toast: string) =>
  page
    .locator('[data-sonner-toast]')
    .filter({ hasText: toast })
    .getByRole('button', { name: 'Undo' });
/** Whether anything on the device still has to be sent. */
const waits = async (page: Page) => (await outbox(page)).some((op) => op.state === 'waiting');
/** What was sent to the Inbox, as "path status". */
function watchInbox(context: BrowserContext): string[] {
  const sent: string[] = [];
  context.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (r.request().method() === 'POST' && path.startsWith('/api/inbox/'))
      sent.push(`${path.slice('/api/inbox/'.length)} ${r.status()}`);
  });
  return sent;
}

test('setup: a card, and payees the app remembers', async ({ page }) => {
  const res = await page.request.post('/api/accounts', {
    data: {
      name: CARD,
      type: 'credit_card',
      institution: 'HDFC Bank',
      last4: '7738',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  cardId = ((await res.json()) as { id: string }).id;
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  for (const merchant of ['E2E IOCAFE', 'E2E IOMART', 'E2E IOSHOP']) {
    const t = await page.request.post('/api/transactions', {
      data: {
        type: 'expense',
        accountId: cardId,
        amount: 1_00,
        categoryId: categories.find((c) => c.name === 'Groceries')!.id,
        date: `${YMD.slice(0, 7)}-01`,
        merchant,
      },
    });
    expect(t.status()).toBe(201);
  }
});

test('Confirm and Ignore offline: gone from the list and badge, sent once when connected', async ({
  page,
  context,
}) => {
  await inboxOf(page, [
    spend(411, 'E2E IOCAFE', '08:00:00'),
    spend(412, 'E2E IOMART', '08:10:00'),
    spend(413, 'E2E IOSHOP', '08:20:00'),
  ]);
  const sent = watchInbox(context);
  await openInbox(page, 3);
  await expect(badge(page)).toHaveText('3');
  // The form's code loads the first time it opens (a build has it in the service worker).
  const form = reviewForm(page);
  await inboxItem(page, 'E2E IOSHOP').getByTestId('inbox-row').click();
  await expect(form.getByRole('button', { name: 'Confirm', exact: true })).toBeVisible();
  await page.goBack();
  await expect(form).toBeHidden();

  await context.setOffline(true);
  await inboxItem(page, 'E2E IOCAFE').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, CONFIRMED_HERE);
  await expect(inboxItem(page, 'E2E IOCAFE')).toHaveCount(0);
  await expect(badge(page)).toHaveText('2');
  await inboxItem(page, 'E2E IOMART').getByRole('button', { name: 'Ignore', exact: true }).click();
  await expectToast(page, IGNORED_HERE);
  await expect(inboxItem(page, 'E2E IOMART')).toHaveCount(0);
  await expect(badge(page)).toHaveText('1');

  // The third through its form, with another merchant.
  await inboxItem(page, 'E2E IOSHOP').getByTestId('inbox-row').click();
  await openDetails(page);
  await form.getByLabel('Merchant').fill('E2E Io Renamed');
  await form.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('All caught up')).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await expect(banner(page)).toHaveText('Offline · 3 waiting');

  // The sheet says what each one is; the ignored one by its message.
  const sheet = await openSync(page);
  await expect(syncEntry(sheet, 'E2E IOCAFE')).toContainText('From a message');
  const ignored = syncEntry(sheet, 'To be ignored');
  await expect(ignored).toContainText(`HDFCBK · Spent Rs.412`);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Transactions' })
    .click();
  await expect(waitingMark(page, 'E2E IOCAFE').first()).toBeVisible();
  expect(await pendingMessages(page)).toHaveLength(3);

  await context.setOffline(false);
  await expectToast(page, 'Synced · 3 entries');
  await expect(banner(page)).toBeHidden();
  expect(sent.sort()).toEqual(['confirm 201', 'confirm 201', 'ignore 200']);
  expect(await pendingMessages(page)).toEqual([]);
  expect((await recorded(page, cardId)).map((t) => t.amount)).toEqual(
    expect.arrayContaining([411_00, 413_00]),
  );
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inbox' }).click();
  await expect(page.getByText('All caught up')).toBeVisible();
});

test('Undo while it waits sends nothing; Keep in the Inbox does the same for an ignore', async ({
  page,
  context,
}) => {
  await inboxOf(page, [spend(421, 'E2E IOCAFE', '09:00:00'), spend(422, 'E2E IOMART', '09:10:00')]);
  const sent = watchInbox(context);
  await openInbox(page, 2);
  await context.setOffline(true);
  await inboxItem(page, 'E2E IOCAFE').getByRole('button', { name: 'Confirm', exact: true }).click();
  await undoIn(page, CONFIRMED_HERE).click();
  await expectToast(page, 'Back in the Inbox');
  await expect(inboxItem(page, 'E2E IOCAFE')).toHaveCount(1);
  await expect(banner(page)).toHaveText(/^Offline · updated /);

  await inboxItem(page, 'E2E IOMART').getByRole('button', { name: 'Ignore', exact: true }).click();
  await expect(inboxItem(page, 'E2E IOMART')).toHaveCount(0);
  const sheet = await openSync(page);
  await sheet.getByRole('button', { name: /^Keep in the Inbox: HDFCBK · Spent Rs\.422/ }).click();
  await expect(sheet).toContainText('Nothing is waiting on this device.');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(inboxItem(page, 'E2E IOMART')).toHaveCount(1);
  await expect(badge(page)).toHaveText('2');

  await context.setOffline(false);
  await expect(banner(page)).toBeHidden();
  await page.waitForLoadState('networkidle');
  expect(sent).toEqual([]);
  expect(await pendingMessages(page)).toHaveLength(2);
});

test('Undo in the same toast after it was sent puts the messages back on the server', async ({
  page,
  context,
}) => {
  await inboxOf(page, [spend(431, 'E2E IOCAFE', '10:00:00'), spend(432, 'E2E IOMART', '10:10:00')]);
  await openInbox(page, 2);
  for (const [name, action, toast] of [
    ['E2E IOCAFE', 'Confirm', CONFIRMED_HERE],
    ['E2E IOMART', 'Ignore', IGNORED_HERE],
  ] as const) {
    await context.setOffline(true);
    await inboxItem(page, name).getByRole('button', { name: action, exact: true }).click();
    await expect(undoIn(page, toast)).toBeVisible();
    // The toast stays while the pointer is on it.
    await undoIn(page, toast).hover();
    await context.setOffline(false);
    await expect.poll(async () => (await pendingMessages(page)).length).toBe(1);
    await expect.poll(() => waits(page)).toBe(false);
    await undoIn(page, toast).click();
    await expect.poll(async () => (await pendingMessages(page)).length).toBe(2);
    await expect(inboxItem(page, name)).toHaveCount(1);
  }
  expect((await recorded(page, cardId)).map((t) => t.amount)).not.toContain(431_00);
});

test('handled on another device first: it counts nowhere and can only be discarded', async ({
  page,
  context,
}) => {
  await inboxOf(page, [spend(441, 'E2E IOCAFE', '11:00:00')]);
  await openInbox(page, 1);
  const main = page.getByRole('navigation', { name: 'Main' });
  await page.goto('/accounts');
  const before = await accountRow(page, CARD).textContent();
  await page.goto('/inbox');
  await expect(page.getByTestId('inbox-item')).toHaveCount(1);
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await inboxItem(page, 'E2E IOCAFE').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, CONFIRMED_HERE);
  // `request` is the other device: it ignores the message.
  const [message] = await pendingMessages(page);
  const there = await page.request.post('/api/inbox/ignore', {
    data: { messageIds: [message!.id] },
  });
  expect(there.ok()).toBe(true);
  await context.setOffline(false);

  await expect(banner(page)).toContainText('1 entry needs attention');
  const sheet = await openSync(page);
  const entry = syncEntry(sheet, 'E2E IOCAFE');
  await expect(entry).toContainText('Already handled on another device');
  await expect(entry.getByRole('button')).toHaveText(['Discard']);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await main.getByRole('link', { name: 'Transactions' }).click();
  await expect(row(page, '₹441')).toHaveCount(0);
  await page.goto('/accounts');
  await expect(accountRow(page, CARD)).toHaveText(before!);

  await openSync(page);
  await entry.getByRole('button', { name: 'Discard' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('confirmed or ignored on another device');
  await ask.getByRole('button', { name: 'Discard' }).click();
  await expect(sheet).toContainText('Nothing is waiting on this device.');
  await expect(banner(page)).toBeHidden();
  expect((await recorded(page, cardId)).map((t) => t.amount)).not.toContain(441_00);
  expect(await pendingMessages(page)).toEqual([]);
});

test('an answer lost after the server confirmed: sent again, one record, no refusal', async ({
  page,
}) => {
  await inboxOf(page, [spend(451, 'E2E IOCAFE', '12:00:00')]);
  await openInbox(page, 1);
  let lost = 0;
  await page.route('**/api/inbox/confirm', async (route) => {
    if (lost > 0) return route.fallback();
    lost += 1;
    await route.fetch();
    await route.abort('failed');
  });
  const replay = page.waitForResponse('**/api/inbox/confirm');
  await inboxItem(page, 'E2E IOCAFE').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, CONFIRMED_HERE);
  expect((await replay).status()).toBe(200);
  await expect.poll(() => waits(page)).toBe(false);
  await expect(banner(page)).toBeHidden();
  expect((await recorded(page, cardId)).filter((t) => t.amount === 451_00)).toHaveLength(1);
  await expect(inboxItem(page, 'E2E IOCAFE')).toHaveCount(0);
});

test('offline, an entry in a foreign currency has its rate', async ({ page, context }) => {
  // First in the account sheet, which opens at half height, whatever other specs left behind.
  const NAME = 'E2E AAA Dirham';
  const res = await page.request.post('/api/accounts', {
    data: {
      name: NAME,
      type: 'bank',
      currency: 'AED',
      openingBalance: 1_000_00,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  const rate = page.waitForResponse((r) => r.url().includes('/api/fx/rate') && r.ok());
  await openWithCopy(page);
  await rate;
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Add transaction' }).click();
  await page.getByLabel('Amount', { exact: true }).fill('20');
  await selectAccount(page, 'Account', NAME);
  await pickCategory(page, 'Food');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByLabel('Amount', { exact: true })).toBeHidden();
  await expect(banner(page)).toHaveText('Offline · 1 waiting');
  await context.setOffline(false);
  await expectToast(page, 'Synced · 1 entry');
  expect(await recorded(page, id)).toMatchObject([{ amount: 20_00 }]);
});
