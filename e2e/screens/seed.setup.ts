/**
 * Made-up data for `pnpm screens` (R10: never the owner's): a few accounts of each kind and a
 * month of transactions, so every page has something to show.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { thisMonth } from './pages';

async function categoryId(request: APIRequestContext, name: string): Promise<string> {
  const res = await request.get('/api/categories');
  const all = (await res.json()) as Array<{ id: string; name: string }>;
  const c = all.find((x) => x.name === name);
  if (!c) throw new Error(`No category ${name}`);
  return c.id;
}

async function account(request: APIRequestContext, data: Record<string, unknown>) {
  const res = await request.post('/api/accounts', {
    data: { currency: 'INR', openingDate: `${thisMonth()}-01`, ...data },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** `YYYY-MM` moved by `n` months. */
function addMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

test('seed made-up data', async ({ request }) => {
  const month = thisMonth();
  // Opened eight months ago, with a debit card, so its page has a trend and a card (U10).
  const savings = await account(request, {
    name: 'Everyday Savings',
    type: 'bank',
    institution: 'HDFC Bank',
    last4: '4821',
    cards: [{ last4: '8891', name: 'Platinum Debit' }],
    openingBalance: 3_20_000_00,
    openingDate: `${addMonth(month, -8)}-01`,
  });
  const card = await account(request, {
    name: 'Rewards Card',
    type: 'credit_card',
    institution: 'Axis Bank',
    last4: '9034',
    openingBalance: -18_250_00,
  });
  await account(request, { name: 'Wallet cash', type: 'cash', openingBalance: 3_500_00 });
  await account(request, {
    name: 'Dubai Current',
    type: 'bank',
    institution: 'Mashreq',
    currency: 'AED',
    openingBalance: 8_400_00,
  });
  // A closed account, for its page's closed banner and the list's Closed accounts (U10).
  const old = await account(request, {
    name: 'Old Salary',
    type: 'bank',
    institution: 'ICICI Bank',
    last4: '1180',
    openingBalance: 0,
  });
  const closed = await request.post(`/api/accounts/${old}/close`, {
    data: { closedOn: `${month}-02` },
  });
  expect(closed.ok()).toBe(true);

  const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
  const rows: Array<Record<string, unknown>> = [
    {
      type: 'income',
      accountId: savings,
      amount: 2_40_000_00,
      categoryId: await categoryId(request, 'Salary'),
      date: day(1),
      merchant: 'Acme Corp',
    },
    {
      type: 'expense',
      accountId: card,
      amount: 4_820_50,
      categoryId: await categoryId(request, 'Groceries'),
      date: day(2),
      merchant: 'Fresh Mart',
    },
    {
      type: 'expense',
      accountId: card,
      amount: 1_250_00,
      categoryId: await categoryId(request, 'Coffee & snacks'),
      date: day(3),
      merchant: 'Bean There',
    },
    {
      type: 'expense',
      accountId: savings,
      amount: 45_000_00,
      categoryId: await categoryId(request, 'Rent'),
      date: day(1),
      merchant: 'Landlord',
    },
    {
      type: 'expense',
      accountId: card,
      amount: 2_100_00,
      categoryId: await categoryId(request, 'Fuel'),
      date: day(4),
      merchant: 'Highway Fuels',
    },
    {
      type: 'transfer',
      accountId: savings,
      counterAccountId: card,
      amount: 18_250_00,
      date: day(5),
    },
  ];
  // The months before this one on Everyday Savings: salary, rent and a varying spend.
  const salary = await categoryId(request, 'Salary');
  const rent = await categoryId(request, 'Rent');
  const shopping = await categoryId(request, 'Shopping');
  const spends = [38_400_00, 1_92_150_00, 29_900_00, 65_300_00, 41_700_00, 2_37_800_00, 33_450_00];
  spends.forEach((spend, i) => {
    const m = addMonth(month, i - spends.length);
    rows.push(
      {
        type: 'income',
        accountId: savings,
        amount: 1_10_000_00,
        categoryId: salary,
        date: `${m}-01`,
        merchant: 'Acme Corp',
      },
      {
        type: 'expense',
        accountId: savings,
        amount: 45_000_00,
        categoryId: rent,
        date: `${m}-01`,
        merchant: 'Landlord',
      },
      {
        type: 'expense',
        accountId: savings,
        amount: spend,
        categoryId: shopping,
        date: `${m}-12`,
        merchant: 'City Mall',
      },
    );
  });
  for (const data of rows) {
    const res = await request.post('/api/transactions', { data });
    expect(res.status(), JSON.stringify(data)).toBe(201);
  }

  // A card spend confirmed from a (made-up) bank message: Edit shows it under From message (U7).
  const body = `Spent Rs.640 On Axis Bank Card 9034 At CHAI POINT On ${day(3)}:09:10:00`;
  const posted = await request.post('/api/inbox', {
    data: { messages: [{ channel: 'paste', sender: 'AX-AXISBK', body }] },
  });
  expect(posted.status()).toBe(201);
  const inbox = (await (await request.get('/api/inbox')).json()) as {
    messages: Array<{ id: string; body: string }>;
  };
  const message = inbox.messages.find((m) => m.body === body);
  expect(message, 'the pasted message').toBeTruthy();
  const confirmed = await request.post('/api/inbox/confirm', {
    data: {
      messageIds: [message!.id],
      transaction: {
        type: 'expense',
        accountId: card,
        amount: 640_00,
        categoryId: await categoryId(request, 'Coffee & snacks'),
        date: day(3),
        merchant: 'Chai Point',
      },
    },
  });
  expect(confirmed.status()).toBe(201);

  // The Inbox (U8): made-up messages waiting for review, from today. Two are ready (payees the
  // ledger knows), one needs a category, one may already be recorded (Highway Fuels), one names
  // a card that isn't the owner's, and a promotion goes to Other messages.
  const d = new Date();
  const today = `${month}-${String(d.getDate()).padStart(2, '0')}`;
  const pending = [
    `Spent Rs.180 On HDFC Bank Card 9034 At BEAN THERE On ${today}:08:40:00`,
    `Spent Rs.950 On HDFC Bank Card 9034 At FRESH MART On ${today}:12:15:00`,
    `Spent Rs.1,240 On HDFC Bank Card 9034 At URBAN TAILORS On ${today}:13:05:00`,
    `Spent Rs.2100 On HDFC Bank Card 9034 At HIGHWAY FUELS On ${day(4)}:19:20:00`,
    `Rs.120 spent on HDFC Bank Card x9988 at CORNER STORE on ${today}:11:00:00`,
    'Get 20% off on your next order at E-SHOP! Use code SAVE20. T&C apply',
  ];
  const inboxPosted = await request.post('/api/inbox', {
    data: { messages: pending.map((body) => ({ channel: 'paste', sender: 'HDFCBK', body })) },
  });
  expect(inboxPosted.status()).toBe(201);

  // Budgets (U5): limits from this month, one Due at once and one in AED at a given rate.
  const limits: Array<Record<string, unknown>> = [
    { category: 'Food', amount: 10_000_00 },
    { category: 'Groceries', amount: 6_000_00 },
    { category: 'Rent', amount: 45_000_00, pacing: 'upfront' },
    // Fuel (₹2,100) puts Transport over its limit: Home lists it first (U6).
    { category: 'Transport', amount: 1_500_00 },
    // 1 AED = ₹23.28 (scaled by 10¹⁰).
    { category: 'Travel', amount: 1_500_00, currency: 'AED', baseRate: 232_800_000_000 },
  ];
  for (const { category, ...limit } of limits) {
    const data = {
      categoryId: await categoryId(request, category as string),
      month,
      currency: 'INR',
      ...limit,
    };
    const res = await request.put('/api/category-limits', { data });
    expect(res.status(), JSON.stringify(data)).toBe(200);
  }
});
