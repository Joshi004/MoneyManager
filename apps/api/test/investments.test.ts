import type {
  InstrumentWithFolios,
  LiveMonthDetail,
  SpendingResponse,
  Transaction,
} from '@mm/core';
import { addMonths, currentMonth, newId } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY, MONTH, api, categoryId, createAccount, createTxn } from './helpers';

// Phase 7.6: investments, redemptions and dividends as transactions (SPEC §6.6, v0.12).
// Synthetic data only. Quantities × 1000, prices × 10⁴, amounts in paise.

const T = '2026-01-01T00:00:00.000Z';
const F_ALPHA = '01900000-0000-7000-8000-0000000000b1';
type Err = { error?: { code: string; message: string; field?: string } };
type Txn = Transaction & Err;

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

/** A stock (Alpha, one Broker folio with 10 shares at ₹100 opened in November) and a fund (two folios). */
async function seedInstruments() {
  await run(
    `INSERT INTO instruments (id, type, name, symbol, amfi_code, sector, currency, created_at, updated_at) VALUES
      ('01900000-0000-7000-8000-0000000000a1', 'equity', 'Alpha Mills', 'ALPHA', NULL, 'Metals', 'INR', ?1, ?1),
      ('01900000-0000-7000-8000-0000000000a2', 'mf', 'Fund One', NULL, '100001', 'Flexi Cap', 'INR', ?1, ?1)`,
    T,
  );
  await run(
    `INSERT INTO folios (id, instrument_id, platform, status, created_at, updated_at) VALUES
      ('01900000-0000-7000-8000-0000000000b1', '01900000-0000-7000-8000-0000000000a1', 'Broker', 'active', ?1, ?1),
      ('01900000-0000-7000-8000-0000000000b2', '01900000-0000-7000-8000-0000000000a2', 'Platform A', 'active', ?1, ?1),
      ('01900000-0000-7000-8000-0000000000b3', '01900000-0000-7000-8000-0000000000a2', 'Old app', 'inactive', ?1, ?1)`,
    T,
  );
  await run(
    `INSERT INTO trades (id, folio_id, date, kind, quantity, price, amount, created_at, updated_at)
     VALUES ('01900000-0000-7000-8000-0000000000c1', '01900000-0000-7000-8000-0000000000b1', '2026-11-02', 'opening', 10000, 1000000, 100000, ?1, ?1)`,
    T,
  );
}

const instruments = async () => (await api<InstrumentWithFolios[]>('GET', '/instruments')).body;
const folioOf = async (id: string) =>
  (await instruments()).flatMap((i) => i.folios).find((f) => f.id === id)!;
const balanceOf = async (id: string) =>
  (await api<{ id: string; balance: number }[]>('GET', '/accounts')).body.find((a) => a.id === id)!
    .balance;
const liveTrades = async (transactionId: string) =>
  (
    await env.DB.prepare(
      'SELECT kind, quantity, price, amount, charges, folio_id AS folioId FROM trades WHERE transaction_id = ? AND deleted_at IS NULL',
    )
      .bind(transactionId)
      .all()
  ).results;

let bank: { id: string };
beforeEach(async () => {
  for (const table of [
    'trades',
    'prices',
    'transaction_labels',
    'transactions',
    'folios',
    'instruments',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
  ]) {
    await run(`DELETE FROM ${table}`);
  }
  await seedInstruments();
  bank = await createAccount({ openingDate: '2026-01-01' });
});

const buy = (over: Record<string, unknown> = {}) =>
  createTxn({
    type: 'investment',
    accountId: bank.id,
    folioId: '01900000-0000-7000-8000-0000000000b1',
    amount: 520_00,
    quantity: 4_000,
    charges: 20_00,
    ...over,
  }) as Promise<{ status: number; body: Txn }>;
const sell = (over: Record<string, unknown> = {}) =>
  createTxn({
    type: 'redemption',
    accountId: bank.id,
    folioId: '01900000-0000-7000-8000-0000000000b1',
    amount: 1_480_00,
    quantity: 10_000,
    charges: 20_00,
    ...over,
  }) as Promise<{ status: number; body: Txn }>;

describe('GET /api/instruments', () => {
  it('lists instruments with their folios and what each holds now', async () => {
    const list = await instruments();
    expect(list.map((i) => i.name)).toEqual(['Alpha Mills', 'Fund One']);
    expect(list[0]!.folios).toEqual([
      {
        id: '01900000-0000-7000-8000-0000000000b1',
        platform: 'Broker',
        folioNumber: null,
        status: 'active',
        quantity: 10_000,
        cost: 1_000_00,
        pendingCost: 0,
        pendingBuys: 0,
      },
    ]);
    expect(list[1]!.folios.map((f) => [f.platform, f.status])).toEqual([
      ['Old app', 'inactive'],
      ['Platform A', 'active'],
    ]);
  });
});

describe('an investment', () => {
  it('records the buy: cost without charges, the bank balance drops by the whole amount', async () => {
    const res = await buy();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'investment',
      instrumentId: '01900000-0000-7000-8000-0000000000a1',
      folioId: '01900000-0000-7000-8000-0000000000b1',
      quantity: 4_000,
      charges: 20_00,
      categoryId: null,
      baseAmount: 520_00,
    });
    expect(await liveTrades(res.body.id)).toEqual([
      {
        kind: 'buy',
        quantity: 4_000,
        price: 125_0000,
        amount: 500_00,
        charges: 20_00,
        folioId: '01900000-0000-7000-8000-0000000000b1',
      },
    ]);
    expect(await balanceOf(bank.id)).toBe(100_000_00 - 520_00);
    expect(await folioOf('01900000-0000-7000-8000-0000000000b1')).toMatchObject({
      quantity: 14_000,
      cost: 1_500_00,
    });
    // Reading it back carries the trade's fields.
    const one = await api<Txn>('GET', `/transactions/${res.body.id}`);
    expect(one.body).toMatchObject({
      folioId: '01900000-0000-7000-8000-0000000000b1',
      quantity: 4_000,
      charges: 20_00,
    });
  });

  it("is neither spending nor income in the month's totals", async () => {
    await buy();
    await createTxn({
      type: 'income',
      accountId: bank.id,
      amount: 30_00,
      categoryId: categoryId('Dividend'),
      instrumentId: '01900000-0000-7000-8000-0000000000a1',
    });
    const report = (
      await api<{ months: { income: number | null; spending: number }[] }>(
        'GET',
        `/reports?from=${MONTH}&to=${MONTH}`,
      )
    ).body;
    expect(report.months[0]).toMatchObject({ income: 30_00, spending: 0 });
    expect((await api<SpendingResponse>('GET', `/spending?month=${MONTH}`)).body.total).toBe(0);
  });

  it('a fund buy can leave its units pending, entered later by editing it', async () => {
    const res = await buy({
      folioId: '01900000-0000-7000-8000-0000000000b2',
      amount: 5_000_00,
      quantity: null,
      charges: null,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      instrumentId: '01900000-0000-7000-8000-0000000000a2',
      quantity: null,
    });
    expect(await folioOf('01900000-0000-7000-8000-0000000000b2')).toMatchObject({
      quantity: 0,
      pendingCost: 5_000_00,
      pendingBuys: 1,
    });

    const edited = await api<Txn>('PATCH', `/transactions/${res.body.id}`, { quantity: 123_456 });
    expect(edited.status).toBe(200);
    expect(edited.body.quantity).toBe(123_456);
    expect(await folioOf('01900000-0000-7000-8000-0000000000b2')).toMatchObject({
      quantity: 123_456,
      cost: 5_000_00,
      pendingBuys: 0,
    });
    expect(await liveTrades(res.body.id)).toHaveLength(1);
  });

  it.each([
    [{ quantity: null }, 'quantity', 'Enter the number of shares'],
    [{ folioId: null }, 'folioId', 'Choose the holding'],
    [
      { folioId: '01900000-0000-7000-8000-0000000000b3', quantity: 1_000 },
      'folioId',
      'Fund One (Old app) is inactive: no new money goes into it',
    ],
    [{ charges: 520_00 }, 'charges', 'Charges must be less than the amount'],
  ])('rejects %j', async (over, field, message) => {
    const res = await buy(over);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ field, message });
  });

  it("needs an account in the instrument's currency", async () => {
    const aed = await createAccount({
      name: 'Mashreq',
      currency: 'AED',
      openingDate: '2026-01-01',
    });
    const res = await buy({ accountId: aed.id });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ field: 'accountId' });
  });

  it('counts its trade only while confirmed, and drops it when the type changes', async () => {
    // A pending buy keeps its folio and quantity, but the holding doesn't count it yet.
    const pending = await buy({ status: 'pending' });
    expect(pending.body).toMatchObject({ folioId: F_ALPHA, quantity: 4_000 });
    expect(await folioOf(F_ALPHA)).toMatchObject({ quantity: 10_000 });
    const confirmed = await api<Txn>('PATCH', `/transactions/${pending.body.id}`, {
      status: 'confirmed',
    });
    expect(confirmed.status).toBe(200);
    expect(await folioOf(F_ALPHA)).toMatchObject({ quantity: 14_000 });
    expect(await liveTrades(pending.body.id)).toHaveLength(1);

    const asExpense = await api<Txn>('PATCH', `/transactions/${pending.body.id}`, {
      type: 'expense',
      categoryId: categoryId('Food'),
    });
    expect(asExpense.status).toBe(200);
    expect(asExpense.body).toMatchObject({ instrumentId: null, folioId: null, quantity: null });
    expect(await liveTrades(pending.body.id)).toEqual([]);
    expect(await folioOf('01900000-0000-7000-8000-0000000000b1')).toMatchObject({
      quantity: 10_000,
    });
  });
});

describe('a redemption', () => {
  it('records the sell: proceeds include the charges, the bank balance rises by the amount', async () => {
    const res = await sell();
    expect(res.status).toBe(201);
    expect(await liveTrades(res.body.id)).toEqual([
      {
        kind: 'sell',
        quantity: 10_000,
        price: 150_0000,
        amount: 1_500_00,
        charges: 20_00,
        folioId: '01900000-0000-7000-8000-0000000000b1',
      },
    ]);
    expect(await balanceOf(bank.id)).toBe(100_000_00 + 1_480_00);
    expect(await folioOf('01900000-0000-7000-8000-0000000000b1')).toMatchObject({
      quantity: 0,
      cost: 0,
    });
  });

  it('refuses selling more than is held on the date', async () => {
    const res = await sell({ quantity: 12_000 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      field: 'quantity',
      message: `That's more than the 10 units held in Alpha Mills (Broker) on ${DAY}`,
    });
    // Before the opening date, nothing is held.
    const early = await sell({ date: '2026-10-01', quantity: 1_000 });
    expect(early.body.error?.message).toContain('the 0 units held');
  });

  it('refuses deleting or shrinking a buy that a later sell needs', async () => {
    const b = await buy({ date: '2026-12-05' });
    const s = await sell({ date: '2026-12-20', quantity: 14_000 });
    expect(s.status).toBe(201);
    const del = await api<Err>('DELETE', `/transactions/${b.body.id}`);
    expect(del.status).toBe(400);
    expect(del.body.error?.message).toBe(
      'A later sell from Alpha Mills (Broker) needs these units: change or delete that sell first',
    );
    const shrink = await api<Err>('PATCH', `/transactions/${b.body.id}`, { quantity: 1_000 });
    expect(shrink.status).toBe(400);

    // Deleting the sell first works, and its trade goes with it.
    expect((await api('DELETE', `/transactions/${s.body.id}`)).status).toBe(204);
    expect(await liveTrades(s.body.id)).toEqual([]);
    expect((await api('DELETE', `/transactions/${b.body.id}`)).status).toBe(204);
    expect(await folioOf('01900000-0000-7000-8000-0000000000b1')).toMatchObject({
      quantity: 10_000,
      cost: 1_000_00,
    });
  });

  it('can sell from an inactive folio', async () => {
    await run(
      `INSERT INTO trades (id, folio_id, date, kind, quantity, price, amount, created_at, updated_at)
       VALUES ('01900000-0000-7000-8000-0000000000c2', '01900000-0000-7000-8000-0000000000b3', '2026-11-02', 'opening', 5000, 200000, 100000, ?1, ?1)`,
      T,
    );
    const res = await sell({
      folioId: '01900000-0000-7000-8000-0000000000b3',
      quantity: 5_000,
      amount: 1_100_00,
      charges: null,
    });
    expect(res.status).toBe(201);
  });
});

describe('a dividend', () => {
  it('is income linked to the instrument', async () => {
    const res = await createTxn({
      type: 'income',
      accountId: bank.id,
      amount: 45_00,
      categoryId: categoryId('Dividend'),
      instrumentId: '01900000-0000-7000-8000-0000000000a1',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      instrumentId: '01900000-0000-7000-8000-0000000000a1',
      folioId: null,
    });
    const missing = await createTxn({
      type: 'income',
      accountId: bank.id,
      amount: 45_00,
      categoryId: categoryId('Dividend'),
      instrumentId: '01900000-0000-7000-8000-000000000999',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toMatchObject({ field: 'instrumentId' });
  });
});

describe('the month tally', () => {
  // A month that has ended, so its tally is complete.
  const LAST = addMonths(currentMonth(), -1);

  it('counts investments and redemptions as net invested, and the profit booked', async () => {
    await run(
      `UPDATE trades SET date = ? WHERE id = '01900000-0000-7000-8000-0000000000c1'`,
      `${addMonths(LAST, -1)}-02`,
    );
    await buy({ date: `${LAST}-05` }); // 4 more at ₹125: 14 shares for ₹1,500
    await sell({ date: `${LAST}-20`, quantity: 7_000 }); // proceeds ₹1,500 for half the cost (₹750)
    const d = (await api<LiveMonthDetail>('GET', `/months/${LAST}`)).body;
    expect(d.tally.totals).toMatchObject({
      netInvested: 520_00 - 1_480_00,
      income: 0,
      countedExpense: 0,
    });
    expect(d.tally.legacy.realizedPassiveIncome).toBe(750_00);
  });
});

describe('a buy sent twice (SPEC v0.53)', () => {
  it('is recorded once, with one trade', async () => {
    const id = newId();
    const first = await buy({ id });
    expect(first.status).toBe(201);
    const again = await buy({ id });
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await liveTrades(id)).toHaveLength(1);
    expect(await folioOf(F_ALPHA)).toMatchObject({ quantity: 14_000 });
  });
});
