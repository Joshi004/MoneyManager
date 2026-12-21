import type { JobRun, JobsResponse } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CRON_JOBS } from '../src/jobs/registry';
import { api } from './helpers';

// Phase 8.1–8.2: the stock price and fund NAV jobs (SPEC §6.6 "Price sources", v0.14), run on
// demand by Update prices (v0.16).
// Every source is stubbed with synthetic answers; no test reaches the internet.
// Prices × 10⁴.

const T = '2026-01-01T00:00:00.000Z';
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

beforeEach(async () => {
  for (const table of ['prices', 'instruments', 'job_runs']) await run(`DELETE FROM ${table}`);
});

async function stock(n: number, symbol: string, archived = false) {
  await run(
    `INSERT INTO instruments (id, type, name, symbol, sector, currency, archived_at, created_at, updated_at)
     VALUES (?1, 'equity', ?2, ?2, 'Other', 'INR', ?3, ?4, ?4)`,
    id(n),
    symbol,
    archived ? T : null,
    T,
  );
  return id(n);
}

async function fund(n: number, name: string, code: string, archived = false) {
  await run(
    `INSERT INTO instruments (id, type, name, amfi_code, sector, currency, archived_at, created_at, updated_at)
     VALUES (?1, 'mf', ?2, ?3, 'Flexi Cap', 'INR', ?4, ?5, ?5)`,
    id(n),
    name,
    code,
    archived ? T : null,
    T,
  );
  return id(n);
}

let priceIds = 900;
async function price(instrumentId: string, date: string, value: number, source: string) {
  priceIds += 1;
  await run(
    `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
    id(priceIds),
    instrumentId,
    date,
    value,
    source,
    T,
  );
}

async function prices() {
  const { results } = await env.DB.prepare(
    `SELECT coalesce(i.symbol, i.amfi_code) AS what, p.date, p.price, p.source
     FROM prices p JOIN instruments i ON i.id = p.instrument_id
     WHERE p.deleted_at IS NULL ORDER BY what, p.date`,
  ).all<{ what: string; date: string; price: number; source: string }>();
  return results.map((r) => [r.what, r.date, r.price, r.source]);
}

const runJob = async (job: string) => (await api<JobRun>('POST', `/jobs/${job}/run`)).body;

interface Call {
  url: URL;
  headers: Headers;
}

/** Answer every outbound fetch with `handler`; returns the calls made. */
function stubFetch(handler: (url: URL) => Response) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push({ url, headers: new Headers(init?.headers) });
    return handler(url);
  });
  return calls;
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const status = (code: number) => new Response('stub', { status: code });

/** An NSE session start (09:15 IST = 03:45 UTC) on a date, in seconds. */
const nseOpen = (date: string) => Date.parse(`${date}T03:45:00Z`) / 1000;

/** A Yahoo spark answer for the requested symbols that `closes` knows (by Yahoo symbol). */
function yahoo(closes: Record<string, [string, number][]>) {
  return (url: URL) => {
    if (url.host !== 'query1.finance.yahoo.com') return status(503);
    const symbols = (url.searchParams.get('symbols') ?? '').split(',');
    return json({
      spark: {
        result: symbols
          .filter((s) => closes[s])
          .map((symbol) => ({
            symbol,
            response: [
              {
                meta: { symbol, gmtoffset: 19_800, priceHint: 2 },
                timestamp: closes[symbol]!.map(([date]) => nseOpen(date)),
                indicators: { quote: [{ close: closes[symbol]!.map(([, c]) => c) }] },
              },
            ],
          })),
        error: null,
      },
    });
  };
}

describe('stock price job', () => {
  it("makes each stock's latest close its current price, keeping a manual price of that day", async () => {
    const alpha = await stock(1, 'ALPHA');
    const beta = await stock(2, 'BETA');
    await stock(3, 'M&M');
    await stock(4, 'GHOST');
    await stock(5, 'OLD', true);
    await fund(6, 'Fund One', '100001');
    await price(alpha, '2026-12-16', 8_880_000, 'sheet');
    await price(beta, '2026-12-18', 9_990_000, 'manual');

    const calls = stubFetch(
      yahoo({
        'ALPHA.NS': [
          ['2026-12-16', 1000],
          ['2026-12-17', 1010.5],
          ['2026-12-18', 1020.05],
        ],
        'BETA.NS': [['2026-12-18', 500]],
        'M&M.NS': [['2026-12-18', 3462]],
      }),
    );
    let result = await runJob('stock-prices');
    expect(result.status).toBe('success');
    expect(result.message).toBe(
      "3 of 4 stocks priced, latest close 2026-12-18: 2 updated. Yahoo Finance doesn't know: GHOST.",
    );
    // One live price each: the sheet's was replaced in place, the manual one kept.
    expect(await prices()).toEqual([
      ['ALPHA', '2026-12-18', 10_200_500, 'api'],
      ['BETA', '2026-12-18', 9_990_000, 'manual'],
      ['M&M', '2026-12-18', 34_620_000, 'api'],
    ]);
    const all = await env.DB.prepare('SELECT count(*) AS n FROM prices').first<{ n: number }>();
    expect(all?.n).toBe(3);

    // One request: the archived stock and the fund aren't asked for; `&` is encoded.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.pathname).toBe('/v7/finance/spark');
    expect(calls[0]!.url.search).toBe(
      '?symbols=ALPHA.NS,BETA.NS,GHOST.NS,M%26M.NS&range=5d&interval=1d',
    );
    expect(calls[0]!.headers.get('user-agent')).toBe('Mozilla/5.0');

    // The same answer again changes nothing; an older close never replaces a newer price.
    result = await runJob('stock-prices');
    expect(result.message).toMatch(/^3 of 4 stocks priced, latest close 2026-12-18: 0 updated\./);
    stubFetch(yahoo({ 'ALPHA.NS': [['2026-12-17', 999]], 'BETA.NS': [], 'M&M.NS': [] }));
    result = await runJob('stock-prices');
    expect(result.message).toMatch(/: 0 updated\./);
    expect((await prices())[0]).toEqual(['ALPHA', '2026-12-18', 10_200_500, 'api']);
  });

  it('asks for 20 symbols per request and reports a failed request apart from unknown symbols', async () => {
    const symbols = Array.from({ length: 21 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
    for (const [i, s] of symbols.entries()) await stock(10 + i, s);
    const answer = yahoo(
      Object.fromEntries(symbols.map((s) => [`${s}.NS`, [['2026-12-18', 100]]])),
    );
    const calls = stubFetch((url) =>
      url.searchParams.get('symbols') === 'S21.NS' ? status(429) : answer(url),
    );

    const result = await runJob('stock-prices');
    expect(calls.map((c) => c.url.searchParams.get('symbols')!.split(',').length)).toEqual([20, 1]);
    expect(result.status).toBe('success');
    expect(result.message).toBe(
      '20 of 21 stocks priced, latest close 2026-12-18: 20 updated. ' +
        'Failed requests: S21.NS: HTTP 429 from query1.finance.yahoo.com.',
    );
  });

  it('fails when Yahoo refuses every request', async () => {
    await stock(1, 'ALPHA');
    stubFetch(() => status(429));
    const result = await runJob('stock-prices');
    expect(result.status).toBe('failed');
    expect(result.message).toBe(
      'No stock prices from Yahoo Finance (ALPHA.NS: HTTP 429 from query1.finance.yahoo.com)',
    );
    expect(await prices()).toEqual([]);
  });

  it('succeeds with nothing to do when there are no stocks', async () => {
    const calls = stubFetch(() => status(503));
    expect(await runJob('stock-prices')).toMatchObject({
      status: 'success',
      message: 'No stocks to price.',
    });
    expect(calls).toHaveLength(0);
  });
});

/** mfapi.in answers by scheme code; AMFI's file holds `amfi` lines. */
function navSources(
  mfapi: Record<string, [string, string] | number | 'unknown'>,
  amfi: string[] | number,
) {
  return (url: URL) => {
    if (url.host === 'api.mfapi.in') {
      const code = /^\/mf\/(\d+)\/latest$/.exec(url.pathname)?.[1] ?? '';
      const answer = mfapi[code] ?? 'unknown';
      if (typeof answer === 'number') return status(answer);
      if (answer === 'unknown')
        return json({ meta: { scheme_code: 0 }, data: [], status: 'SUCCESS' });
      return json({
        meta: { scheme_code: Number(code) },
        data: [{ date: answer[0], nav: answer[1] }],
        status: 'SUCCESS',
      });
    }
    if (url.host === 'portal.amfiindia.com' && url.pathname === '/spages/NAVAll.txt') {
      if (typeof amfi === 'number') return status(amfi);
      return new Response(
        [
          'Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date',
          ' ',
          'Synthetic Mutual Fund',
          ' ',
          ...amfi,
        ].join('\r\n'),
      );
    }
    return status(503);
  };
}

describe('fund NAV job', () => {
  it("takes NAVs from mfapi.in, and from AMFI's file for the schemes mfapi doesn't answer", async () => {
    await fund(1, 'Fund One', '100001');
    await fund(2, 'Fund Two', '100002');
    await fund(3, 'Fund Three', '100003');
    await fund(4, 'Fund Four', '100004');
    await fund(5, 'Fund Five', '100005', true);
    await stock(6, 'ALPHA');

    const calls = stubFetch(
      navSources({ '100001': ['18-12-2026', '96.53370'], '100003': 500 }, [
        '100002;INF000A01011;-;Fund Two;Direct Plan;Growth;12.3456789;18-Dec-2026',
        '100003;INF000A01029;-;Fund Three;Direct Plan;Growth;45.1;17-Dec-2026',
        '100005;INF000A01037;-;Fund Five;Direct Plan;Growth;10;18-Dec-2026',
      ]),
    );
    let result = await runJob('mf-navs');
    expect(result.status).toBe('success');
    expect(result.message).toBe(
      '3 of 4 funds priced, latest NAV 2026-12-18: 3 updated. ' +
        "2 from AMFI's file (mfapi.in: 100002: unknown scheme, 100003: HTTP 500 from api.mfapi.in, 100004: unknown scheme). " +
        'No NAV for: Fund Four (100004).',
    );
    expect(await prices()).toEqual([
      ['100001', '2026-12-18', 965_337, 'api'],
      ['100002', '2026-12-18', 123_457, 'api'],
      ['100003', '2026-12-17', 451_000, 'api'],
    ]);
    expect(
      calls
        .filter((c) => c.url.host === 'api.mfapi.in')
        .map((c) => c.url.pathname)
        .sort(),
    ).toEqual(['/mf/100001/latest', '/mf/100002/latest', '/mf/100003/latest', '/mf/100004/latest']);
    expect(calls.filter((c) => c.url.host === 'portal.amfiindia.com')).toHaveLength(1);

    // No newer NAV the next night: still a success.
    result = await runJob('mf-navs');
    expect(result.status).toBe('success');
    expect(result.message).toMatch(/^3 of 4 funds priced, latest NAV 2026-12-18: 0 updated\./);
  });

  it("doesn't download AMFI's file when mfapi.in answers every scheme, and keeps manual NAVs", async () => {
    const one = await fund(1, 'Fund One', '100001');
    await fund(2, 'Fund Two', '100002');
    await price(one, '2026-12-18', 970_000, 'manual');
    const calls = stubFetch(
      navSources({ '100001': ['18-12-2026', '96.5337'], '100002': ['18-12-2026', '10'] }, 503),
    );
    const result = await runJob('mf-navs');
    expect(result.message).toBe('2 of 2 funds priced, latest NAV 2026-12-18: 1 updated.');
    expect(calls.some((c) => c.url.host === 'portal.amfiindia.com')).toBe(false);
    expect(await prices()).toEqual([
      ['100001', '2026-12-18', 970_000, 'manual'],
      ['100002', '2026-12-18', 100_000, 'api'],
    ]);
  });

  it('fails when neither source has a NAV', async () => {
    await fund(1, 'Fund One', '100001');
    stubFetch(navSources({ '100001': 503 }, 503));
    const result = await runJob('mf-navs');
    expect(result.status).toBe('failed');
    expect(result.message).toBe(
      'No NAV found for any fund (mfapi.in: 100001: HTTP 503 from api.mfapi.in; AMFI: HTTP 503 from portal.amfiindia.com)',
    );
  });

  it('succeeds with nothing to do when there are no funds', async () => {
    stubFetch(() => status(503));
    expect(await runJob('mf-navs')).toMatchObject({
      status: 'success',
      message: 'No funds to price.',
    });
  });
});

describe('price jobs on System status, with no Cron Trigger', () => {
  it('lists the jobs, the price jobs on demand', async () => {
    const { jobs } = (await api<JobsResponse>('GET', '/jobs')).body;
    expect(jobs.map((j) => [j.name, j.label, j.schedule])).toEqual([
      ['fx-rates', 'Exchange rates', 'Daily at 01:00 UTC (06:30 IST)'],
      ['stock-prices', 'Stock prices', 'On demand: Investments › Update prices'],
      ['mf-navs', 'Fund NAVs', 'On demand: Investments › Update prices'],
    ]);
  });

  it('leaves the price jobs off every Cron Trigger (SPEC v0.16)', () => {
    expect(CRON_JOBS).toEqual({ '0 1 * * *': ['fx-rates'] });
  });
});
