import {
  addMonths,
  indiaToday,
  lastDayOfMonth,
  monthOf,
  type InstrumentDetail,
  type PortfolioView,
  type Transaction,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn } from './helpers';

// Phase 7.7: the portfolio screen's API (SPEC §6.6 "Portfolio screen", v0.13).
// Synthetic data only. Quantities × 1000, prices × 10⁴, amounts in paise.

const T = '2026-01-01T00:00:00.000Z';
const I_ALPHA = '01900000-0000-7000-8000-0000000000a1';
const I_FUND = '01900000-0000-7000-8000-0000000000a2';
const F_ALPHA = '01900000-0000-7000-8000-0000000000b1';
const F_FUND = '01900000-0000-7000-8000-0000000000b2';
const TR_IMPORTED = '01900000-0000-7000-8000-0000000000c1';
type Err = { error?: { code: string; message: string; field?: string } };

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

/**
 * Alpha: 10 shares at ₹100 (an imported opening), priced ₹150. Fund One: 100 units at ₹10 in
 * Platform A, priced ₹12. So equity 1000 → 1500, funds 1000 → 1200.
 */
async function seed() {
  await run(
    `INSERT INTO import_batches (id, kind, source_hashes_json, started_at, status, created_at, updated_at)
     VALUES ('01900000-0000-7000-8000-0000000000e1', 'portfolio', '{}', ?1, 'applied', ?1, ?1)`,
    T,
  );
  await run(
    `INSERT INTO instruments (id, type, name, symbol, amfi_code, sector, currency, import_batch_id, created_at, updated_at) VALUES
      (?2, 'equity', 'Alpha Mills', 'ALPHA', NULL, 'Metals', 'INR', '01900000-0000-7000-8000-0000000000e1', ?1, ?1),
      (?3, 'mf', 'Fund One', NULL, '100001', 'Flexi Cap', 'INR', NULL, ?1, ?1)`,
    T,
    I_ALPHA,
    I_FUND,
  );
  await run(
    `INSERT INTO folios (id, instrument_id, platform, status, created_at, updated_at) VALUES
      (?2, ?3, 'Broker', 'active', ?1, ?1),
      (?4, ?5, 'Platform A', 'active', ?1, ?1)`,
    T,
    F_ALPHA,
    I_ALPHA,
    F_FUND,
    I_FUND,
  );
  await run(
    `INSERT INTO trades (id, folio_id, date, kind, quantity, price, amount, import_batch_id, created_at, updated_at) VALUES
      (?2, ?3, '2026-01-05', 'opening', 10000, 1000000, 100000, '01900000-0000-7000-8000-0000000000e1', ?1, ?1),
      ('01900000-0000-7000-8000-0000000000c2', ?4, '2026-01-05', 'opening', 100000, 100000, 100000, NULL, ?1, ?1)`,
    T,
    TR_IMPORTED,
    F_ALPHA,
    F_FUND,
  );
  await run(
    `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at) VALUES
      ('01900000-0000-7000-8000-0000000000d1', ?2, '2026-01-31', 1500000, 'sheet', ?1, ?1),
      ('01900000-0000-7000-8000-0000000000d3', ?3, '2026-01-31', 120000, 'sheet', ?1, ?1)`,
    T,
    I_ALPHA,
    I_FUND,
  );
}

const lockMonth = (month: string, kind: 'full' | 'snapshot_only' = 'full') =>
  run(
    `INSERT INTO month_closes (id, month, status, kind, created_at, updated_at)
     VALUES (?1, ?2, 'locked', ?3, ?4, ?4)`,
    `01900000-0000-7000-8000-${month.replace('-', '')}000000`.slice(0, 36),
    month,
    kind,
    T,
  );

const portfolio = async () => (await api<PortfolioView>('GET', '/portfolio')).body;
const detail = async (id: string) =>
  (await api<InstrumentDetail & Err>('GET', `/instruments/${id}`)).body;
const alpha = async () => (await portfolio()).holdings.find((h) => h.instrumentId === I_ALPHA)!;

let bank: { id: string };
beforeEach(async () => {
  for (const table of [
    'trades',
    'month_prices',
    'prices',
    'transaction_labels',
    'transactions',
    'folios',
    'instruments',
    'import_batches',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
  ]) {
    await run(`DELETE FROM ${table}`);
  }
  await seed();
  bank = await createAccount({ openingDate: '2026-01-01' });
});

describe('GET /api/portfolio', () => {
  it('holdings at their latest price, totals by type, shares and allocation', async () => {
    const p = await portfolio();
    expect(p.currency).toBe('INR');
    expect(p.totals.equity).toMatchObject({ invested: 1_000_00, currentValue: 1_500_00 });
    expect(p.totals.mf).toMatchObject({ invested: 1_000_00, currentValue: 1_200_00 });
    expect(p.totals.all).toMatchObject({
      invested: 2_000_00,
      currentValue: 2_700_00,
      unrealizedPnl: 700_00,
      growthBp: 3500,
      complete: true,
    });
    const a = await alpha();
    expect(a).toMatchObject({
      symbol: 'ALPHA',
      archived: false,
      price: 1_500_000,
      priceDate: '2026-01-31',
      priceSource: 'sheet',
      dividends: 0,
      active: true,
    });
    expect(a.valuation.averagePrice).toBe(1_000_000);
    expect(a.shares.currentOfPortfolioBp).toBe(5556); // 1500 / 2700
    expect(p.byType.map((s) => s.key)).toEqual(['equity', 'mf']);
  });

  it('counts confirmed dividends linked to the instrument', async () => {
    await createTxn({
      type: 'income',
      accountId: bank.id,
      categoryId: categoryId('Dividend'),
      instrumentId: I_ALPHA,
      amount: 25_00,
      date: '2026-02-01',
    });
    expect((await alpha()).dividends).toBe(25_00);
    expect((await detail(I_ALPHA)).dividendsTotal).toBe(25_00);
  });
});

describe('instruments and folios', () => {
  it('adds an instrument with its first folio, and refuses a duplicate symbol', async () => {
    const res = await api<InstrumentDetail & Err>('POST', '/instruments', {
      type: 'equity',
      name: 'Gamma Power',
      symbol: ' gamma ',
      sector: 'Power',
      platform: 'Broker',
    });
    expect(res.status).toBe(201);
    expect(res.body.instrument).toMatchObject({ symbol: 'GAMMA', imported: false });
    expect(res.body.holding.folios.map((f) => f.platform)).toEqual(['Broker']);

    const dup = await api<Err>('POST', '/instruments', {
      type: 'equity',
      name: 'Alpha again',
      symbol: 'ALPHA',
      sector: 'Metals',
      platform: 'Broker',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({ field: 'symbol' });

    const noSector = await api<Err>('POST', '/instruments', {
      type: 'equity',
      name: 'Delta',
      symbol: 'DELTA',
      sector: 'Gaming',
      platform: 'Broker',
    });
    expect(noSector.status).toBe(400);
    const fund = await api<Err>('POST', '/instruments', {
      type: 'mf',
      name: 'Fund Two',
      amfiCode: '100001',
      sector: 'Small Cap',
      platform: 'Platform A',
    });
    expect(fund.status).toBe(409);
  });

  it('adds and edits folios; a platform is unique per instrument', async () => {
    const add = await api<{ id: string } & Err>('POST', '/folios', {
      instrumentId: I_FUND,
      platform: 'Old app',
      status: 'inactive',
    });
    expect(add.status).toBe(201);
    const dup = await api<Err>('POST', '/folios', { instrumentId: I_FUND, platform: 'platform a' });
    expect(dup.status).toBe(409);
    const edit = await api<{ status: string; folioNumber: string }>(
      'PATCH',
      `/folios/${add.body.id}`,
      { status: 'active', folioNumber: '12345/67' },
    );
    expect(edit.body).toMatchObject({ status: 'active', folioNumber: '12345/67' });
  });

  it('archives only when nothing is held', async () => {
    const held = await api<Err>('POST', `/instruments/${I_ALPHA}/archive`);
    expect(held.status).toBe(400);
    expect(held.body.error?.message).toBe('Alpha Mills is still held: sell it first');

    const sold = await createTxn({
      type: 'redemption',
      accountId: bank.id,
      folioId: F_ALPHA,
      amount: 1_500_00,
      quantity: 10_000,
      date: '2026-02-02',
    });
    expect(sold.status).toBe(201);
    const ok = await api<InstrumentDetail>('POST', `/instruments/${I_ALPHA}/archive`);
    expect(ok.status).toBe(200);
    expect(ok.body.instrument.archivedAt).not.toBeNull();
    expect((await alpha()).archived).toBe(true);
    const back = await api<InstrumentDetail>('POST', `/instruments/${I_ALPHA}/unarchive`);
    expect(back.body.instrument.archivedAt).toBeNull();
  });

  it('a manual price becomes the current price, whatever its date (SPEC v0.17)', async () => {
    let res = await api<InstrumentDetail>('PUT', `/instruments/${I_ALPHA}/price`, {
      date: '2026-01-31',
      price: 2_000_000,
    });
    expect(res.status).toBe(200);
    expect(res.body.price).toEqual({ date: '2026-01-31', price: 2_000_000, source: 'manual' });
    expect((await alpha()).valuation.currentValue).toBe(2_000_00);

    // An earlier date still replaces it: the owner's entry is the last known price.
    res = await api<InstrumentDetail>('PUT', `/instruments/${I_ALPHA}/price`, {
      date: '2026-01-20',
      price: 1_800_000,
    });
    expect(res.body.price).toEqual({ date: '2026-01-20', price: 1_800_000, source: 'manual' });
    const { results } = await env.DB.prepare(
      'SELECT date, source, deleted_at FROM prices WHERE instrument_id = ?1',
    )
      .bind(I_ALPHA)
      .all();
    expect(results).toEqual([{ date: '2026-01-20', source: 'manual', deleted_at: null }]);
  });
});

describe('trades without a transaction', () => {
  it('a split doubles the units and keeps the cost', async () => {
    const res = await api<{ id: string }>('POST', '/trades', {
      kind: 'split',
      folioId: F_ALPHA,
      date: '2026-03-01',
      ratioFrom: 1,
      ratioTo: 2,
    });
    expect(res.status).toBe(201);
    const a = await alpha();
    expect(a.position).toMatchObject({ quantity: 20_000, cost: 1_000_00 });
    expect(a.valuation.averagePrice).toBe(500_000);
    const t = (await detail(I_ALPHA)).trades.find((x) => x.id === res.body.id)!;
    expect(t).toMatchObject({ source: 'manual', adjustmentKind: 'split', notes: 'Split 1 → 2' });

    // Edit it into a 1 → 3 split, then delete it.
    const edit = await api('PATCH', `/trades/${res.body.id}`, {
      kind: 'split',
      folioId: F_ALPHA,
      date: '2026-03-01',
      ratioFrom: 1,
      ratioTo: 3,
    });
    expect(edit.status).toBe(200);
    expect((await alpha()).position.quantity).toBe(30_000);
    expect((await api('DELETE', `/trades/${res.body.id}`)).status).toBe(204);
    expect((await alpha()).position.quantity).toBe(10_000);
  });

  it('an opening position and a correction', async () => {
    const opening = await api('POST', '/trades', {
      kind: 'opening',
      folioId: F_FUND,
      date: '2026-01-05',
      quantity: 50_000,
      price: 120_000,
    });
    expect(opening.status).toBe(201);
    const correction = await api('POST', '/trades', {
      kind: 'correction',
      folioId: F_FUND,
      date: '2026-01-06',
      quantity: -500,
      amount: 0,
      notes: 'Units on the statement',
    });
    expect(correction.status).toBe(201);
    const fund = (await portfolio()).holdings.find((h) => h.instrumentId === I_FUND)!;
    expect(fund.position).toMatchObject({ quantity: 149_500, cost: 1_600_00 });
  });

  it('imported trades and transaction trades are not changed here', async () => {
    const body = { kind: 'opening', folioId: F_ALPHA, date: '2026-01-05', quantity: 1, price: 1 };
    const imported = await api<Err>('PATCH', `/trades/${TR_IMPORTED}`, body);
    expect(imported.status).toBe(409);
    expect(imported.body.error?.message).toMatch(/portfolio import/);

    const buy = await createTxn({
      type: 'investment',
      accountId: bank.id,
      folioId: F_ALPHA,
      amount: 500_00,
      quantity: 5_000,
      date: '2026-02-01',
    });
    const tradeId = (await detail(I_ALPHA)).trades.find((t) => t.transactionId === buy.body.id)!.id;
    const del = await api<Err>('DELETE', `/trades/${tradeId}`);
    expect(del.status).toBe(409);
    expect(del.body.error?.message).toMatch(/investment or redemption/);
  });

  it('refuses a correction that a later sell needs', async () => {
    await createTxn({
      type: 'redemption',
      accountId: bank.id,
      folioId: F_ALPHA,
      amount: 1_200_00,
      quantity: 8_000,
      date: '2026-02-10',
    });
    const res = await api<Err>('POST', '/trades', {
      kind: 'correction',
      folioId: F_ALPHA,
      date: '2026-02-01',
      quantity: -5_000,
      amount: 0,
      notes: 'Fewer shares',
    });
    expect(res.status).toBe(400);
    expect(res.body.error?.message).toBe(
      'A later sell from Alpha Mills (Broker) needs these units: change or delete that sell first',
    );
  });

  it('refuses a change that alters the booked profit of a month locked in the app', async () => {
    await createTxn({
      type: 'redemption',
      accountId: bank.id,
      folioId: F_ALPHA,
      amount: 600_00,
      quantity: 4_000,
      date: '2026-03-10',
    });
    await lockMonth('2026-03');
    const correction = {
      kind: 'correction',
      folioId: F_ALPHA,
      date: '2026-02-01',
      quantity: 0,
      amount: 100_00,
      notes: 'Cost from the contract note',
    };
    const res = await api<Err>('POST', '/trades', correction);
    expect(res.status).toBe(409);
    expect(res.body.error?.message).toMatch(/^March 2026 is locked/);
    // After the locked sell: allowed.
    expect((await api('POST', '/trades', { ...correction, date: '2026-04-01' })).status).toBe(201);
  });
});

describe('PUT /api/transactions/:id/units', () => {
  const pendingBuy = (date: string) =>
    createTxn({
      type: 'investment',
      accountId: bank.id,
      folioId: F_FUND,
      amount: 1_000_00,
      date,
    }) as Promise<{ status: number; body: Transaction }>;

  it('enters the units of a pending fund buy, even in a locked month', async () => {
    const buy = await pendingBuy('2026-02-05');
    expect(buy.body.quantity).toBeNull();
    await lockMonth('2026-02');
    const res = await api<Transaction>('PUT', `/transactions/${buy.body.id}/units`, {
      quantity: 80_000,
    });
    expect(res.status).toBe(200);
    expect(res.body.quantity).toBe(80_000);
    const fund = (await portfolio()).holdings.find((h) => h.instrumentId === I_FUND)!;
    expect(fund.position).toMatchObject({ quantity: 180_000, pendingBuys: 0 });

    const again = await api<Err>('PUT', `/transactions/${buy.body.id}/units`, { quantity: 1 });
    expect(again.status).toBe(400);
  });

  it('refused when a sell in a locked month comes after it', async () => {
    const buy = await pendingBuy('2026-02-05');
    await createTxn({
      type: 'redemption',
      accountId: bank.id,
      folioId: F_FUND,
      amount: 600_00,
      quantity: 50_000,
      date: '2026-03-10',
    });
    await lockMonth('2026-03');
    const res = await api<Err>('PUT', `/transactions/${buy.body.id}/units`, { quantity: 80_000 });
    expect(res.status).toBe(409);
    expect(res.body.error?.message).toMatch(/^March 2026 is locked/);
  });

  it('an imported month locked with the sheet’s figures doesn’t block it', async () => {
    const buy = await pendingBuy('2026-02-05');
    await createTxn({
      type: 'redemption',
      accountId: bank.id,
      folioId: F_FUND,
      amount: 600_00,
      quantity: 50_000,
      date: '2026-03-10',
    });
    await lockMonth('2026-03', 'snapshot_only');
    const res = await api('PUT', `/transactions/${buy.body.id}/units`, { quantity: 80_000 });
    expect(res.status).toBe(200);
  });
});

// SPEC v0.42 (UX_PLAN U12): since month-end, realized P&L per period, the estimate for a missing
// current price, an instrument's month-end prices. Months are relative to today in India.
describe('since month-end, periods and estimates (v0.42)', () => {
  const TODAY = indiaToday(new Date());
  const M1 = addMonths(monthOf(TODAY), -1);
  const M2 = addMonths(monthOf(TODAY), -2);
  let n = 0;
  const monthPrice = (instrumentId: string, month: string, price: number, date: string | null) =>
    run(
      `INSERT INTO month_prices (id, month, instrument_id, price, price_date, source, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`,
      `01900000-0000-7000-8000-${String(900_000 + ++n).padStart(12, '0')}`,
      month,
      instrumentId,
      price,
      date,
      date ? 'fetched' : 'owner',
      T,
    );
  const fund = async () => (await portfolio()).holdings.find((h) => h.instrumentId === I_FUND)!;

  it('has no since-month-end figure before any month-end price is stored', async () => {
    const p = await portfolio();
    expect(p.monthEnd).toBeNull();
    expect(p.totals.all).toMatchObject({ sinceMonthEnd: null, sinceMonthEndComplete: false });
    expect((await alpha()).sinceMonthEnd).toBeNull();
    expect(p.periods?.fy.label).toMatch(/^FY \d{4}–\d{2}$/);
    expect(p.periods?.ytd).toEqual({
      from: `${TODAY.slice(0, 4)}-01-01`,
      to: TODAY,
      label: TODAY.slice(0, 4),
    });
  });

  it("measures from last month's end, a current price not newer standing in for a stored one", async () => {
    await monthPrice(I_ALPHA, M1, 1_200_000, `${M1}-27`);
    const p = await portfolio();
    expect(p.monthEnd).toEqual({ month: M1, date: lastDayOfMonth(M1) });
    // Alpha: 10 × (₹150 − ₹120). Fund One: its current price (31 Jan) is older than the month-end.
    expect((await alpha()).sinceMonthEnd).toBe(300_00);
    expect((await fund()).sinceMonthEnd).toBe(0);
    expect(p.totals.all).toMatchObject({ sinceMonthEnd: 300_00, sinceMonthEndComplete: true });
    // An instrument's page measures from the same month-end.
    const d = await detail(I_ALPHA);
    expect(d.monthEnd).toEqual(p.monthEnd);
    expect(d.holding.sinceMonthEnd).toBe(300_00);
    expect(p.totals.equity.sinceMonthEnd).toBe(300_00);
  });

  it('falls back to the month before when last month has no stored price', async () => {
    await monthPrice(I_ALPHA, M2, 1_000_000, null);
    const p = await portfolio();
    expect(p.monthEnd).toEqual({ month: M2, date: lastDayOfMonth(M2) });
    expect((await alpha()).sinceMonthEnd).toBe(500_00);
  });

  it('marks the total partial when a current price is newer than the month-end', async () => {
    await monthPrice(I_ALPHA, M1, 1_200_000, `${M1}-27`);
    await run(`UPDATE prices SET date = ?1 WHERE instrument_id = ?2`, TODAY, I_FUND);
    const p = await portfolio();
    expect((await fund()).sinceMonthEnd).toBeNull();
    expect(p.totals.mf).toMatchObject({ sinceMonthEnd: null, sinceMonthEndComplete: false });
    expect(p.totals.all).toMatchObject({ sinceMonthEnd: 300_00, sinceMonthEndComplete: false });
  });

  it('leaves since month-end unchanged after a buy at the current price', async () => {
    await monthPrice(I_ALPHA, M1, 1_200_000, `${M1}-27`);
    const before = await alpha();
    const buy = await createTxn({
      type: 'investment',
      accountId: bank.id,
      folioId: F_ALPHA,
      amount: 750_00, // 5 × ₹150, no charges
      quantity: 5_000,
      date: TODAY,
    });
    expect(buy.status).toBe(201);
    const after = await alpha();
    expect(after.valuation.invested).toBe(before.valuation.invested + 750_00);
    expect(after.sinceMonthEnd).toBe(before.sinceMonthEnd);
  });

  it('counts realized P&L in the financial year, the calendar year and all time', async () => {
    const { periods } = await portfolio();
    const fy = periods!.fy.from;
    const ytd = periods!.ytd.from;
    const dayBefore = (d: string) =>
      new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    // 100 more shares at ₹100 long ago, then four sells of 1 share at ₹200 (+₹100 each).
    const dates = [dayBefore(fy), fy, dayBefore(ytd), ytd];
    await run(
      `INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
       VALUES ('01900000-0000-7000-8000-000000000f00', ?1, '2020-01-01', 'opening', 100000, 1000000, ?2, ?2)`,
      F_ALPHA,
      T,
    );
    let k = 0;
    for (const date of dates) {
      await run(
        `INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'sell', 1000, 20000, ?4, ?4)`,
        `01900000-0000-7000-8000-000000000f0${++k}`,
        F_ALPHA,
        date,
        T,
      );
    }
    const inPeriod = (p: { from: string; to: string }) =>
      dates.filter((d) => d >= p.from && d <= p.to).length * 100_00;
    const p = await portfolio();
    const a = await alpha();
    expect(a.position.realizedPnl).toBe(400_00);
    expect(a.realizedFy).toBe(inPeriod(periods!.fy));
    expect(a.realizedYtd).toBe(inPeriod(periods!.ytd));
    expect(p.totals.all).toMatchObject({
      realizedPnl: 400_00,
      realizedFy: inPeriod(periods!.fy),
      realizedYtd: inPeriod(periods!.ytd),
    });
    const d = await detail(I_ALPHA);
    expect(d.holding.realizedFy).toBe(inPeriod(periods!.fy));
    expect(d.periods).toEqual(periods);
  });

  it('values a holding without a current price at its last month-end price, else at cost', async () => {
    await run(`DELETE FROM prices WHERE instrument_id = ?1`, I_ALPHA);
    const old = addMonths(monthOf(TODAY), -6);
    await monthPrice(I_ALPHA, addMonths(old, -1), 900_000, null);
    await monthPrice(I_ALPHA, old, 1_300_000, null);
    let p = await portfolio();
    expect(p.missingPrices).toEqual([I_ALPHA]);
    expect(await alpha()).toMatchObject({
      price: null,
      priceBasis: 'month_end',
      fallbackDate: lastDayOfMonth(old),
      sinceMonthEnd: null,
    });
    expect((await alpha()).valuation.currentValue).toBe(1_300_00);
    expect(p.totals.equity).toMatchObject({
      currentValue: 1_300_00,
      complete: false,
      estimated: 1,
    });
    expect(p.totals.all).toMatchObject({ currentValue: 2_500_00, estimated: 1 });

    await run(`DELETE FROM month_prices`);
    p = await portfolio();
    expect(await alpha()).toMatchObject({ priceBasis: 'cost', fallbackDate: null });
    expect(p.totals.equity).toMatchObject({
      currentValue: 1_000_00,
      unrealizedPnl: 0,
      estimated: 1,
    });
  });

  it("lists an instrument's month-end prices, the latest 24, oldest first", async () => {
    expect((await detail(I_ALPHA)).monthEndPrices).toEqual([]);
    for (let i = 1; i <= 26; i += 1) {
      await monthPrice(I_ALPHA, addMonths(monthOf(TODAY), -i), 1_000_000 + i, null);
    }
    await monthPrice(I_FUND, M1, 110_000, `${M1}-28`);
    const list = (await detail(I_ALPHA)).monthEndPrices;
    expect(list).toHaveLength(24);
    expect(list[0]).toEqual({
      month: addMonths(monthOf(TODAY), -24),
      price: 1_000_024,
      priceDate: null,
      source: 'owner',
    });
    expect(list.at(-1)!.month).toBe(M1);
    expect((await detail(I_FUND)).monthEndPrices).toEqual([
      { month: M1, price: 110_000, priceDate: `${M1}-28`, source: 'fetched' },
    ]);
  });
});
