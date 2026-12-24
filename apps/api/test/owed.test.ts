/**
 * Owed (SPEC §6.2, v0.63–0.64, Phase 15): a payment with an owed part, through the real API. The
 * answers are payments as entered; the figures (spending, balances, reports, the month's tally)
 * come from the two rows they are stored as.
 */
import {
  UNACCOUNTED_ID,
  addMonths,
  currentMonth,
  lastDayOfMonth,
  ledgerTotals,
  newId,
  type Account,
  type InboxResponse,
  type LiveMonthDetail,
  type ReportResponse,
  type SpendingResponse,
  type Transaction,
  type TransactionDetail,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { api, categoryId, countingDb, createAccount } from './helpers';

// Synthetic data only. Months are relative to today: LAST and PREV have ended.
const CURRENT = currentMonth();
const LAST = addMonths(CURRENT, -1);
const PREV = addMonths(CURRENT, -2);
const day = (n: number, month = PREV) => `${month}-${String(n).padStart(2, '0')}`;
/** "1 AED = ₹25", so the base amounts are easy to follow. */
const RATE = 250_000_000_000;

type Err = { error?: { code: string; message: string; field?: string } };
type Txn = Transaction & Err;
type Body = Record<string, unknown>;
type StoredRow = Record<string, string | number | null>;

const food = () => categoryId('Food');
const salary = () => categoryId('Salary');

beforeEach(async () => {
  for (const table of [
    'statement_lines',
    'statement_imports',
    'message_events',
    'raw_messages',
    'transaction_labels',
    'labels',
    'transactions',
    'account_snapshots',
    'month_rates',
    'report_rates',
    'month_closes',
    'accounts',
    'fx_rates',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

const post = (body: Body) => api<Txn>('POST', '/transactions', { date: day(10), ...body });
const patch = (id: string, body: Body) => api<Txn>('PATCH', `/transactions/${id}`, body);
const remove = (id: string) => api<Err | null>('DELETE', `/transactions/${id}`);
const get = (id: string) => api<TransactionDetail & Err>('GET', `/transactions/${id}`);
const list = async (query: string) =>
  (await api<Transaction[]>('GET', `/transactions?${query}`)).body;
const accounts = async () =>
  (await api<(Account & { balance: number })[]>('GET', '/accounts')).body;
const balances = async () =>
  Object.fromEntries((await accounts()).map((a) => [a.name, a.balance])) as Record<string, number>;
const accountNamed = async (name: string) => (await accounts()).filter((a) => a.name === name);
const spending = async (month = PREV) =>
  (await api<SpendingResponse>('GET', `/spending?month=${month}`)).body;
const report = async (query: string) =>
  (await api<ReportResponse>('GET', `/reports?${query}`)).body;
const label = async (name: string) =>
  (await api<{ id: string }>('POST', '/labels', { name })).body.id;
/** Every stored transaction row, deleted ones too. */
const stored = async () =>
  (await env.DB.prepare('SELECT * FROM transactions ORDER BY rowid').all<StoredRow>()).results;
const linkedOf = async (id: string) =>
  (await stored()).filter((r) => r.part_of_id === id && r.deleted_at === null);
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const close = (month: string) =>
  env.DB.prepare(
    `INSERT INTO month_closes (id, month, status, kind, created_at, updated_at)
     VALUES (?, ?, 'locked', 'full', 'x', 'x')`,
  )
    .bind(newId(), month)
    .run();

const bankIn = (currency = 'INR', over: Body = {}) =>
  createAccount({ name: `Bank ${currency}`, currency, openingDate: day(1), ...over });
const owedIn = (name = 'Test Co', currency = 'AED', over: Body = {}) =>
  createAccount({ name, type: 'lent', currency, openingBalance: 0, openingDate: day(1), ...over });

/** AED 300 for food from an AED bank, AED 200 of it owed by Test Co. */
async function shared(over: Body = {}) {
  const bank = await bankIn('AED', { openingBalance: 1_000_00 });
  const owed = await owedIn();
  const res = await post({
    type: 'expense',
    accountId: bank.id,
    amount: 300_00,
    baseRate: RATE,
    categoryId: food(),
    merchant: 'Diner',
    note: 'Team lunch',
    part: { accountId: owed.id, amount: 200_00, note: 'Their share' },
    ...over,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { bank, owed, txn: res.body };
}

/** AED 10,000 received, AED 420 of it paid back by Test Co. */
async function salaryWithClaim() {
  const bank = await bankIn('AED', { openingBalance: 1_000_00 });
  const owed = await owedIn('Test Co', 'AED', { openingBalance: 420_00 });
  const res = await post({
    type: 'income',
    accountId: bank.id,
    amount: 10_000_00,
    baseRate: RATE,
    categoryId: salary(),
    merchant: 'Test Co payroll',
    refNo: 'PAY123456',
    part: { accountId: owed.id, amount: 420_00 },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { bank, owed, txn: res.body };
}

describe('the four cases and a split payment, over two months', () => {
  it('spending, budgets, balances, reports and both tallies come out right', async () => {
    const inr = await bankIn('INR');
    const aed = await bankIn('AED', { openingBalance: 20_000_00 });
    const card = await createAccount({
      name: 'Card',
      type: 'credit_card',
      openingBalance: 0,
      openingDate: day(1),
    });
    const trip = await label('Trip');
    const [testCo, ravi, acme] = [newId(), newId(), newId()];
    const save = async (body: Body) => {
      const res = await post(body);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body;
    };

    // PREV. Spending for an employer: all of it owed. The balance is made with the payment.
    await save({
      date: day(5),
      type: 'expense',
      accountId: aed.id,
      amount: 300_00,
      baseRate: RATE,
      categoryId: food(),
      merchant: 'Diner',
      labelIds: [trip],
      part: { accountId: testCo, amount: 300_00 },
      newOwed: { id: testCo, name: 'Test Co', currency: 'AED' },
    });
    // Something bought for a friend.
    await save({
      date: day(6),
      type: 'expense',
      accountId: inr.id,
      amount: 1_200_00,
      categoryId: categoryId('Shopping'),
      merchant: 'Corner Shop',
      part: { accountId: ravi, amount: 1_200_00 },
      newOwed: { id: ravi, name: 'Ravi', currency: 'INR' },
    });
    // A shared bill.
    await save({
      date: day(7),
      type: 'expense',
      accountId: aed.id,
      amount: 300_00,
      baseRate: RATE,
      categoryId: food(),
      merchant: 'diner ',
      labelIds: [trip],
      part: { accountId: testCo, amount: 200_00 },
    });
    // Rent paid ahead: AED 3,000 is the fee, AED 6,000 is for later months.
    await save({
      date: day(8),
      type: 'expense',
      accountId: aed.id,
      amount: 9_000_00,
      baseRate: RATE,
      categoryId: categoryId('Rent'),
      merchant: 'Acme Homes',
      part: { accountId: acme, amount: 6_000_00, note: 'Rent for 3 months' },
      newOwed: { id: acme, name: 'Acme Homes', currency: 'AED' },
    });
    // A foreign spend on a rupee card, all of it owed: exactly 0, whatever the card charged.
    await save({
      date: day(9),
      type: 'expense',
      accountId: card.id,
      amount: 2_519_04,
      originalAmount: 100_00,
      originalCurrency: 'AED',
      amountIsEstimate: true,
      categoryId: food(),
      merchant: 'Airport cafe',
      part: { accountId: testCo, amount: 100_00 },
    });

    const prev = await spending();
    expect(prev).toMatchObject({ total: 77_500_00, unconvertedCount: 0 });
    // Budgets compare these with their limits: a fully owed payment isn't in them.
    expect(Object.fromEntries(prev.byCategory.map((c) => [c.categoryId, c.amount]))).toEqual({
      [food()]: 2_500_00,
      [categoryId('Rent')]: 75_000_00,
    });
    expect(prev.daily).toEqual([
      { date: day(7), amount: 2_500_00 },
      { date: day(8), amount: 75_000_00 },
    ]);
    expect(await balances()).toEqual({
      'Bank INR': 98_800_00,
      'Bank AED': 10_400_00,
      Card: -2_519_04,
      'Test Co': 600_00,
      Ravi: 1_200_00,
      'Acme Homes': 6_000_00,
    });

    // LAST. A month's rent is taken from what was paid ahead.
    await save({
      date: day(1, LAST),
      type: 'expense',
      accountId: acme,
      amount: 2_000_00,
      baseRate: RATE,
      categoryId: categoryId('Rent'),
      merchant: 'Acme Homes',
    });
    // Salary with the travel claim in it.
    await save({
      date: day(5, LAST),
      type: 'income',
      accountId: aed.id,
      amount: 10_000_00,
      baseRate: RATE,
      categoryId: salary(),
      merchant: 'Test Co',
      part: { accountId: testCo, amount: 600_00 },
    });
    // The friend pays back.
    await save({
      date: day(6, LAST),
      type: 'transfer',
      accountId: ravi,
      counterAccountId: inr.id,
      amount: 1_200_00,
    });
    expect(await spending(LAST)).toMatchObject({ total: 50_000_00 });
    expect(await balances()).toEqual({
      'Bank INR': 100_000_00,
      'Bank AED': 20_400_00,
      Card: -2_519_04,
      'Test Co': 0,
      Ravi: 0,
      'Acme Homes': 4_000_00,
    });

    // Reports: the figures of both months, and by category, merchant, label and account.
    const all = await report(`from=${PREV}&to=${LAST}`);
    expect(all.months.map((m) => [m.spending, m.income])).toEqual([
      [77_500_00, 0],
      [50_000_00, 235_000_00],
    ]);
    expect(all.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Rent', 125_000_00],
      ['Food', 2_500_00],
    ]);
    expect(all.labels).toEqual([{ labelId: trip, name: 'Trip', amount: 2_500_00 }]);
    // Two payments at the diner, not four entries.
    expect(all.merchants.find((m) => m.key === 'diner')).toMatchObject({
      amount: 2_500_00,
      count: 2,
    });
    const spentOn = async (accountId: string, month: string) =>
      (await report(`from=${month}&to=${month}&accountId=${accountId}`)).categories.map(
        (c): [string, number] => [c.name, c.amount],
      );
    expect(await spentOn(aed.id, PREV)).toEqual([
      ['Rent', 75_000_00],
      ['Food', 2_500_00],
    ]);
    expect(await spentOn(card.id, PREV)).toEqual([]);
    expect(await spentOn(testCo, PREV)).toEqual([]);
    expect(await spentOn(acme, PREV)).toEqual([]);
    expect(await spentOn(acme, LAST)).toEqual([['Rent', 50_000_00]]);

    // The lists add up to the same figures, with one row per payment.
    for (const month of [PREV, LAST]) {
      const rows = await list(`month=${month}`);
      expect(rows.every((t) => !t.partOfId)).toBe(true);
      expect(ledgerTotals(rows, 'INR')).toMatchObject({
        spent: (await spending(month)).total,
        income: month === LAST ? 235_000_00 : 0,
      });
      const drill = await list(`month=${month}&kind=spending&accountId=${aed.id}`);
      const shown = (await spentOn(aed.id, month)).reduce((n, [, amount]) => n + amount, 0);
      expect(ledgerTotals(drill, 'INR').spent).toBe(shown);
    }

    // Both months tally to 0 unaccounted, also when the month-end rates differ from the payments'.
    for (const [month, rates, bankAed] of [
      [PREV, { openingRate: 24 * 1e10, closingRate: 26 * 1e10 }, 10_400_00],
      [LAST, { closingRate: 27 * 1e10 }, 20_400_00],
    ] as const) {
      const put = await api('PUT', `/months/${month}/rates`, {
        rates: [{ currency: 'AED', ...rates }],
      });
      expect(put.status, JSON.stringify(put.body)).toBe(200);
      const saved = await api<LiveMonthDetail>('PUT', `/months/${month}/snapshots`, {
        balances: [
          { accountId: inr.id, balance: month === PREV ? 98_800_00 : 100_000_00 },
          { accountId: aed.id, balance: bankAed },
          { accountId: card.id, balance: -2_519_04 },
        ],
      });
      const { tally } = saved.body;
      expect(tally.totals).toMatchObject({
        unaccountedSpend: 0,
        countedExpense: month === PREV ? 77_500_00 : 50_000_00,
        income: month === PREV ? 0 : 235_000_00,
      });
      expect(tally.accounts.every((a) => a.unaccounted === 0)).toBe(true);
      expect(tally.unconvertedCount).toBe(0);
      // Nobody entered the Owed balances (15d).
      expect(tally.accounts.filter((a) => a.filled).map((a) => a.name)).toEqual([
        'Acme Homes',
        'Ravi',
        'Test Co',
      ]);
      expect(saved.body.lockBlockers).toEqual([]);
      const locked = await api<LiveMonthDetail>('POST', `/months/${month}/lock`, {});
      expect(locked.status).toBe(200);
      expect(locked.body.tally.totals.unaccountedSpend).toBe(0);
    }
  });
});

describe('an expense with an owed part', () => {
  it('comes back as entered everywhere, and is stored as two rows', async () => {
    const { bank, owed, txn } = await shared();
    expect(txn).toMatchObject({
      type: 'expense',
      accountId: bank.id,
      amount: 300_00,
      baseAmount: 7_500_00,
      partOfId: null,
      part: {
        accountId: owed.id,
        amount: 200_00,
        currency: 'AED',
        baseAmount: 5_000_00,
        note: 'Their share',
      },
    });
    expect((await get(txn.id)).body).toEqual({ ...txn, sourceMessages: [] });
    expect(await list(`month=${PREV}`)).toEqual([txn]);

    const [main, linked] = await stored();
    expect(main).toMatchObject({ id: txn.id, type: 'expense', part_of_id: null, amount: 300_00 });
    expect(linked).toMatchObject({
      id: txn.part!.id,
      part_of_id: txn.id,
      type: 'refund',
      account_id: owed.id,
      amount: 200_00,
      base_amount: 5_000_00,
      base_rate: RATE,
      date: day(10),
      category_id: food(),
      merchant: 'Diner',
      note: 'Their share',
      created_at: main!.created_at,
      updated_at: main!.updated_at,
    });
  });

  it("is listed once: its linked entry only in its balance's list, without a kind", async () => {
    const { bank, owed, txn } = await shared();
    const ids = async (query: string) => (await list(query)).map((t) => t.id);
    expect(await ids(`accountId=${bank.id}`)).toEqual([txn.id]);
    expect(await ids(`categoryId=${food()}`)).toEqual([txn.id]);
    expect(await ids('type=refund')).toEqual([]);
    expect(await ids('kind=spending')).toEqual([txn.id]);
    expect(await ids(`accountId=${owed.id}&kind=spending`)).toEqual([]);
    const [entry] = await list(`accountId=${owed.id}&to=${lastDayOfMonth(PREV)}&limit=1`);
    expect(entry).toMatchObject({
      id: txn.part!.id,
      partOfId: txn.id,
      type: 'refund',
      amount: 200_00,
      part: null,
    });
  });

  it('is counted by limit, so paging stays right', async () => {
    const { bank, owed } = await shared({ date: day(3) });
    for (const n of [4, 5, 6]) {
      await post({
        date: day(n),
        type: 'expense',
        accountId: bank.id,
        amount: n * 100,
        baseRate: RATE,
        categoryId: food(),
        part: { accountId: owed.id, amount: 100 },
      });
    }
    expect((await list('limit=3')).map((t) => t.date)).toEqual([day(6), day(5), day(4)]);
    expect((await list(`accountId=${owed.id}&limit=2`)).map((t) => t.date)).toEqual([
      day(6),
      day(5),
    ]);
  });

  it('finds the linked entries of a full list by their index', async () => {
    const plan = await env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT (SELECT p.id FROM transactions p
         WHERE p.part_of_id = "transactions"."id" AND p.part_of_id IS NOT NULL
           AND p.deleted_at IS NULL) FROM transactions`,
    ).all<{ detail: string }>();
    expect(plan.results.map((r) => r.detail).join('\n')).toContain('transactions_part_of_idx');
  });

  it('a request sent again writes nothing and gives the same answer, also once deleted', async () => {
    const bank = await bankIn('AED');
    const owedId = newId();
    const body = {
      id: newId(),
      type: 'expense',
      accountId: bank.id,
      amount: 100_00,
      baseRate: RATE,
      categoryId: food(),
      part: { id: newId(), accountId: owedId, amount: 60_00 },
      newOwed: { id: owedId, name: 'Test Co', currency: 'AED' },
    };
    const first = await post(body);
    expect(first.status).toBe(201);
    expect(first.body.part!.id).toBe(body.part.id);
    const before = await stored();
    const again = await post(body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await stored()).toEqual(before);
    expect(await count('accounts')).toBe(2);

    await remove(body.id);
    const deleted = await post(body);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toMatchObject({ id: body.id, part: first.body.part });
    expect(deleted.body.deletedAt).not.toBeNull();
    expect((await balances())['Test Co']).toBe(0);
  });

  it('leaves exactly 0 on a rupee card, and an estimate corrected later revalues it', async () => {
    const card = await createAccount({ name: 'Card', type: 'credit_card', openingDate: day(1) });
    const owed = await owedIn();
    const { body: txn } = await post({
      type: 'expense',
      accountId: card.id,
      amount: 2_519_04,
      originalAmount: 100_00,
      originalCurrency: 'AED',
      amountIsEstimate: true,
      categoryId: food(),
      part: { accountId: owed.id, amount: 100_00 },
    });
    expect(txn.part).toMatchObject({ currency: 'AED', amount: 100_00, baseAmount: 2_519_04 });
    expect((await spending()).total).toBe(0);

    const actual = await patch(txn.id, { amount: 2_561_37, amountIsEstimate: false });
    expect(actual.body).toMatchObject({
      amount: 2_561_37,
      baseAmount: 2_561_37,
      amountIsEstimate: false,
      part: { id: txn.part!.id, amount: 100_00, baseAmount: 2_561_37 },
    });
    expect((await spending()).total).toBe(0);
    expect(await balances()).toMatchObject({ Card: 100_000_00 - 2_561_37, 'Test Co': 100_00 });

    // A third of it owed: rounded once, so the two shares add up to the charge.
    const third = await patch(txn.id, { part: { accountId: owed.id, amount: 33_33 } });
    expect(third.body.part!.baseAmount).toBe(Math.round((2_561_37 * 33_33) / 100_00));
    expect((await spending()).total).toBe(2_561_37 - third.body.part!.baseAmount!);
  });

  it('refuses what a part can’t be, and writes nothing', async () => {
    const bank = await bankIn('AED');
    const owed = await owedIn();
    const rupees = await owedIn('Ravi', 'INR');
    const inr = await bankIn('INR');
    const base = {
      type: 'expense',
      accountId: bank.id,
      amount: 300_00,
      baseRate: RATE,
      categoryId: food(),
      part: { accountId: owed.id, amount: 200_00 },
    };
    const refused: [Body, string][] = [
      [{ part: { accountId: owed.id, amount: 300_01 } }, 'part.amount'],
      [{ part: { accountId: rupees.id, amount: 1 } }, 'part.accountId'],
      [{ part: { accountId: inr.id, amount: 1 } }, 'part.accountId'],
      [{ part: { accountId: newId(), amount: 1 } }, 'part.accountId'],
      [{ type: 'refund' }, 'part'],
      [{ type: 'transfer', counterAccountId: owed.id }, 'part'],
      [
        { type: 'income', categoryId: salary(), part: { accountId: owed.id, amount: 300_00 } },
        'part.amount',
      ],
    ];
    for (const [over, field] of refused) {
      const res = await post({ ...base, ...over });
      expect([res.status, res.body.error?.field]).toEqual([400, field]);
    }
    const id = newId();
    const same = await post({ ...base, id, part: { ...base.part, id } });
    expect([same.status, same.body.error?.field]).toEqual([400, 'part']);
    expect(await stored()).toEqual([]);

    // The linked entry's id belongs to another entry.
    const { body: other } = await post({ ...base, part: null });
    const taken = await post({ ...base, part: { ...base.part, id: other.id } });
    expect([taken.status, taken.body.error?.field]).toEqual([409, 'part']);
    expect(await count('transactions')).toBe(1);
  });
});

describe('changing a payment with an owed part', () => {
  it('keeps the balance an Owed one', async () => {
    const { owed, txn } = await shared();
    const toBank = () =>
      api<{ error?: { field: string } }>('PATCH', `/accounts/${owed.id}`, { type: 'bank' });
    const refused = await toBank();
    expect([refused.status, refused.body.error?.field]).toEqual([409, 'type']);
    expect((await patch(txn.id, { part: null })).status).toBe(200);
    expect((await toBank()).status).toBe(200);
  });

  it('changes both rows together and keeps the linked id', async () => {
    const { owed, txn } = await shared();
    const [event, trip] = [await label('Event'), await label('Trip')];
    const res = await patch(txn.id, {
      date: day(12),
      categoryId: categoryId('Travel'),
      merchant: 'Rail',
      status: 'pending',
      labelIds: [trip, event],
    });
    expect(res.status).toBe(200);
    expect(res.body.part).toEqual(txn.part);
    expect(await linkedOf(txn.id)).toMatchObject([
      {
        id: txn.part!.id,
        date: day(12),
        category_id: categoryId('Travel'),
        merchant: 'Rail',
        note: 'Their share',
        status: 'pending',
        updated_at: res.body.updatedAt,
      },
    ]);
    const [entry] = await list(`accountId=${owed.id}`);
    expect(entry!.labels.map((l) => l.name)).toEqual(['Event', 'Trip']);
    expect(await list(`label=${trip}`)).toEqual([res.body]);
  });

  it('adds, changes and removes the part, and puts it back', async () => {
    const { owed, bank, txn } = await shared({ part: null, labelIds: [await label('Trip')] });
    expect(txn.part).toBeNull();
    const ravi = await owedIn('Ravi');
    const id = newId();
    const added = await patch(txn.id, { part: { id, accountId: owed.id, amount: 300_00 } });
    expect(added.body.part).toMatchObject({ id, amount: 300_00, baseAmount: 7_500_00 });
    expect((await spending()).total).toBe(0);
    // It takes the labels the payment already had.
    expect((await list(`accountId=${owed.id}`))[0]!.labels.map((l) => l.name)).toEqual(['Trip']);

    // Another person, another amount: still the same linked entry.
    const moved = await patch(txn.id, {
      part: { id: newId(), accountId: ravi.id, amount: 100_00, note: 'Half' },
    });
    expect(moved.body.part).toMatchObject({ id, accountId: ravi.id, note: 'Half' });
    expect(await balances()).toMatchObject({ 'Test Co': 0, Ravi: 100_00, 'Bank AED': 700_00 });

    const removed = await patch(txn.id, { part: null });
    expect(removed.body.part).toBeNull();
    expect((await balances()).Ravi).toBe(0);
    expect((await spending()).total).toBe(7_500_00);
    expect((await stored()).find((r) => r.id === id)!.deleted_at).not.toBeNull();

    // Undo of the removal sends the same id: the row comes back, there is still only one.
    const back = await patch(txn.id, { part: { id, accountId: ravi.id, amount: 100_00 } });
    expect(back.body.part).toMatchObject({ id, amount: 100_00 });
    expect(await count('transactions')).toBe(2);
    const { body: other } = await post({
      type: 'expense',
      accountId: bank.id,
      amount: 1,
      baseRate: RATE,
      categoryId: food(),
    });
    await patch(txn.id, { part: null });
    const taken = await patch(txn.id, { part: { id: other.id, accountId: ravi.id, amount: 1 } });
    expect([taken.status, taken.body.error?.field]).toEqual([409, 'part']);
  });

  it('leaves the base amounts alone when nothing of its money changes', async () => {
    const { txn } = await shared();
    // As an imported row: valued by the sheet, not by amount × rate.
    await env.DB.prepare('UPDATE transactions SET base_amount = 7512 WHERE id = ?')
      .bind(txn.id)
      .run();
    const noted = await patch(txn.id, { note: 'Lunch', baseRate: RATE, amount: 300_00 });
    expect(noted.body).toMatchObject({ baseAmount: 7_512, baseRate: RATE });
    const rate = await patch(txn.id, { baseRate: 2 * RATE });
    expect(rate.body).toMatchObject({
      baseAmount: 15_000_00,
      part: { amount: 200_00, baseAmount: 10_000_00 },
    });
    // The stored rate stays for a new amount.
    const amount = await patch(txn.id, { amount: 400_00 });
    expect(amount.body).toMatchObject({
      baseAmount: 20_000_00,
      part: { amount: 200_00, baseAmount: 10_000_00 },
    });
  });

  it("can't get smaller than its part, or change type without saying what happens to it", async () => {
    const { bank, owed, txn } = await shared();
    const before = await stored();
    const small = await patch(txn.id, { amount: 199_99 });
    expect([small.status, small.body.error?.field]).toEqual([400, 'part.amount']);
    for (const body of [
      { type: 'transfer', counterAccountId: owed.id },
      { type: 'income', categoryId: salary() },
    ]) {
      const res = await patch(txn.id, body);
      expect([res.status, res.body.error?.field]).toEqual([400, 'part']);
    }
    expect(await stored()).toEqual(before);

    // An expense becomes an income with a paid-back part, on the same two rows.
    const income = await patch(txn.id, {
      type: 'income',
      categoryId: salary(),
      part: { accountId: owed.id, amount: 200_00 },
    });
    expect(income.body).toMatchObject({
      type: 'income',
      accountId: bank.id,
      amount: 300_00,
      part: { id: txn.part!.id, amount: 200_00, note: null },
    });
    expect((await stored()).map((r) => [r.id, r.type])).toEqual([
      [txn.id, 'transfer'],
      [txn.part!.id, 'income'],
    ]);
    expect(await balances()).toEqual({ 'Bank AED': 1_300_00, 'Test Co': -200_00 });

    const lent = await patch(txn.id, { type: 'transfer', counterAccountId: owed.id, part: null });
    expect(lent.body).toMatchObject({ type: 'transfer', accountId: bank.id, part: null });
    expect(await balances()).toEqual({ 'Bank AED': 700_00, 'Test Co': 300_00 });
  });

  it('delete takes both rows', async () => {
    const { txn } = await shared();
    expect((await remove(txn.id)).status).toBe(204);
    const rows = await stored();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.deleted_at)).size).toBe(1);
    expect(rows[0]!.deleted_at).not.toBeNull();
    expect(await balances()).toEqual({ 'Bank AED': 1_000_00, 'Test Co': 0 });
    expect((await get(txn.id)).status).toBe(404);
  });

  it('refuses to change the linked entry on its own, but shows whose it is', async () => {
    const { txn } = await shared();
    const linked = txn.part!.id;
    const before = await stored();
    const requests = [
      await patch(linked, { note: 'x' }),
      await remove(linked),
      await api<Err>('PUT', `/transactions/${linked}/labels`, { labelIds: [] }),
      await api<Err>('PUT', `/transactions/${linked}/units`, { quantity: 1000 }),
    ];
    for (const res of requests) {
      expect(res.status).toBe(409);
      expect(res.body!.error).toMatchObject({ code: 'CONFLICT' });
      expect(res.body!.error!.message).toContain('open the payment');
    }
    expect(await stored()).toEqual(before);
    expect((await get(linked)).body).toMatchObject({ partOfId: txn.id });
  });

  it('a closed balance takes no new part, but keeps the ones it has', async () => {
    const { bank, owed, txn } = await shared();
    await api('POST', `/accounts/${owed.id}/close`, {});
    const fresh = await post({
      type: 'expense',
      accountId: bank.id,
      amount: 100_00,
      baseRate: RATE,
      categoryId: food(),
      part: { accountId: owed.id, amount: 1_00 },
    });
    expect([fresh.status, fresh.body.error?.field]).toEqual([400, 'part.accountId']);
    const edited = await patch(txn.id, { part: { accountId: owed.id, amount: 250_00 } });
    expect(edited.status).toBe(200);
    expect(edited.body.part!.amount).toBe(250_00);
  });
});

describe('a payment received that pays back a part', () => {
  it('is an income in every answer and filter, never a transfer', async () => {
    const { bank, owed, txn } = await salaryWithClaim();
    expect(txn).toMatchObject({
      type: 'income',
      accountId: bank.id,
      counterAccountId: null,
      currency: 'AED',
      amount: 10_000_00,
      baseAmount: 250_000_00,
      baseRate: RATE,
      categoryId: salary(),
      refNo: 'PAY123456',
      part: { accountId: owed.id, amount: 420_00, baseAmount: 10_500_00, note: null },
    });
    expect((await stored()).map((r) => [r.type, r.account_id, r.amount])).toEqual([
      ['transfer', owed.id, 10_000_00],
      ['income', owed.id, 9_580_00],
    ]);
    for (const query of [
      '',
      'type=income',
      'kind=income',
      `categoryId=${salary()}`,
      `accountId=${bank.id}`,
      `accountId=${owed.id}`,
      `accountId=${owed.id}&type=income`,
      'merchant=test%20co%20payroll',
    ]) {
      expect(await list(query), query).toEqual([txn]);
    }
    for (const query of ['type=transfer', 'kind=spending', `categoryId=${food()}`]) {
      expect(await list(query), query).toEqual([]);
    }
    expect(await balances()).toEqual({ 'Bank AED': 11_000_00, 'Test Co': 0 });
    const r = await report(`from=${PREV}&to=${PREV}`);
    expect(r.months[0]).toMatchObject({ income: 239_500_00, spending: 0 });
  });

  it('is edited as the income it is', async () => {
    const { owed, txn } = await salaryWithClaim();
    const noted = await patch(txn.id, { note: 'November', merchant: 'Test Co' });
    expect(noted.body).toMatchObject({
      type: 'income',
      note: 'November',
      baseAmount: 250_000_00,
      part: txn.part,
    });
    const more = await patch(txn.id, {
      amount: 12_000_00,
      part: { accountId: owed.id, amount: 1 },
    });
    expect(more.body).toMatchObject({
      amount: 12_000_00,
      baseAmount: 300_000_00,
      baseRate: RATE,
      part: { id: txn.part!.id, amount: 1, baseAmount: 25 },
    });
    expect((await balances())['Test Co']).toBe(419_99);
    const whole = await patch(txn.id, { part: null });
    expect(whole.body).toMatchObject({ type: 'income', categoryId: salary(), part: null });
    expect((await stored()).map((r) => [r.type, r.deleted_at === null])).toEqual([
      ['income', true],
      ['income', false],
    ]);
    expect(await balances()).toEqual({ 'Bank AED': 13_000_00, 'Test Co': 420_00 });
  });

  it('can arrive in another currency than it was paid in', async () => {
    const bank = await bankIn('INR', { openingBalance: 0 });
    const owed = await owedIn('Test Co', 'AED', { openingBalance: 420_00 });
    const { status, body } = await post({
      type: 'income',
      accountId: bank.id,
      amount: 12_500_00,
      originalAmount: 500_00,
      originalCurrency: 'AED',
      categoryId: salary(),
      part: { accountId: owed.id, amount: 420_00 },
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({
      currency: 'INR',
      amount: 12_500_00,
      originalAmount: 500_00,
      originalCurrency: 'AED',
      part: { currency: 'AED', amount: 420_00, baseAmount: 10_500_00 },
    });
    expect((await get(body.id)).body).toMatchObject(body);
    expect(await balances()).toEqual({ 'Bank INR': 12_500_00, 'Test Co': 0 });
    expect((await report(`from=${PREV}&to=${PREV}`)).months[0]!.income).toBe(2_000_00);
  });

  it("the payee's category is remembered from the income", async () => {
    await salaryWithClaim();
    const { payeeCategories } = (await api<InboxResponse>('GET', '/inbox')).body;
    expect(payeeCategories).toEqual([{ merchant: 'test co payroll', categoryId: salary() }]);
  });
});

describe('a balance made with the entry', () => {
  const lend = (bankId: string, name: string, over: Body = {}) => {
    const id = newId();
    return post({
      type: 'transfer',
      accountId: bankId,
      counterAccountId: id,
      amount: 100_00,
      newOwed: { id, name, currency: 'INR' },
      ...over,
    });
  };

  it('opens at 0 on the first of the month, and only once per name and currency', async () => {
    const bank = await bankIn('INR');
    const first = await lend(bank.id, 'Ravi', { date: day(17) });
    expect(first.status).toBe(201);
    const [ravi] = await accountNamed('Ravi');
    expect(ravi).toMatchObject({
      id: first.body.counterAccountId,
      type: 'lent',
      status: 'active',
      currency: 'INR',
      openingBalance: 0,
      openingDate: day(1),
      balance: 100_00,
    });

    // The same name in another case, chosen again on another device: that balance is used.
    const id = newId();
    const again = await post({
      type: 'expense',
      accountId: bank.id,
      amount: 50_00,
      categoryId: food(),
      part: { accountId: id, amount: 20_00 },
      newOwed: { id, name: '  ravi ', currency: 'INR' },
    });
    expect(again.body.part!.accountId).toBe(ravi!.id);
    const spent = await post({
      type: 'expense',
      accountId: id,
      amount: 5_00,
      categoryId: food(),
      newOwed: { id, name: 'RAVI', currency: 'INR' },
    });
    expect(spent.body.accountId).toBe(ravi!.id);
    expect((await lend(bank.id, 'Ravi')).body.counterAccountId).toBe(ravi!.id);
    expect(await count('accounts')).toBe(2);
    expect((await balances()).Ravi).toBe(215_00);

    // In a second currency it is a second balance.
    const aed = await bankIn('AED');
    const other = newId();
    const dirhams = await post({
      type: 'expense',
      accountId: aed.id,
      amount: 10_00,
      baseRate: RATE,
      categoryId: food(),
      part: { accountId: other, amount: 10_00 },
      newOwed: { id: other, name: 'Ravi', currency: 'AED' },
    });
    expect(dirhams.body.part!.accountId).toBe(other);
    expect((await accountNamed('Ravi')).map((a) => a.currency).sort()).toEqual(['AED', 'INR']);
  });

  it('is ignored when its id exists, and made when only a closed one has the name', async () => {
    const bank = await bankIn('INR');
    const owed = await owedIn('Ravi', 'INR');
    const res = await post({
      type: 'expense',
      accountId: bank.id,
      amount: 50_00,
      categoryId: food(),
      part: { accountId: owed.id, amount: 20_00 },
      newOwed: { id: owed.id, name: 'Another name', currency: 'INR' },
    });
    expect(res.status).toBe(201);
    expect(await accountNamed('Another name')).toEqual([]);
    await api('POST', `/accounts/${owed.id}/close`, {});
    const fresh = await lend(bank.id, 'Ravi');
    expect(fresh.status).toBe(201);
    expect(fresh.body.counterAccountId).not.toBe(owed.id);
  });

  it('can come with an edit', async () => {
    const { txn } = await shared();
    const id = newId();
    const res = await patch(txn.id, {
      part: { accountId: id, amount: 150_00 },
      newOwed: { id, name: 'Acme Homes', currency: 'AED' },
    });
    expect(res.status).toBe(200);
    expect(res.body.part).toMatchObject({ id: txn.part!.id, accountId: id });
    expect(await balances()).toMatchObject({ 'Test Co': 0, 'Acme Homes': 150_00 });
  });

  it('is refused when nothing uses it, and not made when the entry is refused', async () => {
    const bank = await bankIn('INR');
    const newOwed = { id: newId(), name: 'Ravi', currency: 'INR' };
    const expense = { type: 'expense', accountId: bank.id, amount: 50_00, categoryId: food() };
    const unused = await post({ ...expense, newOwed });
    expect([unused.status, unused.body.error?.field]).toEqual([400, 'newOwed']);
    // An expense has no other account, so this isn't a use of it either.
    const dropped = await post({ ...expense, counterAccountId: newOwed.id, newOwed });
    expect(dropped.body.error?.field).toBe('newOwed');
    const tooMuch = await post({
      ...expense,
      part: { accountId: newOwed.id, amount: 50_01 },
      newOwed,
    });
    expect([tooMuch.status, tooMuch.body.error?.field]).toEqual([400, 'part.amount']);
    expect(await count('accounts')).toBe(1);
    expect(await count('transactions')).toBe(0);
  });

  it('starts earlier for an entry of any kind dated before it, when it opened at 0', async () => {
    const bank = await bankIn('INR', { openingDate: `${addMonths(PREV, -6)}-01` });
    const start = async (name: string) => (await accountNamed(name))[0]!.openingDate;
    const openIn = (name: string, openingBalance = 0) =>
      owedIn(name, 'INR', { openingDate: day(1, LAST), openingBalance });
    const entry = { accountId: bank.id, amount: 100_00 };

    const part = await openIn('Part');
    const withPart = await post({
      ...entry,
      date: day(20),
      type: 'expense',
      categoryId: food(),
      part: { accountId: part.id, amount: 40_00 },
    });
    expect(withPart.status).toBe(201);
    expect(await start('Part')).toBe(day(1));
    expect((await balances()).Part).toBe(40_00);
    // An edit to an even earlier date moves it again; a later one never moves it forward.
    const older = addMonths(PREV, -1);
    await patch(withPart.body.id, { date: day(9, older) });
    expect(await start('Part')).toBe(day(1, older));
    await patch(withPart.body.id, { date: day(9, LAST) });
    expect(await start('Part')).toBe(day(1, older));

    const lent = await openIn('Lent to');
    await post({ ...entry, date: day(20), type: 'transfer', counterAccountId: lent.id });
    expect(await start('Lent to')).toBe(day(1));
    const used = await openIn('Paid ahead');
    await post({
      ...entry,
      accountId: used.id,
      date: day(20),
      type: 'expense',
      categoryId: food(),
    });
    expect(await start('Paid ahead')).toBe(day(1));

    // One that started with an amount keeps its date.
    const opened = await openIn('Opened', 5_00);
    const refused = await post({
      ...entry,
      date: day(20),
      type: 'expense',
      categoryId: food(),
      part: { accountId: opened.id, amount: 1 },
    });
    expect([refused.status, refused.body.error?.field]).toEqual([400, 'date']);
    expect(await start('Opened')).toBe(day(1, LAST));
  });
});

describe('locked months', () => {
  it('refuse both rows, but labels reach both', async () => {
    const { bank, owed, txn } = await shared();
    const trip = await label('Trip');
    await close(PREV);
    const before = await stored();
    const part = { accountId: owed.id, amount: 100_00 };
    const requests = [
      await patch(txn.id, { part: null }),
      await patch(txn.id, { part }),
      await patch(txn.id, { date: day(3, LAST) }),
      await remove(txn.id),
      await post({
        type: 'expense',
        accountId: bank.id,
        amount: 100_00,
        baseRate: RATE,
        categoryId: food(),
        part,
      }),
    ];
    expect(requests.map((r) => r.status)).toEqual([409, 409, 409, 409, 409]);
    expect(await stored()).toEqual(before);

    const labelled = await api<Txn>('PUT', `/transactions/${txn.id}/labels`, { labelIds: [trip] });
    expect(labelled.status).toBe(200);
    expect(labelled.body.labels.map((l) => l.name)).toEqual(['Trip']);
    expect((await list(`accountId=${owed.id}`))[0]!.labels.map((l) => l.name)).toEqual(['Trip']);
    const byLabel = await report(`from=${PREV}&to=${PREV}`);
    expect(byLabel.labels).toEqual([{ labelId: trip, name: 'Trip', amount: 2_500_00 }]);
    await api('PUT', `/transactions/${txn.id}/labels`, { labelIds: [] });
    expect((await report(`from=${PREV}&to=${PREV}`)).labels).toEqual([]);
  });

  it('a lock stores the filled balance, an unlock forgets it, an entered one stays', async () => {
    const { bank, owed, txn } = await shared();
    const snapshotOf = (accountId: string) =>
      env.DB.prepare(
        `SELECT balance FROM account_snapshots
         WHERE month = ? AND account_id = ? AND deleted_at IS NULL`,
      )
        .bind(PREV, accountId)
        .first<{ balance: number }>();
    const put = (accountId: string, balance: number) =>
      api<LiveMonthDetail>('PUT', `/months/${PREV}/snapshots`, {
        balances: [{ accountId, balance }],
      });
    const rowOf = (d: LiveMonthDetail) => d.tally.accounts.find((a) => a.accountId === owed.id)!;
    const lock = () => api<LiveMonthDetail>('POST', `/months/${PREV}/lock`, {});

    const draft = await put(bank.id, 700_00);
    expect(rowOf(draft.body)).toMatchObject({ actual: 200_00, unaccounted: 0, filled: true });
    expect(draft.body).toMatchObject({ canLock: true, lockBlockers: [] });
    const locked = await lock();
    expect(locked.status).toBe(200);
    expect(rowOf(locked.body)).toMatchObject({ actual: 200_00, filled: true });
    expect(await snapshotOf(owed.id)).toEqual({ balance: 200_00 });

    await api('POST', `/months/${PREV}/unlock`, { reason: 'Another share' });
    expect(await snapshotOf(owed.id)).toBeNull();
    expect(await snapshotOf(bank.id)).toEqual({ balance: 700_00 });
    await patch(txn.id, { part: { accountId: owed.id, amount: 250_00 } });
    const again = await lock();
    expect(rowOf(again.body)).toMatchObject({ actual: 250_00, filled: true });
    expect(await snapshotOf(owed.id)).toEqual({ balance: 250_00 });

    await api('POST', `/months/${PREV}/unlock`, { reason: 'Entered by hand' });
    const entered = await put(owed.id, 240_00);
    expect(rowOf(entered.body)).toMatchObject({ actual: 240_00, unaccounted: 10_00 });
    expect(rowOf(entered.body).filled).toBeUndefined();
    await lock();
    await api('POST', `/months/${PREV}/unlock`, { reason: 'Again' });
    expect(await snapshotOf(owed.id)).toEqual({ balance: 240_00 });
    // Its gap can be recorded like any other.
    const gap = await api<Txn>('POST', `/months/${PREV}/adjustments`, { accountId: owed.id });
    expect(gap.body).toMatchObject({ type: 'expense', categoryId: UNACCOUNTED_ID, amount: 10_00 });
  });
});

describe('the Inbox', () => {
  async function message(body = 'Spent AED 300.00 at DINER') {
    await api('POST', '/inbox', { messages: [{ body }] });
    const { messages } = (await api<InboxResponse>('GET', '/inbox')).body;
    return messages.find((m) => m.body === body)!.id;
  }

  it('confirms with a part and a new balance, and Undo takes both rows', async () => {
    const bank = await bankIn('AED', { openingBalance: 1_000_00 });
    const id = await message();
    const owedId = newId();
    const transaction = {
      id: newId(),
      date: day(10),
      type: 'expense',
      accountId: bank.id,
      amount: 300_00,
      baseRate: RATE,
      categoryId: food(),
      merchant: 'DINER',
      part: { id: newId(), accountId: owedId, amount: 300_00 },
      newOwed: { id: owedId, name: 'Test Co', currency: 'AED' },
    };
    const body = { messageIds: [id], transaction };
    const confirmed = await api<Txn>('POST', '/inbox/confirm', body);
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201);
    expect(confirmed.body).toMatchObject({
      type: 'expense',
      source: 'sms',
      part: { id: transaction.part.id, accountId: owedId, amount: 300_00 },
    });
    expect((await linkedOf(transaction.id))[0]).toMatchObject({ source: 'sms' });
    expect((await spending()).total).toBe(0);
    expect(await api<Txn>('POST', '/inbox/confirm', body)).toEqual({
      status: 200,
      body: confirmed.body,
    });
    expect(await count('transactions')).toBe(2);
    expect(await count('message_events')).toBe(1);

    const undone = await api('POST', '/inbox/unconfirm', { transactionIds: [transaction.id] });
    expect(undone).toMatchObject({ status: 200, body: { unconfirmed: 1 } });
    expect((await stored()).every((r) => r.deleted_at !== null)).toBe(true);
    // The balance stays, settled.
    expect(await balances()).toEqual({ 'Bank AED': 1_000_00, 'Test Co': 0 });
  });

  it('refuses Undo once the part was changed, and merging into a linked entry', async () => {
    const bank = await bankIn('AED');
    const owed = await owedIn();
    const id = await message();
    const { body: txn } = await api<Txn>('POST', '/inbox/confirm', {
      messageIds: [id],
      transaction: {
        date: day(10),
        type: 'expense',
        accountId: bank.id,
        amount: 300_00,
        baseRate: RATE,
        categoryId: food(),
        part: { accountId: owed.id, amount: 100_00 },
      },
    });
    const later = await message('Another message');
    const merge = (transactionId: string) =>
      api<Txn>('POST', '/inbox/merge', { messageIds: [later], transactionId });
    const refused = await merge(txn.part!.id);
    expect([refused.status, refused.body.error?.field]).toEqual([409, 'transactionId']);

    await patch(txn.id, { part: { accountId: owed.id, amount: 150_00 } });
    const undo = await api<Err>('POST', '/inbox/unconfirm', { transactionIds: [txn.id] });
    expect(undo.status).toBe(409);
    expect((await linkedOf(txn.id))[0]).toMatchObject({ amount: 150_00 });
    const linkedUndo = await api('POST', '/inbox/unconfirm', { transactionIds: [txn.part!.id] });
    expect(linkedUndo.status).toBe(409);
    expect((await merge(txn.id)).body).toMatchObject({ id: txn.id, part: { amount: 150_00 } });
  });

  it('Confirm all ready refuses a part and a new balance, writing nothing', async () => {
    const bank = await bankIn('AED');
    const owed = await owedIn();
    const id = await message();
    const transaction = {
      date: day(10),
      type: 'expense',
      accountId: bank.id,
      amount: 300_00,
      categoryId: food(),
    };
    const send = (over: Body) =>
      api<Err>('POST', '/inbox/confirm-many', {
        items: [{ messageIds: [id], transaction: { ...transaction, ...over } }],
      });
    const part = await send({ part: { accountId: owed.id, amount: 1 } });
    expect([part.status, part.body.error?.field]).toEqual([400, 'part']);
    const made = await send({ newOwed: { id: newId(), name: 'Ravi', currency: 'AED' } });
    expect([made.status, made.body.error?.field]).toEqual([400, 'newOwed']);
    expect(await count('transactions')).toBe(0);
  });
});

describe('statements', () => {
  const head = (accountId: string) => ({
    id: newId(),
    accountId,
    parser: 'sample',
    parserVersion: 1,
    fileHash: 'a'.repeat(64),
    from: day(1),
    to: lastDayOfMonth(PREV),
    opening: 0,
    closing: 0,
    rowCount: 1,
  });
  const line = (amount: number) => ({
    fingerprint: `${day(10)}|${amount}|x|1`,
    date: day(10),
    amount,
    balance: null,
    description: 'SAMPLE ROW',
    refNo: null,
  });
  const send = (accountId: string, row: Body) =>
    api<Err & { matched?: number }>('POST', '/statements/import', {
      import: head(accountId),
      rows: [row],
    });

  it('a bank row links to the whole payment, never to its linked entry', async () => {
    const spent = await shared();
    const matchRow = (transactionId: string, amount: number) => ({
      ...line(amount),
      action: 'match',
      transactionId,
    });
    expect(await send(spent.bank.id, matchRow(spent.txn.id, -300_00))).toMatchObject({
      status: 201,
      body: { matched: 1 },
    });
    const linked = await send(spent.owed.id, matchRow(spent.txn.part!.id, 200_00));
    expect(linked.status).toBe(404);

    const income = await post({
      type: 'income',
      accountId: spent.bank.id,
      amount: 500_00,
      baseRate: RATE,
      categoryId: salary(),
      part: { accountId: spent.owed.id, amount: 200_00 },
    });
    expect((await send(spent.bank.id, matchRow(income.body.id, 500_00))).status).toBe(201);
  });

  it('an import refuses a part, moves the start of a balance, and is undone', async () => {
    const bank = await bankIn('INR');
    const owed = await owedIn('Ravi', 'INR', { openingDate: day(1, LAST) });
    const add = (over: Body) => ({
      ...line(-100_00),
      action: 'add',
      transaction: { id: newId(), date: day(10), accountId: bank.id, amount: 100_00, ...over },
    });
    const refused = await send(
      bank.id,
      add({ type: 'expense', categoryId: food(), part: { accountId: owed.id, amount: 1 } }),
    );
    expect([refused.status, refused.body.error?.field]).toEqual([400, 'rows.0.transaction.part']);

    const body = {
      import: head(bank.id),
      rows: [add({ type: 'transfer', counterAccountId: owed.id })],
    };
    expect((await api('POST', '/statements/import', body)).status).toBe(201);
    expect((await accountNamed('Ravi'))[0]).toMatchObject({
      openingDate: day(1),
      balance: 100_00,
    });
    const undone = await api('POST', `/statements/${body.import.id}/undo`);
    expect(undone).toEqual({ status: 200, body: { undone: 1 } });
    expect((await balances()).Ravi).toBe(0);
  });

  it('Undo is refused once an added payment got an owed part', async () => {
    const bank = await bankIn('INR');
    const owed = await owedIn('Ravi', 'INR');
    const id = newId();
    const body = {
      import: head(bank.id),
      rows: [
        {
          ...line(-100_00),
          action: 'add',
          transaction: {
            id,
            date: day(10),
            type: 'expense',
            accountId: bank.id,
            amount: 100_00,
            categoryId: food(),
          },
        },
      ],
    };
    expect((await api('POST', '/statements/import', body)).status).toBe(201);
    await patch(id, { part: { accountId: owed.id, amount: 40_00 } });
    expect((await api('POST', `/statements/${body.import.id}/undo`)).status).toBe(409);
    expect((await stored()).every((r) => r.deleted_at === null)).toBe(true);
  });
});

it('a save with a part takes few queries', async () => {
  const bank = await bankIn('AED');
  const labelIds = [await label('Trip'), await label('Event')];
  const owedId = newId();
  const send = async (method: string, path: string, body?: Body) => {
    const { DB, seen } = countingDb();
    const res = await app.request(
      `/api${path}`,
      {
        method,
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      },
      { ...env, DB },
    );
    expect(res.status).toBeLessThan(300);
    return { queries: seen.queries, body: (await res.json()) as Transaction };
  };
  const created = await send('POST', '/transactions', {
    id: newId(),
    date: day(10),
    type: 'expense',
    accountId: bank.id,
    amount: 300_00,
    categoryId: food(),
    labelIds,
    part: { id: newId(), accountId: owedId, amount: 200_00 },
    newOwed: { id: owedId, name: 'Test Co', currency: 'AED' },
  });
  const edited = await send('PATCH', `/transactions/${created.body.id}`, {
    amount: 400_00,
    labelIds: labelIds.slice(1),
    part: { accountId: owedId, amount: 300_00 },
  });
  const listed = await send('GET', `/transactions?month=${PREV}&limit=1000`);
  console.log(`Queries: create ${created.queries}, edit ${edited.queries}, list ${listed.queries}`);
  expect(created.queries).toBeLessThan(20);
  expect(edited.queries).toBeLessThan(15);
  expect(listed.queries).toBe(1);
});
