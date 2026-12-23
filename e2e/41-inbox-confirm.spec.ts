/**
 * UX_PLAN U8b (SPEC §6.7, v0.62): on the Mac any Confirm of the open item saves the form beside the
 * list, whose changes survive what is done to other items; an item that may already be recorded
 * asks first (Merge, Add anyway, Cancel), from the card, the form and Enter, on the Mac and a phone,
 * also offline. Synthetic accounts and messages only (R10).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  chooseType,
  expectToast,
  inboxItem,
  openDetails,
  pickCategory,
  quickFixCategory,
  reviewForm,
  selectAccount,
} from './helpers';
import { banner, openWithCopy } from './offline';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({ timezoneId: 'Asia/Kolkata' });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const CARD = 'E2E Twice Card';
const BANK = 'E2E Twice Bank';
/** A payee the app remembers, so its items are ready. */
const KNOWN = 'E2E TWKNOWN';
const spend = (rupees: number, merchant: string, time: string) =>
  `Spent Rs.${rupees} On HDFC Bank Card 7741 At ${merchant} On ${YMD}:${time}`;

const ids: Record<string, string> = {};

async function post(page: Page, path: string, data: unknown) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as { id: string };
}
const paste = (page: Page, bodies: string[]) =>
  post(page, '/api/inbox', {
    messages: bodies.map((body) => ({ channel: 'paste', sender: 'HDFCBK', body })),
  });
/** Empty the Inbox, then put these messages in it. */
async function inboxOf(page: Page, bodies: string[]) {
  const { messages } = (await (await page.request.get('/api/inbox')).json()) as {
    messages: { id: string; status: string }[];
  };
  const messageIds = messages.filter((m) => m.status === 'pending').map((m) => m.id);
  if (messageIds.length > 0) await post(page, '/api/inbox/ignore', { messageIds });
  await paste(page, bodies);
}
/** An expense on the card, as another device or a manual Add records it. */
const record = (page: Page, rupees: number, merchant: string) =>
  post(page, '/api/transactions', {
    type: 'expense',
    accountId: ids.card,
    amount: rupees * 100,
    categoryId: ids.groceries,
    date: YMD,
    merchant,
  });
/** What the server has for an amount on the test's accounts. */
async function recorded(page: Page, rupees: number) {
  const res = await page.request.get(`/api/transactions?from=${YMD}&to=${YMD}&limit=1000`);
  const all = (await res.json()) as {
    accountId: string;
    amount: number;
    type: string;
    merchant: string | null;
    categoryId: string | null;
  }[];
  return all.filter((t) => t.amount === rupees * 100 && [ids.card, ids.bank].includes(t.accountId));
}

const confirmIn = (where: Locator) => where.getByRole('button', { name: 'Confirm', exact: true });
const question = (page: Page) => page.getByRole('dialog', { name: 'May already be recorded' });
const warning = (page: Page) => reviewForm(page).getByTestId('inbox-maybe-duplicate');
const answer = (page: Page, name: 'Merge' | 'Add anyway' | 'Cancel') =>
  question(page).getByRole('button', { name, exact: true }).click();
const amount = (page: Page) => reviewForm(page).getByLabel('Amount', { exact: true });

test('setup: a card, a bank account and a payee the app remembers', async ({ page }) => {
  for (const [key, name, type, last4] of [
    ['card', CARD, 'credit_card', '7741'],
    ['bank', BANK, 'bank', '7742'],
  ] as const) {
    const { id } = await post(page, '/api/accounts', {
      name,
      type,
      institution: 'HDFC Bank',
      last4,
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    });
    ids[key] = id;
  }
  const categories = (await (await page.request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  for (const [key, name] of [
    ['groceries', 'Groceries'],
    ['coffee', 'Coffee & snacks'],
  ] as const) {
    ids[key] = categories.find((c) => c.name === name)!.id;
  }
  await record(page, 1, KNOWN);
});

test.describe('on the Mac: the open form is the item', () => {
  test('a category changed in the form, then Confirm on the card, is saved', async ({ page }) => {
    await inboxOf(page, [spend(4101, KNOWN, '08:00:00'), spend(4102, 'E2E TWNEW', '07:00:00')]);
    await page.goto('/inbox');
    const item = inboxItem(page, '₹4,101');
    await expect(item).toHaveAttribute('data-selected', 'true');
    await expect(item.getByTestId('inbox-ready')).toBeVisible();
    await pickCategory(reviewForm(page), 'Food', 'Coffee & snacks');
    await expect(item.getByTestId('inbox-edited')).toHaveText('Edited in the form');
    await expect(item.getByTestId('inbox-ready')).toHaveCount(0);
    await confirmIn(item).click();
    await expectToast(page, 'Confirmed');
    await expect(item).toHaveCount(0);
    expect(await recorded(page, 4101)).toMatchObject([{ categoryId: ids.coffee }]);

    // The next one needs a category: picked in the form, its card can confirm it too.
    const next = inboxItem(page, '₹4,102');
    await expect(next).toHaveAttribute('data-selected', 'true');
    await expect(next.getByTestId('inbox-row')).toBeFocused();
    await expect(confirmIn(next)).toBeDisabled();
    await pickCategory(reviewForm(page), 'Groceries');
    // No quick fix now: it would replace what was typed in the form.
    await expect(next.getByRole('button', { name: /^Category\?/ })).toHaveCount(0);
    await confirmIn(next).click();
    await expect(next).toHaveCount(0);
    expect(await recorded(page, 4102)).toMatchObject([{ categoryId: ids.groceries }]);
  });

  test("Confirm on the card runs the form's checks", async ({ page }) => {
    await inboxOf(page, [spend(4111, KNOWN, '08:00:00')]);
    await page.goto('/inbox');
    await amount(page).fill('');
    await confirmIn(inboxItem(page, '₹4,111')).click();
    await expect(amount(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(inboxItem(page, '₹4,111')).toHaveCount(1);
    expect(await recorded(page, 4111)).toEqual([]);
  });

  test('changes in the form survive what is done to other items', async ({ page }) => {
    await inboxOf(page, [
      spend(4121, KNOWN, '10:00:00'),
      spend(4122, KNOWN, '09:00:00'),
      spend(4123, KNOWN, '08:00:00'),
      spend(4124, 'E2E TWFIX', '07:00:00'),
      spend(4125, KNOWN, '06:00:00'),
    ]);
    await page.goto('/inbox');
    const form = reviewForm(page);
    await expect(page.getByTestId('inbox-counts')).toHaveText('5 to review · 4 ready');
    await expect(amount(page)).toHaveValue('4121.00');
    await openDetails(form);
    const merchant = form.getByLabel('Merchant');
    await merchant.fill('E2E Twice Typed');
    const kept = async () => {
      await expect(merchant).toHaveValue('E2E Twice Typed');
      await expect(inboxItem(page, '₹4,121')).toHaveAttribute('data-selected', 'true');
    };
    // The batch leaves the edited item out.
    await expect(page.getByTestId('inbox-counts')).toHaveText('5 to review · 3 ready');

    // Confirm another; a newer message, which goes first in the list, arrives with the answer.
    await paste(page, [spend(4126, KNOWN, '11:00:00')]);
    await confirmIn(inboxItem(page, '₹4,122')).click();
    await expect(inboxItem(page, '₹4,122')).toHaveCount(0);
    await expect(inboxItem(page, '₹4,126')).toHaveCount(1);
    await kept();
    await inboxItem(page, '₹4,123').getByRole('button', { name: 'Ignore', exact: true }).click();
    await expect(inboxItem(page, '₹4,123')).toHaveCount(0);
    await kept();
    await quickFixCategory(page, inboxItem(page, '₹4,124'), 'Groceries');
    await kept();
    await page.getByRole('button', { name: 'Confirm 3 ready' }).click();
    const sheet = page.getByRole('dialog', { name: /^Confirm \d ready/ });
    await expect(sheet).not.toContainText('₹4,121');
    await sheet.getByRole('button', { name: 'Confirm 3' }).click();
    await expectToast(page, '3 confirmed');
    // Retrying a click under the closing sheet, Playwright scrolls the card's swipe track: Ignore.
    await expect(sheet).toBeHidden();
    await kept();
    await confirmIn(inboxItem(page, '₹4,121')).click();
    await expect(page.getByText('All caught up')).toBeVisible();
    expect(await recorded(page, 4121)).toMatchObject([{ merchant: 'E2E Twice Typed' }]);
  });
});

test.describe('on the Mac: a possible duplicate asks first', () => {
  test('from a card: Cancel saves nothing, Add anyway records it, Merge links it', async ({
    page,
  }) => {
    await record(page, 4201, 'E2E Twice Shop');
    await record(page, 4202, 'E2E Twice Cafe');
    await inboxOf(page, [
      spend(4200, KNOWN, '10:00:00'),
      spend(4201, KNOWN, '09:00:00'),
      spend(4202, KNOWN, '08:00:00'),
    ]);
    await page.goto('/inbox');
    await expect(inboxItem(page, '₹4,200')).toHaveAttribute('data-selected', 'true');
    // Confirm all ready leaves them out.
    await expect(page.getByTestId('inbox-counts')).toHaveText('3 to review · 1 ready');

    const first = inboxItem(page, '₹4,201');
    await expect(first).toContainText('Possible duplicate');
    await confirmIn(first).click();
    await expect(question(page).getByTestId('merge-draft')).toContainText(KNOWN);
    const match = question(page).getByTestId('merge-candidate');
    await expect(match).toHaveCount(1);
    await expect(match).toContainText('E2E Twice Shop');
    await expect(match).toContainText('Today');
    await expect(match).toContainText(`Expense · ${CARD}`);
    await expect(match).toContainText('₹4,201');
    // Merge is the main action: it has the focus.
    await expect(match.getByRole('button', { name: 'Merge', exact: true })).toBeFocused();
    await answer(page, 'Cancel');
    await expect(question(page)).toBeHidden();
    await expect(first).toHaveCount(1);
    await expect(confirmIn(first)).toBeFocused();
    expect(await recorded(page, 4201)).toHaveLength(1);

    await confirmIn(first).click();
    await answer(page, 'Add anyway');
    await expectToast(page, 'Confirmed');
    await expect(first).toHaveCount(0);
    expect(await recorded(page, 4201)).toHaveLength(2);

    await confirmIn(inboxItem(page, '₹4,202')).click();
    await answer(page, 'Merge');
    await expectToast(page, 'Merged');
    await expect(inboxItem(page, '₹4,202')).toHaveCount(0);
    expect(await recorded(page, 4202)).toMatchObject([{ merchant: 'E2E Twice Cafe' }]);
    // The open item stayed open.
    await expect(inboxItem(page, '₹4,200')).toHaveAttribute('data-selected', 'true');
  });

  test('an expense made a transfer in the form that is already in the ledger', async ({ page }) => {
    await post(page, '/api/transactions', {
      type: 'transfer',
      accountId: ids.card,
      counterAccountId: ids.bank,
      amount: 4211_00,
      date: YMD,
    });
    await inboxOf(page, [spend(4211, 'E2E TWMOVE', '09:00:00'), spend(4212, KNOWN, '08:00:00')]);
    await page.goto('/inbox');
    const form = reviewForm(page);
    await expect(amount(page)).toHaveValue('4211.00');
    await expect(warning(page)).toContainText('May already be recorded');
    await expect(warning(page)).toContainText(`Today · Transfer · ${CARD} → ${BANK} · ₹4,211`);
    await chooseType(page, 'Transfer');
    await selectAccount(page, 'To', BANK);

    // The form's Confirm, then Enter on the list, then the card's: each asks, Cancel keeps the form.
    const row = inboxItem(page, '₹4,211').getByTestId('inbox-row');
    for (const confirm of [
      () => confirmIn(form).click(),
      () => row.press('Enter'),
      () => confirmIn(inboxItem(page, '₹4,211')).click(),
    ]) {
      await confirm();
      await expect(question(page).getByTestId('merge-draft')).toContainText(BANK);
      await answer(page, 'Cancel');
      await expect(question(page)).toBeHidden();
      await expect(form.getByRole('radio', { name: 'Transfer' })).toBeChecked();
    }
    expect(await recorded(page, 4211)).toHaveLength(1);

    await row.press('Enter');
    await answer(page, 'Merge');
    await expectToast(page, 'Merged');
    await expect(inboxItem(page, '₹4,211')).toHaveCount(0);
    expect(await recorded(page, 4211)).toMatchObject([{ type: 'transfer' }]);
    await expect(inboxItem(page, '₹4,212').getByTestId('inbox-row')).toBeFocused();
    await expect(amount(page)).toHaveValue('4212.00');
  });

  test('the form asks about what it is about to save; Add anyway saves its changes', async ({
    page,
  }) => {
    await record(page, 4221, 'E2E Twice Real');
    await inboxOf(page, [spend(4222, KNOWN, '09:00:00'), spend(4223, KNOWN, '08:00:00')]);
    await page.goto('/inbox');
    await expect(amount(page)).toHaveValue('4222.00');
    await expect(warning(page)).toHaveCount(0);
    await amount(page).fill('4221');
    await expect(warning(page)).toContainText('E2E Twice Real');
    await amount(page).fill('4220');
    await expect(warning(page)).toHaveCount(0);
    await amount(page).fill('4221');
    // Enter in the field submits the form.
    await amount(page).press('Enter');
    await expect(question(page).getByTestId('merge-candidate')).toContainText('E2E Twice Real');
    await answer(page, 'Add anyway');
    await expectToast(page, 'Confirmed');
    expect(await recorded(page, 4221)).toHaveLength(2);
    expect(await recorded(page, 4222)).toEqual([]);
    await expect(amount(page)).toHaveValue('4223.00');
    await expect(inboxItem(page, '₹4,223').getByTestId('inbox-row')).toBeFocused();
  });

  test('another device: one recorded there asks, one deleted there no longer does', async ({
    page,
  }) => {
    const gone = await record(page, 4232, 'E2E Twice Gone');
    await inboxOf(page, [
      spend(4230, KNOWN, '10:00:00'),
      spend(4231, KNOWN, '09:00:00'),
      spend(4232, KNOWN, '08:00:00'),
      spend(4233, KNOWN, '07:00:00'),
    ]);
    await page.goto('/inbox');
    await expect(inboxItem(page, '₹4,232')).toContainText('Possible duplicate');
    await expect(inboxItem(page, '₹4,231').getByTestId('inbox-ready')).toBeVisible();
    // Everything on the page has loaded before the other device changes the ledger.
    await page.waitForLoadState('networkidle');
    await record(page, 4230, 'E2E Twice Phone');
    await record(page, 4231, 'E2E Twice Phone');
    expect((await page.request.delete(`/api/transactions/${gone.id}`)).ok()).toBe(true);

    // The open item, through its form.
    await expect(warning(page)).toHaveCount(0);
    await confirmIn(reviewForm(page)).click();
    await expect(question(page).getByTestId('merge-candidate')).toContainText('E2E Twice Phone');
    await answer(page, 'Cancel');
    await expect(question(page)).toBeHidden();
    await expect(warning(page)).toContainText('E2E Twice Phone');
    // The list has caught up.
    await expect(inboxItem(page, '₹4,231')).toContainText('Possible duplicate');
    await expect(inboxItem(page, '₹4,232').getByTestId('inbox-ready')).toBeVisible();

    await confirmIn(inboxItem(page, '₹4,232')).click();
    await expectToast(page, 'Confirmed');
    expect(await recorded(page, 4232)).toHaveLength(1);
  });

  test('Confirm all ready leaves out possible duplicates, also one recorded meanwhile', async ({
    page,
  }) => {
    await record(page, 4241, 'E2E Twice Known');
    await inboxOf(page, [
      spend(4241, KNOWN, '10:00:00'),
      spend(4242, KNOWN, '09:00:00'),
      spend(4243, KNOWN, '08:00:00'),
    ]);
    await page.goto('/inbox');
    await expect(page.getByTestId('inbox-counts')).toHaveText('3 to review · 2 ready');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Confirm 2 ready' }).click();
    const sheet = page.getByRole('dialog', { name: /^Confirm \d ready/ });
    await expect(sheet.getByTestId('bulk-row')).toHaveCount(2);
    await expect(sheet).not.toContainText('₹4,241');

    await record(page, 4242, 'E2E Twice Meanwhile');
    await sheet.getByRole('button', { name: 'Confirm 2' }).click();
    await expectToast(page, 'Nothing is confirmed yet');
    await expect(sheet.getByTestId('bulk-row')).toHaveCount(1);
    expect(await recorded(page, 4243)).toEqual([]);
    await sheet.getByRole('button', { name: 'Confirm 1' }).click();
    await expectToast(page, '1 confirmed');
    expect(await recorded(page, 4241)).toHaveLength(1);
    expect(await recorded(page, 4242)).toHaveLength(1);
    expect(await recorded(page, 4243)).toHaveLength(1);
    await expect(page.getByTestId('inbox-item')).toHaveCount(2);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('from the card and from the form: Cancel, Add anyway and Merge', async ({ page }) => {
    await record(page, 4301, 'E2E Twice Pocket');
    await record(page, 4302, 'E2E Twice Pocket');
    await record(page, 4303, 'E2E Twice Pocket');
    await inboxOf(page, [
      spend(4301, KNOWN, '10:00:00'),
      spend(4302, KNOWN, '09:00:00'),
      spend(4303, KNOWN, '08:00:00'),
    ]);
    await page.goto('/inbox');
    await confirmIn(inboxItem(page, '₹4,301')).click();
    // All three answers are in view.
    for (const name of ['Merge', 'Add anyway', 'Cancel']) {
      await expect(question(page).getByRole('button', { name, exact: true })).toBeInViewport({
        ratio: 1,
      });
    }
    await answer(page, 'Cancel');
    await expect(question(page)).toBeHidden();
    expect(await recorded(page, 4301)).toHaveLength(1);
    await confirmIn(inboxItem(page, '₹4,301')).click();
    await answer(page, 'Merge');
    await expectToast(page, 'Merged');
    await expect(inboxItem(page, '₹4,301')).toHaveCount(0);
    expect(await recorded(page, 4301)).toHaveLength(1);

    // The form: Cancel keeps what was typed, Add anyway saves it.
    const form = page.getByRole('dialog', { name: 'Review message' });
    await inboxItem(page, '₹4,302').getByTestId('inbox-row').click();
    await expect(form.getByTestId('inbox-maybe-duplicate')).toContainText('E2E Twice Pocket');
    await openDetails(form);
    await form.getByLabel('Merchant').fill('E2E Twice Again');
    await confirmIn(form).click();
    await answer(page, 'Cancel');
    await expect(question(page)).toBeHidden();
    await expect(form.getByLabel('Merchant')).toHaveValue('E2E Twice Again');
    await confirmIn(form).click();
    await answer(page, 'Add anyway');
    await expectToast(page, 'Confirmed');
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(/\/inbox$/);
    expect((await recorded(page, 4302)).map((t) => t.merchant).sort()).toEqual([
      'E2E Twice Again',
      'E2E Twice Pocket',
    ]);

    await inboxItem(page, '₹4,303').getByTestId('inbox-row').click();
    await confirmIn(form).click();
    await answer(page, 'Merge');
    await expectToast(page, 'Merged');
    await expect(form).toBeHidden();
    await expect(page.getByText('All caught up')).toBeVisible();
    expect(await recorded(page, 4303)).toHaveLength(1);
  });

  test('offline: what the device has decides, and nothing is blocked', async ({
    page,
    context,
  }) => {
    await record(page, 4311, 'E2E Twice Stored');
    await inboxOf(page, [spend(4311, KNOWN, '10:00:00'), spend(4312, KNOWN, '09:00:00')]);
    await openWithCopy(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Inbox' })
      .click();
    await expect(inboxItem(page, '₹4,311')).toContainText('Possible duplicate');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);

    const here = 'Confirmed on this device';
    await confirmIn(inboxItem(page, '₹4,312')).click();
    await expectToast(page, here);
    await expect(inboxItem(page, '₹4,312')).toHaveCount(0);
    await confirmIn(inboxItem(page, '₹4,311')).click();
    await expect(question(page).getByTestId('merge-candidate')).toContainText('E2E Twice Stored');
    // Merge needs the server: it says so and the question stays.
    await answer(page, 'Merge');
    await expectToast(page, "You're offline");
    await answer(page, 'Add anyway');
    await expect(inboxItem(page, '₹4,311')).toHaveCount(0);
    await expect(banner(page)).toHaveText('Offline · 2 waiting');

    await context.setOffline(false);
    await expectToast(page, 'Synced · 2 entries');
    expect(await recorded(page, 4311)).toHaveLength(2);
    expect(await recorded(page, 4312)).toHaveLength(1);
  });
});
