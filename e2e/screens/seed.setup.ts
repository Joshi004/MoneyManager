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

async function accountId(request: APIRequestContext, name: string): Promise<string> {
  const all = (await (await request.get('/api/accounts')).json()) as { id: string; name: string }[];
  return all.find((a) => a.name === name)!.id;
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

interface MonthDetail {
  status: 'open' | 'locked';
  tally: {
    missingSnapshots: string[];
    accounts: { accountId: string; expected: number }[];
  } | null;
}

/**
 * Close a month as the Close Month wizard would (U11's history): the fixture's month-end prices,
 * the expected balances (less `short` on an account, an Unaccounted gap), then lock it.
 */
async function lockMonth(
  request: APIRequestContext,
  month: string,
  short: Record<string, number> = {},
) {
  for (const type of ['equity', 'mf']) {
    const res = await request.post(`/api/months/${month}/prices/fetch?type=${type}`);
    expect(res.status(), await res.text()).toBe(200);
  }
  const detail = (await (await request.get(`/api/months/${month}`)).json()) as MonthDetail;
  const missing = new Set(detail.tally?.missingSnapshots ?? []);
  const balances = (detail.tally?.accounts ?? [])
    .filter((a) => missing.has(a.accountId))
    .map((a) => ({ accountId: a.accountId, balance: a.expected - (short[a.accountId] ?? 0) }));
  if (balances.length > 0) {
    const res = await request.put(`/api/months/${month}/snapshots`, { data: { balances } });
    expect(res.status(), await res.text()).toBe(200);
  }
  const locked = await request.post(`/api/months/${month}/lock`, { data: {} });
  expect(locked.status(), await locked.text()).toBe(200);
}

/**
 * A month's checklist left half-done (U14): the month-end prices fetched, some balances matched,
 * one a little off (`short`: a card ₹450 further in debt than expected), the rest not entered.
 */
async function halfClose(
  request: APIRequestContext,
  month: string,
  { matched, short }: { matched: string[]; short: Record<string, number> },
) {
  for (const type of ['equity', 'mf']) {
    const res = await request.post(`/api/months/${month}/prices/fetch?type=${type}`);
    expect(res.status(), await res.text()).toBe(200);
  }
  const detail = (await (await request.get(`/api/months/${month}`)).json()) as MonthDetail;
  const balances = (detail.tally?.accounts ?? [])
    .filter((a) => matched.includes(a.accountId) || a.accountId in short)
    .map((a) => ({ accountId: a.accountId, balance: a.expected - (short[a.accountId] ?? 0) }));
  const res = await request.put(`/api/months/${month}/snapshots`, { data: { balances } });
  expect(res.status(), await res.text()).toBe(200);
}

/** A holding opened with a trade on `date` (quantities × 1000, prices × 10⁴). */
async function holding(
  request: APIRequestContext,
  data: Record<string, unknown>,
  trade: { date: string; quantity: number; price: number },
  today: { date: string; price: number } | null,
) {
  const res = await request.post('/api/instruments', { data: { platform: 'Zerodha', ...data } });
  expect(res.status(), await res.text()).toBe(201);
  const detail = (await res.json()) as {
    instrument: { id: string };
    folioNumbers: Record<string, string | null>;
  };
  const folioId = Object.keys(detail.folioNumbers)[0];
  const opened = await request.post('/api/trades', {
    data: { kind: 'opening', folioId, ...trade },
  });
  expect(opened.status(), await opened.text()).toBe(201);
  if (!today) return;
  const priced = await request.put(`/api/instruments/${detail.instrument.id}/price`, {
    data: today,
  });
  expect(priced.ok(), await priced.text()).toBe(true);
}

/** A local date `days` before today, YYYY-MM-DD. */
function daysAgo(days: number): string {
  const d = new Date();
  const then = new Date(d.getFullYear(), d.getMonth(), d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${then.getFullYear()}-${pad(then.getMonth() + 1)}-${pad(then.getDate())}`;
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
  // Opened six months back, so the month-close checklist has a card to ask about (U14).
  const card = await account(request, {
    name: 'Rewards Card',
    type: 'credit_card',
    institution: 'Axis Bank',
    last4: '9034',
    openingBalance: -18_250_00,
    openingDate: `${addMonth(month, -6)}-01`,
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
  // The month left open four months back (U14's checklist screens): a trip on the card, paid
  // off the month after, so today's balances are as before.
  const m4 = addMonth(month, -4);
  rows.push(
    {
      type: 'expense',
      accountId: card,
      amount: 18_450_00,
      categoryId: await categoryId(request, 'Travel'),
      date: `${m4}-14`,
      merchant: 'Skyline Air',
    },
    {
      type: 'transfer',
      accountId: savings,
      counterAccountId: card,
      amount: 18_450_00,
      date: `${addMonth(month, -3)}-02`,
    },
  );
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

  // Net worth's history (U11): gold and money lent from months back, two stocks and a fund
  // since three months back, gold revalued along the way; the last three months closed (one with
  // an Unaccounted gap), gold revalued again this month.
  const gold = await account(request, {
    name: 'Gold',
    type: 'other',
    openingBalance: 2_40_000_00,
    openingDate: `${addMonth(month, -5)}-01`,
  });
  const ravi = await account(request, {
    name: 'Ravi',
    type: 'lent',
    openingBalance: 50_000_00,
    openingDate: `${addMonth(month, -4)}-10`,
  });
  // His last entry, which the open month's checklist shows (Phase 15d).
  const lent = await request.post('/api/transactions', {
    data: {
      type: 'transfer',
      accountId: savings,
      counterAccountId: ravi,
      amount: 5_000_00,
      date: `${m4}-15`,
    },
  });
  expect(lent.status(), await lent.text()).toBe(201);
  const priceDay = { date: day(new Date().getDate()) };
  // Held from four months back: the open month's checklist has prices (U14).
  const opened = `${addMonth(month, -4)}-05`;
  await holding(
    request,
    { type: 'equity', name: 'Northwind Industries', symbol: 'NWIND', sector: 'Capital goods' },
    { date: opened, quantity: 120_000, price: 180_0000 },
    { ...priceDay, price: 212_0000 },
  );
  await holding(
    request,
    { type: 'equity', name: 'Contoso Power', symbol: 'CPOWER', sector: 'Power' },
    { date: opened, quantity: 80_000, price: 150_0000 },
    { ...priceDay, price: 205_0000 },
  );
  await holding(
    request,
    { type: 'mf', name: 'Axis Example Flexi Cap Fund', amfiCode: '100001', sector: 'Flexi Cap' },
    { date: opened, quantity: 2_500_000, price: 16_0000 },
    { ...priceDay, price: 21_4000 },
  );
  // Investments (U12): two more stocks (one whose price is 10 days old, flagged stale) and a
  // second fund, held through the closed months, so "since month-end" shows; one stock bought
  // this month after the closes, with no price, valued at cost.
  await holding(
    request,
    { type: 'equity', name: 'Fabrikam Metals', symbol: 'FABMET', sector: 'Metals' },
    { date: opened, quantity: 150_000, price: 182_0000 },
    { date: daysAgo(10), price: 196_2000 },
  );
  await holding(
    request,
    { type: 'equity', name: 'Adatum Bank', symbol: 'ADATUM', sector: 'Bank' },
    { date: opened, quantity: 60_000, price: 214_0000 },
    { ...priceDay, price: 203_5000 },
  );
  await holding(
    request,
    { type: 'mf', name: 'Sample Gilt Fund', amfiCode: '100002', sector: 'Gilt' },
    { date: opened, quantity: 4_000_000, price: 21_0000 },
    { ...priceDay, price: 22_8000 },
  );
  const goldValue = async (date: string, balance: number) => {
    const res = await request.post(`/api/accounts/${gold}/value`, {
      data: { date, balance, note: 'Gold rate' },
    });
    expect(res.ok(), await res.text()).toBe(true);
  };
  await goldValue(`${addMonth(month, -2)}-20`, 2_52_000_00);
  await goldValue(`${addMonth(month, -1)}-18`, 2_47_500_00);
  await lockMonth(request, addMonth(month, -3));
  await lockMonth(request, addMonth(month, -2), { [savings]: 1_200_00 });
  await lockMonth(request, addMonth(month, -1));
  await goldValue(day(new Date().getDate()), 2_54_000_00);
  await halfClose(request, m4, { matched: [savings], short: { [card]: 450_00 } });
  await holding(
    request,
    { type: 'equity', name: 'Tailspin Pharma', symbol: 'TAILSPIN', sector: 'Pharma' },
    { date: day(1), quantity: 25_000, price: 410_0000 },
    null,
  );

  // Owed (Phase 15): rent paid ahead and a month of it used; an employer owing a hotel, with part
  // of it paid back in one payment, and in AED too; a friend the owner owes; one settled.
  const dubai = await accountId(request, 'Dubai Current');
  const homes = await account(request, { name: 'Acme Homes', type: 'lent', currency: 'AED' });
  const co = await account(request, { name: 'Test Co', type: 'lent' });
  const coAed = await account(request, { name: 'Test Co', type: 'lent', currency: 'AED' });
  const meera = await account(request, { name: 'Meera', type: 'lent' });
  await account(request, { name: 'Old Flatmate', type: 'lent' });
  const travel = await categoryId(request, 'Travel');
  const owed: Array<Record<string, unknown>> = [
    {
      type: 'expense',
      accountId: dubai,
      amount: 3_000_00,
      categoryId: rent,
      date: day(4),
      merchant: 'Harbour Realty',
      part: { accountId: homes, amount: 2_000_00, note: 'Two months ahead' },
    },
    {
      type: 'expense',
      accountId: homes,
      amount: 1_000_00,
      categoryId: rent,
      date: day(5),
      merchant: 'Acme Homes',
    },
    {
      type: 'expense',
      accountId: card,
      amount: 5_400_00,
      categoryId: travel,
      date: day(3),
      merchant: 'Skyline Hotel',
      part: { accountId: co, amount: 5_400_00, note: null },
    },
    {
      type: 'expense',
      accountId: card,
      amount: 1_200_00,
      categoryId: await categoryId(request, 'Restaurants'),
      date: day(5),
      merchant: 'Night Kitchen',
      part: { accountId: co, amount: 400_00, note: 'Team dinner' },
    },
    // Not into Everyday Savings: `statements-match` needs its balance to equal the statement's.
    {
      type: 'income',
      accountId: await accountId(request, 'Wallet cash'),
      amount: 10_000_00,
      categoryId: salary,
      date: day(5),
      merchant: 'Test Co',
      part: { accountId: co, amount: 4_200_00, note: null },
    },
    {
      type: 'transfer',
      accountId: dubai,
      counterAccountId: coAed,
      amount: 200_00,
      date: day(4),
    },
    {
      type: 'expense',
      accountId: meera,
      amount: 250_00,
      categoryId: await categoryId(request, 'Coffee & snacks'),
      date: day(4),
      merchant: 'Bean There',
    },
  ];
  for (const data of owed) {
    const res = await request.post('/api/transactions', { data });
    expect(res.status(), `${await res.text()} ${JSON.stringify(data)}`).toBe(201);
  }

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

  // System status (U15): the exchange-rate job ran (OK; the price jobs may not have), and a
  // message came from the iPhone Shortcut (ignored), so Capture lists two channels.
  const ran = await request.post('/api/jobs/fx-rates/run');
  expect(ran.ok(), await ran.text()).toBe(true);
  const shortcutBody = 'Your a/c XX4821 is credited with Rs.1.00 (made-up test message)';
  const sent = await request.post('/api/inbox', {
    data: { body: shortcutBody, sender: 'HDFCBK' },
  });
  expect(sent.status()).toBe(201);
  const inboxNow = (await (await request.get('/api/inbox')).json()) as {
    messages: Array<{ id: string; body: string }>;
  };
  const shortcutId = inboxNow.messages.find((m) => m.body === shortcutBody)?.id;
  expect(shortcutId, 'the Shortcut message').toBeTruthy();
  const ignored = await request.post('/api/inbox/ignore', { data: { messageIds: [shortcutId] } });
  expect(ignored.ok()).toBe(true);
});
