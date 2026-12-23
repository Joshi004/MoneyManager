/**
 * Phase U16 (UX_PLAN U16.1): the Mac with the keyboard only. Add an expense, review the Inbox,
 * fix a transaction and read Stats without a single mouse call (`page.keyboard` after
 * `page.goto`); every stop shows a focus ring, and the shell's navigation and the Add form are
 * checked through the accessibility tree. Then reduced motion on a phone, and the live regions a
 * screen reader announces. Seeds its own synthetic data through the API (R10).
 */
import { expect, test, type Page } from '@playwright/test';
import { expectToast, inboxItem, reviewForm } from './helpers';

test.describe.configure({ mode: 'serial' });
// Bank times are IST; in Kolkata the message's date is the day it shows.
test.use({ timezoneId: 'Asia/Kolkata', viewport: { width: 1440, height: 900 } });

const YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const CARD = 'E2E Keys Card';
const spend = (rupees: number, time: string) =>
  `Spent Rs.${rupees} On HDFC Bank Card 7702 At E2E KBMART On ${YMD}:${time}`;

/** The focused element shows a ring: an outline or a box-shadow (Tailwind's `ring`). */
async function expectFocusRing(page: Page) {
  const focus = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { what: 'body', ring: false };
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
    const shadow = s.boxShadow !== 'none' && s.boxShadow !== '';
    const what = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`;
    return { what, ring: outline || shadow };
  });
  expect(focus.ring, `a visible focus ring on ${focus.what}`).toBe(true);
}

/** Tab until `match` has focus (at most `max` presses); every stop shows a ring. */
async function tabTo(page: Page, match: () => Promise<boolean>, max = 25, key = 'Tab') {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    await expectFocusRing(page);
    if (await match()) return;
  }
  throw new Error(`not reached in ${max} × ${key}`);
}

/** This month's transaction amounts (minor units). */
async function amountsThisMonth(page: Page): Promise<number[]> {
  const res = await page.request.get(`/api/transactions?month=${YMD.slice(0, 7)}&limit=1000`);
  return ((await res.json()) as { amount: number }[]).map((t) => t.amount);
}

test('setup: a card, a payee the app remembers, a transaction to fix', async ({ request }) => {
  // Nothing pending from earlier specs: the Inbox starts with these items only.
  const inbox = (await (await request.get('/api/inbox')).json()) as {
    messages: { id: string; status: string }[];
  };
  const pending = inbox.messages.filter((m) => m.status === 'pending').map((m) => m.id);
  if (pending.length > 0) {
    expect((await request.post('/api/inbox/ignore', { data: { messageIds: pending } })).ok()).toBe(
      true,
    );
  }
  const res = await request.post('/api/accounts', {
    data: {
      name: CARD,
      type: 'credit_card',
      institution: 'HDFC Bank',
      last4: '7702',
      currency: 'INR',
      openingBalance: 0,
      openingDate: `${YMD.slice(0, 7)}-01`,
    },
  });
  expect(res.status()).toBe(201);
  const cardId = ((await res.json()) as { id: string }).id;
  const categories = (await (await request.get('/api/categories')).json()) as {
    id: string;
    name: string;
  }[];
  const groceries = categories.find((c) => c.name === 'Groceries')!.id;
  for (const merchant of ['E2E KBMART', 'E2E KBFIX']) {
    const t = await request.post('/api/transactions', {
      data: {
        type: 'expense',
        accountId: cardId,
        amount: 1_00,
        categoryId: groceries,
        date: YMD,
        merchant,
      },
    });
    expect(t.status()).toBe(201);
  }
});

test('Add: N, the amount, the category by type-ahead, ⌘Enter and Enter save', async ({ page }) => {
  const before = await amountsThisMonth(page);
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toMatchAriaSnapshot(`
    - navigation "Main":
      - link "Home"
      - link "Transactions"
      - link /^Inbox/
      - link "Net worth"
      - link "Accounts"
      - link "Investments"
      - link "Budgets"
      - link "Stats"
      - link "Month close"
  `);

  // The sidebar's New transaction, reached with Tab, opens Add like N does.
  const newButton = page.getByRole('link', { name: /^New transaction/ });
  await tabTo(page, () => newButton.evaluate((el) => el === document.activeElement));
  await page.keyboard.press('Enter');
  const add = page.getByRole('dialog', { name: 'Add transaction' });
  await expect(add).toBeVisible();
  // Names and roles that matter (a partial snapshot: other children may sit between them).
  await expect(add).toMatchAriaSnapshot(`
    - dialog "Add transaction":
      - heading "Add transaction" [level=2]
      - group:
        - radiogroup "Type":
          - radio "Expense" [checked]
          - radio "Income"
          - radio "Transfer"
        - button "More types"
        - button /^Account/
        - button /^Date/
        - button /^Currency/
        - textbox "Amount"
        - group "Category":
          - combobox "Search categories"
      - group:
        - button "Add expense"
      - button "Close"
  `);
  const amount = add.getByLabel('Amount', { exact: true });
  await expect(amount).toBeFocused();
  await expectFocusRing(page);

  // ⌘Enter saves and stays for another, the amount focused again.
  await page.keyboard.type('250');
  await page.keyboard.press('Tab');
  await expect(add.getByRole('combobox', { name: 'Search categories' })).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.type('gro');
  await page.keyboard.press('Enter');
  await expect(add.getByTestId('category-chosen')).toHaveText('Groceries');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expectToast(page, 'Added');
  await expect(add).toBeVisible();
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue('');

  // Enter saves and closes; focus goes back to New.
  await page.keyboard.type('120');
  await page.keyboard.press('Tab');
  await page.keyboard.type('gro');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(add).toBeHidden();
  await expect(newButton).toBeFocused();
  await expectFocusRing(page);
  const after = await amountsThisMonth(page);
  expect(after.filter((a) => a === 250_00)).toHaveLength(
    before.filter((a) => a === 250_00).length + 1,
  );
  expect(after.filter((a) => a === 120_00)).toHaveLength(
    before.filter((a) => a === 120_00).length + 1,
  );
});

test('Add: ⌘Enter clears the form even when a frame is drawn before it has rendered', async ({
  page,
}) => {
  await page.goto('/transactions');
  await page.getByRole('link', { name: /^New transaction/ }).click();
  const add = page.getByRole('dialog', { name: 'Add transaction' });
  const amount = add.getByLabel('Amount', { exact: true });
  await expect(amount).toBeFocused();
  await page.keyboard.type('250');
  await page.keyboard.press('Tab');
  await page.keyboard.type('gro');
  await page.keyboard.press('Enter');
  await expect(add.getByTestId('category-chosen')).toHaveText('Groceries');
  // A busy page: the next frame comes before React's render of the cleared form.
  await page.evaluate(() => {
    window.requestAnimationFrame = (callback) => {
      queueMicrotask(() => callback(performance.now()));
      return 0;
    };
  });
  await page.keyboard.press('ControlOrMeta+Enter');
  await expectToast(page, 'Added');
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue('');
});

test('Inbox: j/k move, Enter confirms, ⌘Z undoes, I ignores', async ({ page, request }) => {
  const res = await request.post('/api/inbox', {
    data: {
      messages: [spend(801, '09:00:00'), spend(802, '09:10:00'), spend(803, '09:20:00')].map(
        (body) => ({ channel: 'paste', sender: 'HDFCBK', body }),
      ),
    },
  });
  expect(res.status()).toBe(201);
  await page.goto('/inbox');
  const pane = reviewForm(page);
  const amount = pane.getByLabel('Amount', { exact: true });
  const selected = page.locator('[data-testid="inbox-item"][aria-current="true"]');
  // Newest first, selected.
  await expect(amount).toHaveValue('803.00');
  await expect(selected).toContainText('₹803');

  await page.keyboard.press('j');
  await expect(selected).toContainText('₹802');
  await expect(amount).toHaveValue('802.00');
  await page.keyboard.press('k');
  await expect(selected).toContainText('₹803');

  // Enter confirms what the pane shows; ⌘Z undoes it, as the toast's Undo would.
  await page.keyboard.press('Enter');
  await expectToast(page, 'Confirmed');
  // Announced: sonner's toasts sit in a polite live region.
  await expect(page.locator('section[aria-live="polite"]')).toContainText('Confirmed');
  await expect(inboxItem(page, '₹803')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(inboxItem(page, '₹803')).toHaveCount(1);

  // I ignores the selected one.
  await expect(selected).toBeVisible();
  const before = (await selected.textContent()) ?? '';
  const ignored = /₹80\d/.exec(before)![0];
  await page.keyboard.press('i');
  await expectToast(page, 'Ignored');
  await expect(inboxItem(page, ignored)).toHaveCount(0);
});

test('Transactions: / searches, j selects, Enter opens the pane, a note saved, Esc goes back to the row', async ({
  page,
}) => {
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
  await page.keyboard.press('/');
  const search = page.getByLabel('Search merchant or note');
  await expect(search).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.type('E2E KBFIX');
  await expect(page).toHaveURL(/q=E2E/);
  const rows = page.getByTestId('txn-row');
  await expect(rows).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(search).not.toBeFocused();

  await page.keyboard.press('j');
  await expect(rows.first()).toBeFocused();
  await expectFocusRing(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/txn=/);
  const pane = page.getByRole('region', { name: /^Edit / });
  await expect(pane).toBeVisible();
  // The pane opens before its form has loaded: Tab only means something once the fields are there.
  await expect(pane.getByTestId('details')).toBeVisible();

  // Tab moves from the row into the pane.
  const note = pane.getByLabel('Note');
  await tabTo(page, async () => {
    if (await note.evaluate((el) => el === document.activeElement).catch(() => false)) {
      return true;
    }
    // Details is folded: open it with the keyboard on the way.
    const summary = pane.getByTestId('details').locator('summary');
    if (await summary.evaluate((el) => el === document.activeElement).catch(() => false)) {
      await page.keyboard.press('Enter');
    }
    return false;
  });
  await page.keyboard.type('by keyboard');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expectToast(page, 'Saved');
  await expect(page).not.toHaveURL(/txn=/);
  await expect(rows.first()).toBeFocused();
  await expect(rows.first()).toContainText('by keyboard');

  // Enter opens it again; Esc closes and the row has focus.
  await page.keyboard.press('Enter');
  await expect(pane).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pane).toBeHidden();
  await expect(rows.first()).toBeFocused();
});

test('Stats: Tab to the period, arrows change it, the readout opens a month, Esc comes back', async ({
  page,
}) => {
  await page.goto('/stats');
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  const period = page.getByRole('radiogroup', { name: 'Period' });
  await tabTo(page, () => period.evaluate((el) => el.contains(document.activeElement)), 40);
  const checked = period.getByRole('radio', { checked: true });
  const first = await checked.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(checked).not.toHaveText(first ?? '');
  await expect(page).toHaveURL(/period=/);

  const readout = page.getByTestId('chart-income-spending').getByTestId('chart-readout');
  await tabTo(page, () => readout.evaluate((el) => el === document.activeElement), 40);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  await expect(page.getByTestId('stats-selection')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stats-selection')).toBeHidden();
  await expect(readout).toBeFocused();
});

test.describe('reduced motion on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('sheets open without a transition and pages change without a view transition', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await page.goto('/add');
    const sheet = page.getByRole('dialog', { name: 'Add transaction' });
    await expect(sheet).toBeVisible();
    const timing = await sheet.evaluate((el) => {
      const s = getComputedStyle(el);
      return { transition: s.transitionDuration, animation: s.animationDuration };
    });
    expect(timing.transition.split(',').every((d) => parseFloat(d) === 0)).toBe(true);
    expect(timing.animation.split(',').every((d) => parseFloat(d) === 0)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // A pushed page: no view transition runs.
    await page.goto('/more');
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    await page.getByRole('link', { name: /^Categories/ }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Categories' })).toBeVisible();
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => (a.effect as KeyframeEffect | null)?.pseudoElement ?? 'element'),
    );
    expect(running).toEqual([]);
  });
});

test('screen reader: the trees of three dense pages have no unnamed control', async ({
  page,
}, info) => {
  // The accessibility tree of three dense pages: no unnamed control.
  for (const path of ['/inbox', '/investments', '/months']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const tree = await page.locator('main').ariaSnapshot();
    await info.attach(`aria${path.replace(/\//g, '-')}.yaml`, {
      body: tree,
      contentType: 'text/yaml',
    });
    expect(tree, `unnamed controls on ${path}`).not.toMatch(
      /- (button|link|textbox|combobox|checkbox|radio)( \[|:|$)/m,
    );
  }
});
