import { KiteCheckSchema, indiaToday, type KiteCheck, type KiteCheckRow } from '@mm/core';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { kiteChecksum } from '../src/lib/kite';
import { api } from './helpers';

// Phase 8.3 and 8.8: the Kite check (SPEC §6.6, v0.19). Kite is stubbed with synthetic answers;
// no test reaches it. Paise; quantities × 1000; prices × 10⁴.

const KEYS = { KITE_API_KEY: 'testkey', KITE_API_SECRET: 'testsecret' };
const kiteEnv = { ...env, ...KEYS };
const T = '2026-01-01T00:00:00.000Z';
const ALPHA = '01900000-0000-7000-8000-000000000001';
const ALPHA_FOLIO = '01900000-0000-7000-8000-000000000011';

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

beforeEach(async () => {
  for (const table of ['prices', 'trades', 'folios', 'instruments']) {
    await run(`DELETE FROM ${table}`);
  }
  // ALPHA: 10 shares bought for ₹1,000 on Zerodha.
  await run(
    `INSERT INTO instruments (id, type, name, symbol, isin, sector, currency, created_at, updated_at)
     VALUES (?1, 'equity', 'Alpha Ltd', 'ALPHA', 'INE000000001', 'Other', 'INR', ?2, ?2)`,
    ALPHA,
    T,
  );
  await run(
    `INSERT INTO folios (id, instrument_id, platform, created_at, updated_at) VALUES (?1, ?2, 'Zerodha', ?3, ?3)`,
    ALPHA_FOLIO,
    ALPHA,
    T,
  );
  await run(
    `INSERT INTO trades (id, folio_id, date, kind, quantity, price, amount, created_at, updated_at)
     VALUES ('01900000-0000-7000-8000-000000000021', ?1, '2025-01-10', 'buy', 10000, 1000000, 100000, ?2, ?2)`,
    ALPHA_FOLIO,
    T,
  );
});

afterEach(() => vi.restoreAllMocks());

interface Call {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const HOLDINGS = [
  {
    tradingsymbol: 'ALPHA',
    exchange: 'NSE',
    isin: 'INE000000001',
    quantity: 11,
    t1_quantity: 1,
    average_price: 101.5,
    last_price: 123.45,
  },
  { tradingsymbol: 'NEWCO', exchange: 'BSE', isin: 'INE000000099', quantity: 4, t1_quantity: 0 },
];

function stubKite(over: { holdings?: Response } = {}) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      url,
      headers: new Headers(init?.headers),
      body: String(init?.body ?? ''),
    });
    if (url.pathname === '/session/token' && method === 'POST') {
      return json({ status: 'success', data: { access_token: 'tok123' } });
    }
    if (url.pathname === '/session/token' && method === 'DELETE') {
      return json({ status: 'success', data: true });
    }
    if (url.pathname === '/portfolio/holdings') {
      return over.holdings ?? json({ status: 'success', data: HOLDINGS });
    }
    return new Response('unexpected', { status: 500 });
  });
  return calls;
}

const get = (path: string, cookie?: string, bindings: object = kiteEnv) =>
  app.request(`/api/kite${path}`, { headers: cookie ? { cookie } : {} }, bindings);

async function login(bindings: object = kiteEnv) {
  const res = await get('/login', undefined, bindings);
  const state = /kite_state=([0-9a-f]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  return { res, state };
}

/** The check page's fragment: Kite's figures, or an error. */
function fragment(res: Response): { check?: KiteCheck; error?: string } {
  const location = res.headers.get('location') ?? '';
  expect(location.startsWith('/investments/kite#')).toBe(true);
  const params = new URLSearchParams(location.slice(location.indexOf('#') + 1));
  const k = params.get('k');
  return {
    check: k ? KiteCheckSchema.parse(JSON.parse(k)) : undefined,
    error: params.get('error') ?? undefined,
  };
}

async function livePrice(instrumentId: string) {
  return env.DB.prepare(
    'SELECT date, price, source FROM prices WHERE instrument_id = ?1 AND deleted_at IS NULL',
  )
    .bind(instrumentId)
    .first();
}

describe('Kite login (Phase 8.3)', () => {
  it('redirects to Kite with the key and a state that is also set as a cookie', async () => {
    const { res, state } = await login();
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://kite.zerodha.com/connect/login');
    expect(to.searchParams.get('v')).toBe('3');
    expect(to.searchParams.get('api_key')).toBe('testkey');
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(to.searchParams.get('redirect_params')).toBe(`state=${state}`);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
  });

  it("reads the holdings with the checksum, ends the session, and hands Kite's figures to the page", async () => {
    const calls = stubKite();
    const { state } = await login();
    const res = await get(
      `/callback?request_token=rt1&state=${state}&status=success`,
      `kite_state=${state}`,
    );
    expect(res.status).toBe(302);
    const { check } = fragment(res);
    expect(check?.holdings).toEqual([
      {
        symbol: 'ALPHA',
        isin: 'INE000000001',
        exchange: 'NSE',
        quantity: 12_000,
        cost: 1_218_00,
        lastPrice: 1_234_500,
      },
      {
        symbol: 'NEWCO',
        isin: 'INE000000099',
        exchange: 'BSE',
        quantity: 4_000,
        cost: 0,
        lastPrice: null,
      },
    ]);
    expect(check?.pricesUpdated).toBe(1);
    expect(await livePrice(ALPHA)).toMatchObject({ price: 1_234_500, source: 'api' });
    expect(check?.date).toBe(indiaToday(new Date()));

    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /session/token',
      'GET /portfolio/holdings',
      'DELETE /session/token',
    ]);
    const form = new URLSearchParams(calls[0]!.body);
    expect(form.get('request_token')).toBe('rt1');
    expect(form.get('checksum')).toBe(
      await kiteChecksum({ apiKey: 'testkey', apiSecret: 'testsecret' }, 'rt1'),
    );
    expect(calls.every((c) => c.headers.get('X-Kite-Version') === '3')).toBe(true);
    expect(calls[1]!.headers.get('Authorization')).toBe('token testkey:tok123');
    expect(calls[2]!.url.searchParams.get('access_token')).toBe('tok123');
  });

  it('ends the session even when reading the holdings fails, and shows the error', async () => {
    const calls = stubKite({
      holdings: json(
        { status: 'error', error_type: 'PermissionException', message: 'No access' },
        403,
      ),
    });
    const { state } = await login();
    const res = await get(`/callback?request_token=rt1&state=${state}`, `kite_state=${state}`);
    expect(fragment(res).error).toBe(
      'Kite refused /portfolio/holdings (PermissionException: No access)',
    );
    expect(calls.at(-1)!.method).toBe('DELETE');
  });

  it('refuses a callback whose state is missing or differs from the cookie', async () => {
    const calls = stubKite();
    const { state } = await login();
    expect(fragment(await get(`/callback?request_token=rt1&state=${state}`)).error).toMatch(
      /not started here/,
    );
    expect(
      fragment(await get(`/callback?request_token=rt1&state=other`, `kite_state=${state}`)).error,
    ).toMatch(/not started here/);
    expect(calls).toEqual([]);
  });

  it('says so when the keys are not set', async () => {
    const res = await get('/login', undefined, { ...env, KITE_API_KEY: '', KITE_API_SECRET: '' });
    expect(fragment(res).error).toMatch(/not configured/);
  });

  it('the E2E fixture skips Kite and reads synthetic holdings', async () => {
    const calls = stubKite();
    const fixtureEnv = { ...env, KITE_API_KEY: '', KITE_API_SECRET: '', KITE_SOURCE: 'fixture' };
    const { res, state } = await login(fixtureEnv);
    expect(res.headers.get('location')).toBe(
      `/api/kite/callback?request_token=fixture&state=${state}`,
    );
    const back = await get(
      `/callback?request_token=fixture&state=${state}`,
      `kite_state=${state}`,
      fixtureEnv,
    );
    expect(fragment(back).check?.holdings.map((h) => h.symbol)).toEqual(['GAMMA', 'NEWCO']);
    expect(calls).toEqual([]);
  });
});

describe('Kite check: compare and Match Kite (Phase 8.8)', () => {
  const kite = (shares: number, cost: number) => ({
    symbol: 'ALPHA',
    isin: 'INE000000001',
    exchange: 'NSE',
    quantity: shares * 1000,
    cost,
    lastPrice: null,
  });

  it("compares Kite's figures with the app's, and a set holding makes them match", async () => {
    let res = await api<{ rows: KiteCheckRow[] }>('POST', '/kite/compare', {
      holdings: [kite(12, 1_218_00)],
    });
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([
      {
        symbol: 'ALPHA',
        name: 'Alpha Ltd',
        instrumentId: ALPHA,
        folioId: ALPHA_FOLIO,
        isin: 'INE000000001',
        exchange: 'NSE',
        status: 'differs',
        condition: null,
        kite: { quantity: 12_000, cost: 1_218_00 },
        app: { quantity: 10_000, cost: 1_000_00 },
      },
    ]);

    // Match Kite: set the folio to Kite's figures on the check's day.
    const set = await api('POST', '/trades', {
      kind: 'set',
      folioId: ALPHA_FOLIO,
      date: '2026-12-19',
      quantity: 12_000,
      cost: 1_218_00,
      notes: 'Matched to Kite',
    });
    expect(set.status).toBe(201);
    const stored = await env.DB.prepare(
      `SELECT kind, adjustment_kind, quantity, amount, notes FROM trades WHERE folio_id = ?1 AND kind = 'adjustment'`,
    )
      .bind(ALPHA_FOLIO)
      .first();
    expect(stored).toEqual({
      kind: 'adjustment',
      adjustment_kind: 'correction',
      quantity: 2_000,
      amount: 218_00,
      notes: 'Set to 12, cost 1218.00 · Matched to Kite',
    });

    res = await api('POST', '/kite/compare', { holdings: [kite(12, 1_218_00)] });
    expect(res.body.rows[0]).toMatchObject({ status: 'match' });

    // The same target again changes nothing, so it is refused.
    const again = await api<{ error: { message: string } }>('POST', '/trades', {
      kind: 'set',
      folioId: ALPHA_FOLIO,
      date: '2026-12-19',
      quantity: 12_000,
      cost: 1_218_00,
    });
    expect(again.status).toBe(400);
    expect(again.body.error.message).toMatch(/already has this quantity and cost/);
  });

  it('a demerger correction makes a cost difference explained, not matchable', async () => {
    const res = await api('POST', '/trades', {
      kind: 'correction',
      folioId: ALPHA_FOLIO,
      date: '2025-12-05',
      quantity: 0,
      amount: -125_00,
      demerger: true,
      notes: 'Demerger → NEWCO: 12.5% of the cost',
    });
    expect(res.status).toBe(201);
    const cmp = await api<{ rows: KiteCheckRow[] }>('POST', '/kite/compare', {
      holdings: [kite(10, 1_000_00)],
    });
    expect(cmp.body.rows[0]).toMatchObject({ status: 'explained', condition: null });
  });

  it('rejects holdings that are not Kite figures', async () => {
    const res = await api('POST', '/kite/compare', { holdings: [{ symbol: 'X', quantity: -1 }] });
    expect(res.status).toBe(400);
  });
});
