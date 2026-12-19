import type { InstrumentDetail, PortfolioView, Transaction } from '@mm/core';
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
