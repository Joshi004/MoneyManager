/**
 * Phase 9b (SPEC §6.7, v0.27) and UX_PLAN U8: paste bank SMS into the Inbox; each money movement
 * shows as the row it will become and waits for Confirm, Review (the form), Merge or Ignore.
 * Synthetic accounts and messages only (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import { expectToast, pickCategory } from './helpers';

test.describe.configure({ mode: 'serial' });
// The phone is in Dubai (UTC+4); Indian banks print IST (UTC+5:30). A pasted message takes the
// phone's offset, so a spend printed at 13:05 IST shows as 11:35 (SPEC §6.7, v0.27).
test.use({ timezoneId: 'Asia/Dubai' });

// Today's date in Dubai, as the bank prints it in the formats below.
const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const [Y, M, D] = YMD.split('-') as [string, string, string];
const MON = new Date(`${YMD}T12:00:00Z`)
  .toLocaleString('en', { month: 'short', timeZone: 'UTC' })
  .toUpperCase();

const MESSAGES = [
  // A card spend at a merchant no rule knows: the owner picks the category.
  `Spent Rs.450 On HDFC Bank Card 5501 At E2E QWERTY On ${YMD}:13:05:00`,
  // A debit and a credit between own accounts: one transfer.
  `UPDATE: INR 1,000.00 debited from HDFC Bank XX5502 on ${D}-${MON}-${Y.slice(2)}. Info: IMPS-SELF. Avl bal:INR 5,000.00`,
  `INR 1000.00 credited to A/c no. XX5503 on ${D}-${M}-${Y.slice(2)} at 10:00:00 IST. Info - IMPS-SELF. Chk Bal`,
  // HDFC's two messages for one NEFT: one item.
  `HDFC Bank : NEFT money transfer Txn No HDFCN11112222333344445 for Rs INR 2,500.00 has been credited to E2E PAYEE on ${D}-${M}-${Y} at 09:15:00`,
  `UPDATE: INR 2,500.00 debited from HDFC Bank XX5502 on ${D}-${MON}-${Y.slice(2)}. Info: NEFT-HDFCN11112222333344445-E2E PAYEE. Avl bal:INR 2,500.00`,
  // A promo: Other messages.
  'Get 50% off on E2E SALE today! T&C apply',
  // Digits of no account: flagged.
  `Rs.120 spent on HDFC Bank Card x9988 at E2E SHOP on ${YMD}:11:00:00`,
];

const item = (page: Page, text: string) => page.getByTestId('inbox-item').filter({ hasText: text });

async function pasteAll(page: Page) {
  await page.goto('/inbox/paste');
  await page.getByLabel('Bank messages').fill(MESSAGES.join('\n\n'));
  await expect(page.getByTestId('paste-count')).toHaveText('7 messages');
  await page.getByRole('button', { name: 'Add 7 messages' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
}

test('pasted messages become items; the same paste again adds nothing', async ({ page }) => {
  for (const [name, type, institution, last4] of [
    ['E2E Inbox Card', 'credit_card', 'HDFC Bank', '5501'],
    ['E2E Inbox HDFC', 'bank', 'HDFC Bank', '5502'],
    ['E2E Inbox Axis', 'bank', 'Axis Bank', '5503'],
  ] as const) {
    const res = await page.request.post('/api/accounts', {
      data: {
        name,
        type,
        institution,
        last4,
        currency: 'INR',
        openingBalance: 0,
        openingDate: `${Y}-${M}-01`,
      },
    });
    expect(res.status()).toBe(201);
  }

  await pasteAll(page);
  await expectToast(page, '7 added');
  await expect(page.getByTestId('inbox-item')).toHaveCount(4);
  await expect(page.locator('aside').getByTestId('inbox-badge')).toHaveText('5');

  await pasteAll(page);
  await expectToast(page, '0 added, 7 already there');
  await expect(page.getByTestId('inbox-item')).toHaveCount(4);
});

test('a card spend: pick the category, Confirm, and it is in Transactions with its time', async ({
  page,
}) => {
  await page.goto('/inbox');
  const spend = item(page, 'E2E QWERTY');
  await expect(spend).toContainText('₹450');
  await expect(spend.getByTestId('txn-time')).toHaveText('11:35 ·');
  await expect(spend.getByTestId('row-account')).toHaveText('E2E Inbox Card ··5501');
  await expect(spend.getByRole('button', { name: 'Confirm', exact: true })).toBeDisabled();
  // One missing field: fixed on the card through the category sheet (U8.2).
  await spend.getByRole('button', { name: 'Category? Pick a category' }).click();
  await expect(page.getByRole('dialog', { name: 'Category' })).toBeVisible();
  await pickCategory(page, 'Groceries');
  await expect(page.getByRole('dialog', { name: 'Category' })).toBeHidden();
  await expect(spend.getByTestId('inbox-ready')).toBeVisible();
  await spend.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');
  await expect(item(page, 'E2E QWERTY')).toHaveCount(0);

  await page.goto('/transactions');
  const row = page.getByRole('link').filter({ hasText: 'E2E QWERTY' });
  await expect(row).toContainText('E2E Inbox Card');
  await expect(row.getByTestId('txn-time')).toHaveText('11:35 ·');
});

test('a debit and a credit between own accounts confirm as one transfer', async ({ page }) => {
  await page.goto('/inbox');
  const transfer = item(page, 'E2E Inbox HDFC ··5502 → E2E Inbox Axis ··5503');
  await expect(transfer).toContainText('2 messages');
  await transfer.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');
  await expect(transfer).toHaveCount(0);
});

test('HDFC NEFT twins are one item; tapping it opens the form with the SMS and confirms', async ({
  page,
}) => {
  await page.goto('/inbox');
  const neft = item(page, 'E2E PAYEE');
  await expect(neft).toHaveCount(1);
  await expect(neft).toContainText('2 messages');
  await neft.getByTestId('inbox-row').click();

  await expect(page.getByRole('heading', { name: 'Review message' })).toBeVisible();
  const form = page.getByRole('dialog', { name: 'Review message' });
  await expect(form.getByTestId('from-message')).toContainText('NEFT money transfer');
  await expect(page.getByLabel('Amount')).toHaveValue('2500.00');
  // The message's time is on the date chip (UX_PLAN U7).
  await expect(page.getByRole('button', { name: /^Date ?:/ })).toContainText('07:45');
  await pickCategory(page, 'Groceries');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expectToast(page, 'Confirmed');
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(item(page, 'E2E PAYEE')).toHaveCount(0);
});

test('unknown digits are flagged; Ignore can be undone', async ({ page }) => {
  await page.goto('/inbox');
  const flagged = item(page, 'E2E SHOP');
  await expect(flagged.getByTestId('inbox-flag')).toHaveText('Not your account ··9988');
  // Account and category missing: nothing to confirm on the card, Review opens the form.
  await expect(flagged.getByRole('button', { name: 'Confirm', exact: true })).toHaveCount(0);
  await expect(flagged.getByRole('button', { name: 'Review', exact: true })).toBeVisible();

  await flagged.getByRole('button', { name: 'Ignore', exact: true }).click();
  await expect(flagged).toHaveCount(0);
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'Ignored' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(item(page, 'E2E SHOP')).toHaveCount(1);
  await item(page, 'E2E SHOP').getByRole('button', { name: 'Ignore', exact: true }).click();
  await expect(item(page, 'E2E SHOP')).toHaveCount(0);
});

test('a promo sits in Other messages; Ignore all clears the Inbox', async ({ page }) => {
  await page.goto('/inbox');
  await page.getByRole('button', { name: 'Other messages (1)' }).click();
  await expect(page.getByTestId('inbox-other')).toContainText('E2E SALE');
  await expect(
    page.getByTestId('inbox-other').getByRole('button', { name: 'Add as transaction' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ignore all' }).click();
  await expectToast(page, '1 ignored');
  await expect(page.getByText('All caught up')).toBeVisible();
  await expect(page.getByTestId('inbox-latest')).toContainText('Pasted');
  await expect(page.locator('aside').getByTestId('inbox-badge')).toHaveCount(0);
});
