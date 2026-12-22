import type { LiveMonthDetail, MonthPriceFetch } from '@mm/core';
import { PRICE_SCALE, addMonths, currentMonth, lastDayOfMonth, monthEndWindow } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, createAccount } from './helpers';

// Phase 8.7c (SPEC §6.4, v0.21): month-end prices and Asset Value. Synthetic instruments,
// prices and responses only; no test reaches the internet. Months are relative to today: LAST
// has ended, CURRENT hasn't. Quantities × 1000, prices × 10⁴, amounts in paise.

const CURRENT = currentMonth();
const LAST = addMonths(CURRENT, -1);
const PREV = addMonths(CURRENT, -2);
const WINDOW = monthEndWindow(LAST);
const T = '2026-01-01T00:00:00.000Z';
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const P = (rupees: number) => Math.round(rupees * PRICE_SCALE);

type Err = { error?: { code: string; message: string; field?: string } };
type Detail = LiveMonthDetail & Err;

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

const ALPHA = id(1);
const BETA = id(2);
const FUND = id(3);
const FUND_B = id(4);
const GAMMA = id(5);

beforeEach(async () => {
  for (const table of [
    'month_prices',
    'prices',
    'trades',
    'folios',
    'instruments',
    'transactions',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
  ]) {
    await run(`DELETE FROM ${table}`);
  }
  const instrument = (
    n: string,
    type: string,
    name: string,
    symbol: string | null,
    code: string | null,
  ) =>
    run(
      `INSERT INTO instruments (id, type, name, symbol, amfi_code, sector, currency, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 'Other', 'INR', ?6, ?6)`,
      n,
      type,
      name,
      symbol,
      code,
      T,
    );
  await instrument(ALPHA, 'equity', 'Alpha', 'ALPHA', null);
  await instrument(BETA, 'equity', 'Beta', 'BETA', null);
  await instrument(FUND, 'mf', 'Fund A', null, '100001');
  await instrument(FUND_B, 'mf', 'Fund B', null, '100002');
  await instrument(GAMMA, 'equity', 'Gamma', 'GAMMA', null);
  let n = 100;
  for (const i of [ALPHA, BETA, FUND, FUND_B, GAMMA]) {
    n += 1;
    await run(
      `INSERT INTO folios (id, instrument_id, platform, status, created_at, updated_at)
       VALUES (?1, ?2, 'Broker', 'active', ?3, ?3)`,
      id(n),
      i,
      T,
    );
  }
  const trade = (
    folio: number,
    date: string,
    kind: string,
    quantity: number | null,
    amount: number,
  ) => {
    n += 1;
    return run(
      `INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`,
      id(n),
      id(folio),
      date,
      kind,
      quantity,
      amount,
      T,
    );
  };
  await trade(101, `${PREV}-05`, 'opening', 10_000, 1_000_00); // Alpha: 10
  await trade(101, `${CURRENT}-01`, 'buy', 1_000, 100_00); // after LAST: not at its end
  await trade(102, `${PREV}-05`, 'opening', 5_000, 1_000_00); // Beta: 5
  await trade(103, `${PREV}-05`, 'opening', 100_000, 2_000_00); // Fund A: 100
  await trade(103, `${LAST}-20`, 'buy', null, 500_00); // pending: valued at cost
  await trade(104, `${PREV}-05`, 'opening', 10_000, 100_00); // Fund B: 10
  await trade(105, `${PREV}-05`, 'opening', 2_000, 100_00); // Gamma: sold out in LAST
  await trade(105, `${LAST}-20`, 'sell', 2_000, 150_00);
  // Current prices: Alpha's must not be used for LAST; Beta's is its fallback.
  await run(
    `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at) VALUES
      (?1, ?2, ?3, ?4, 'api', ?5, ?5), (?6, ?7, ?3, ?8, 'api', ?5, ?5)`,
    id(201),
    ALPHA,
    `${CURRENT}-01`,
    P(999),
    T,
    id(202),
    BETA,
    P(300),
  );
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

/** NSE session start (09:15 IST) on a date, in seconds. */
const nseOpen = (date: string) => Date.parse(`${date}T03:45:00Z`) / 1000;
const ddmmyyyy = (date: string) => date.split('-').reverse().join('-');

/** Yahoo knows ALPHA (two closes in the window), not BETA; mfapi knows Fund A only. */
function stubSources() {
  const calls: URL[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url);
    if (url.host === 'query1.finance.yahoo.com' && url.pathname === '/v8/finance/chart/ALPHA.NS') {
      return json({
        chart: {
          result: [
            {
              meta: { symbol: 'ALPHA.NS', gmtoffset: 19_800, priceHint: 2 },
              timestamp: [nseOpen(WINDOW.from), nseOpen(WINDOW.to)],
              indicators: { quote: [{ close: [140, 150.5] }] },
            },
          ],
          error: null,
        },
      });
    }
    if (url.host === 'query1.finance.yahoo.com') return new Response('Not Found', { status: 404 });
    if (url.host === 'api.mfapi.in' && url.pathname === '/mf/100001') {
      return json({ data: [{ date: ddmmyyyy(WINDOW.to), nav: '25.50000' }] });
    }
    if (url.host === 'api.mfapi.in') return json({ data: [] });
    return new Response('offline in tests', { status: 503 });
  });
  return calls;
}

const detail = async (month = LAST) => (await api<Detail>('GET', `/months/${month}`)).body;
const fetchPrices = (type: 'equity' | 'mf', month = LAST) =>
  api<MonthPriceFetch & Err>('POST', `/months/${month}/prices/fetch?type=${type}`);
const putPrices = (prices: { instrumentId: string; price: number }[], month = LAST) =>
  api<Detail>('PUT', `/months/${month}/prices`, { prices });

async function accounts() {
  const hdfc = await createAccount({ openingDate: `${PREV}-01` });
  const gold = await createAccount({
    name: 'Gold',
    type: 'other',
    openingBalance: 50_000_00,
    openingDate: `${PREV}-01`,
  });
  return { hdfc, gold };
}

describe('month-end prices', () => {
  it('lists what was held at the month end and blocks the lock until each has a price', async () => {
    await accounts();
    const d = await detail();
    expect(d.holdings.map((h) => [h.name, h.quantity, h.pendingCost, h.price])).toEqual([
      ['Alpha', 10_000, 0, null],
      ['Beta', 5_000, 0, null],
      ['Fund A', 100_000, 500_00, null],
      ['Fund B', 10_000, 0, null],
    ]);
    expect(d.lockBlockers).toContain('Enter the month-end price for Alpha, Beta, Fund A, Fund B.');
  });

  it('fetches the missing prices for the month end, falling back to the current price', async () => {
    await accounts();
    const calls = stubSources();
    const stocks = await fetchPrices('equity');
    expect(stocks.status).toBe(200);
    expect(stocks.body).toEqual({ fetched: 1, latest: 1, failed: [], remaining: 0 });
    const chart = calls.find((u) => u.pathname === '/v8/finance/chart/ALPHA.NS')!;
    expect(chart.searchParams.get('interval')).toBe('1d');
    expect(Number(chart.searchParams.get('period1'))).toBeLessThan(nseOpen(WINDOW.from));

    const funds = await fetchPrices('mf');
    expect(funds.body).toEqual({ fetched: 1, latest: 0, failed: ['Fund B'], remaining: 0 });

    const d = await detail();
    expect(d.holdings.map((h) => [h.name, h.price, h.priceDate, h.source, h.value])).toEqual([
      ['Alpha', P(150.5), WINDOW.to, 'fetched', 1_505_00],
      ['Beta', P(300), `${CURRENT}-01`, 'latest', 1_500_00],
      ['Fund A', P(25.5), WINDOW.to, 'fetched', 2_550_00 + 500_00],
      ['Fund B', null, null, null, null],
    ]);
    // Asset Value = holdings at month-end prices + the `other` account's closing balance.
    expect(d.tally.legacy).toMatchObject({
      portfolioValue: 1_505_00 + 1_500_00 + 3_050_00,
      otherValue: 50_000_00,
      assetValue: 6_055_00 + 50_000_00,
    });
    expect(d.tally.missingPrices).toEqual(['Fund B']);
    expect(d.lockBlockers).toContain('Enter the month-end price for Fund B.');

    // A stored price is kept: fetching again asks the sources only for what's missing.
    calls.length = 0;
    expect((await fetchPrices('equity')).body).toEqual({
      fetched: 0,
      latest: 0,
      failed: [],
      remaining: 0,
    });
    expect(calls).toEqual([]);
  });

  it('skips the ones an earlier call could not price', async () => {
    await accounts();
    const calls = stubSources();
    // Fund A and Fund B are missing, in that order; skipping 1 tries Fund B only.
    const r = await api<MonthPriceFetch>('POST', `/months/${LAST}/prices/fetch?type=mf&skip=1`);
    expect(r.body).toEqual({ fetched: 0, latest: 0, failed: ['Fund B'], remaining: 0 });
    expect(calls.map((u) => u.pathname)).toEqual(['/mf/100002']);
  });

  it("saves the owner's prices over fetched ones", async () => {
    await accounts();
    stubSources();
    await fetchPrices('equity');
    const saved = await putPrices([
      { instrumentId: ALPHA, price: P(155) },
      { instrumentId: FUND_B, price: P(12) },
    ]);
    expect(saved.status).toBe(200);
    const alpha = saved.body.holdings.find((h) => h.instrumentId === ALPHA)!;
    expect(alpha).toMatchObject({
      price: P(155),
      priceDate: null,
      source: 'owner',
      value: 1_550_00,
    });
    expect(saved.body.tally.missingPrices).toEqual(['Fund A']);

    const notHeld = await putPrices([{ instrumentId: GAMMA, price: P(10) }]);
    expect(notHeld.status).toBe(400);
    expect(notHeld.body.error?.message).toMatch(/isn't held/);
    expect((await putPrices([{ instrumentId: ALPHA, price: 0 }])).status).toBe(400);
  });

  it('values a month that has not ended at current prices, and refuses its month prices', async () => {
    await accounts();
    const d = await detail(CURRENT);
    expect(d.holdings.find((h) => h.instrumentId === ALPHA)).toMatchObject({
      quantity: 11_000,
      price: P(999),
      source: 'current',
    });
    expect((await fetchPrices('equity', CURRENT)).status).toBe(400);
    expect((await putPrices([{ instrumentId: ALPHA, price: P(1) }], CURRENT)).status).toBe(400);
  });

  it("values the draft's holdings without a current price at the estimate (v0.42)", async () => {
    await accounts();
    // Fund A: its last month-end price (PREV, ₹22); Fund B: no price at all, at cost (₹100).
    await run(
      `INSERT INTO month_prices (id, month, instrument_id, price, price_date, source, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, NULL, 'owner', ?5, ?5)`,
      id(301),
      PREV,
      FUND,
      P(22),
      T,
    );
    const d = await detail(CURRENT);
    const row = (i: string) => d.holdings.find((h) => h.instrumentId === i)!;
    expect(row(FUND)).toMatchObject({
      price: P(22),
      priceDate: `${PREV}-${lastDayOfMonth(PREV).slice(8)}`,
      source: 'month_end',
      value: 2_200_00 + 500_00,
    });
    expect(row(FUND_B)).toMatchObject({ price: null, source: 'cost', value: 100_00 });
    expect(d.tally.missingPrices).toEqual([]);
    // An ended month keeps asking for its own month-end prices.
    expect((await detail()).holdings.find((h) => h.instrumentId === FUND_B)!.source).toBeNull();
  });

  it('locks with the asset value stored, then refuses changes', async () => {
    const { hdfc, gold } = await accounts();
    stubSources();
    await fetchPrices('equity');
    await fetchPrices('mf');
    await putPrices([{ instrumentId: FUND_B, price: P(12) }]);
    await api('PUT', `/months/${PREV}/snapshots`, {
      balances: [
        { accountId: hdfc.id, balance: 100_000_00 },
        { accountId: gold.id, balance: 50_000_00 },
      ],
    });
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [
        { accountId: hdfc.id, balance: 100_000_00 },
        { accountId: gold.id, balance: 50_000_00 },
      ],
    });
    const locked = await api<Detail>('POST', `/months/${LAST}/lock`, {});
    expect(locked.status).toBe(200);
    const assetValue = 1_505_00 + 1_500_00 + 3_050_00 + 120_00 + 50_000_00;
    expect(locked.body.tally.legacy.assetValue).toBe(assetValue);
    expect(locked.body.holdings).toEqual([]);
    const row = await env.DB.prepare('SELECT asset_value FROM month_closes WHERE month = ?1')
      .bind(LAST)
      .first<{ asset_value: number }>();
    expect(row?.asset_value).toBe(assetValue);

    expect((await fetchPrices('equity')).status).toBe(409);
    expect((await putPrices([{ instrumentId: ALPHA, price: P(1) }])).status).toBe(409);
  });
});
