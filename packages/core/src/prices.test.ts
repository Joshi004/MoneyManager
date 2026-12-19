import { describe, expect, it } from 'vitest';
import {
  decimalToPrice,
  monthEndWindow,
  parseMfapiHistory,
  parseYahooChart,
  pickMonthEnd,
  fetchedPriceReplaces,
  parseAmfiNavAll,
  parseMfapiLatest,
  parseYahooSpark,
  priceFreshness,
  workingDaysAfter,
  yahooSymbol,
} from './prices';

const IST = 19_800;
const NY = -18_000;
/** Seconds since the epoch for a UTC date and time. */
const utc = (iso: string) => Date.parse(`${iso}Z`) / 1000;
/** An NSE session start (09:15 IST = 03:45 UTC) on a date. */
const nseOpen = (date: string) => utc(`${date}T03:45:00`);
const nseClose = (date: string) => utc(`${date}T10:00:00`);

interface Series {
  symbol: string;
  bars: [number, number | null][];
  offset?: number;
  priceHint?: number;
  /** The current regular session: [start, end] in seconds. */
  session?: [number, number];
  /** `meta.regularMarketPrice` and `regularMarketTime` (seconds). */
  last?: [number, number];
}

function spark(...series: Series[]) {
  return {
    spark: {
      result: series.map((s) => ({
        symbol: s.symbol,
        response: [
          {
            meta: {
              symbol: s.symbol,
              gmtoffset: s.offset ?? IST,
              priceHint: s.priceHint ?? 2,
              currentTradingPeriod: s.session
                ? { regular: { start: s.session[0], end: s.session[1], gmtoffset: IST } }
                : undefined,
              regularMarketPrice: s.last?.[0],
              regularMarketTime: s.last?.[1],
            },
            timestamp: s.bars.map(([t]) => t),
            indicators: { quote: [{ close: s.bars.map(([, c]) => c) }] },
          },
        ],
      })),
      error: null,
    },
  };
}

describe('decimalToPrice', () => {
  it('scales to four decimals, rounding half up', () => {
    expect(decimalToPrice('1283.7')).toBe(12_837_000);
    expect(decimalToPrice('96.53370')).toBe(965_337);
    expect(decimalToPrice('10.123456')).toBe(101_235);
    expect(decimalToPrice('10.12344999')).toBe(101_234);
    expect(decimalToPrice('9.99995')).toBe(100_000);
    expect(decimalToPrice(' 42 ')).toBe(420_000);
    expect(decimalToPrice('0.00005')).toBe(1);
  });

  it('rejects anything that is not a number above zero', () => {
    for (const text of [
      'N.A.',
      '',
      '0',
      '0.00004',
      '-5',
      '.5',
      '1e3',
      '12,345.5',
      '99999999999999999',
    ]) {
      expect(decimalToPrice(text), text).toBeNull();
    }
  });
});

describe('yahooSymbol', () => {
  it('adds the NSE suffix, keeping the symbol as is (URL-encoded by the caller)', () => {
    expect(yahooSymbol('RELIANCE')).toBe('RELIANCE.NS');
    expect(yahooSymbol('M&M')).toBe('M&M.NS');
    expect(yahooSymbol(' bajaj-auto ')).toBe('BAJAJ-AUTO.NS');
  });
});

describe('parseYahooSpark', () => {
  const after = utc('2026-12-19T06:00:00');

  it('stores each close under its trading date in the exchange time zone', () => {
    const json = spark(
      {
        symbol: 'AAA.NS',
        bars: [
          [nseOpen('2026-12-16'), 1283.7],
          [nseOpen('2026-12-17'), 1271],
          [nseOpen('2026-12-18'), 1240.05],
        ],
        session: [nseOpen('2026-12-18'), nseClose('2026-12-18')],
      },
      {
        symbol: 'AAPL',
        offset: NY,
        // 09:30 New York = 14:30 UTC.
        bars: [[utc('2026-12-18T14:30:00'), 337.76]],
      },
    );
    const parsed = parseYahooSpark(json, after);
    expect(parsed.get('AAA.NS')).toEqual([
      { date: '2026-12-16', price: 12_837_000 },
      { date: '2026-12-17', price: 12_710_000 },
      { date: '2026-12-18', price: 12_400_500 },
    ]);
    expect(parsed.get('AAPL')).toEqual([{ date: '2026-12-18', price: 3_377_600 }]);
  });

  it('uses the exchange offset, not the UTC date', () => {
    // 20:00 UTC on the 16th is 01:30 IST on the 17th.
    const json = spark({ symbol: 'AAA.NS', bars: [[utc('2026-12-16T20:00:00'), 10]] });
    expect(parseYahooSpark(json, after).get('AAA.NS')).toEqual([
      { date: '2026-12-17', price: 100_000 },
    ]);
  });

  it('rounds float noise to the price hint', () => {
    const json = spark({
      symbol: 'AAA.NS',
      bars: [
        [nseOpen('2026-12-17'), 2450.050048828125],
        [nseOpen('2026-12-18'), 3070.39990234375],
      ],
    });
    expect(
      parseYahooSpark(json, after)
        .get('AAA.NS')
        ?.map((p) => p.price),
    ).toEqual([24_500_500, 30_704_000]);
    const fine = spark({
      symbol: 'BBB.NS',
      priceHint: 4,
      bars: [[nseOpen('2026-12-18'), 1.23456]],
    });
    expect(parseYahooSpark(fine, after).get('BBB.NS')?.[0]?.price).toBe(12_346);
  });

  it('leaves out the bar of a session that is still open', () => {
    const json = spark({
      symbol: 'AAA.NS',
      bars: [
        [nseOpen('2026-12-17'), 100],
        [nseOpen('2026-12-18'), 105],
      ],
      session: [nseOpen('2026-12-18'), nseClose('2026-12-18')],
    });
    const during = utc('2026-12-18T07:00:00');
    expect(
      parseYahooSpark(json, during)
        .get('AAA.NS')
        ?.map((p) => p.date),
    ).toEqual(['2026-12-17']);
    expect(
      parseYahooSpark(json, nseClose('2026-12-18'))
        .get('AAA.NS')
        ?.map((p) => p.date),
    ).toEqual(['2026-12-17', '2026-12-18']);
  });

  it('skips missing closes and keeps the later of two bars on one date', () => {
    const json = spark({
      symbol: 'AAA.NS',
      bars: [
        [nseOpen('2026-12-16'), null],
        [nseOpen('2026-12-17'), 100],
        [utc('2026-12-17T10:00:00'), 101],
        [nseOpen('2026-12-18'), 0],
      ],
    });
    expect(parseYahooSpark(json, after).get('AAA.NS')).toEqual([
      { date: '2026-12-17', price: 1_010_000 },
    ]);
  });

  it("uses the last price for an ended session whose close Yahoo hasn't filled in", () => {
    const series = (last: [number, number] | undefined, close: number | null = null): Series => ({
      symbol: 'AAA.NS',
      bars: [
        [nseOpen('2026-12-17'), 100],
        [nseOpen('2026-12-18'), close],
      ],
      session: [nseOpen('2026-12-18'), nseClose('2026-12-18')],
      last,
    });
    const at1539 = utc('2026-12-18T10:09:20');
    const dates = (s: Series, now = after) =>
      parseYahooSpark(spark(s), now)
        .get('AAA.NS')
        ?.map((p) => [p.date, p.price]);

    expect(dates(series([105.5, at1539]))).toEqual([
      ['2026-12-17', 1_000_000],
      ['2026-12-18', 1_055_000],
    ]);
    // The bar's own close wins when there is one.
    expect(dates(series([105.5, at1539], 106))).toEqual([
      ['2026-12-17', 1_000_000],
      ['2026-12-18', 1_060_000],
    ]);
    // Not while the session is open, nor from a price of another day, nor without one.
    expect(dates(series([105.5, at1539]), utc('2026-12-18T07:00:00'))).toEqual([
      ['2026-12-17', 1_000_000],
    ]);
    expect(dates(series([105.5, nseClose('2026-12-17')]))).toEqual([['2026-12-17', 1_000_000]]);
    expect(dates(series(undefined))).toEqual([['2026-12-17', 1_000_000]]);
  });

  it('leaves out symbols Yahoo does not know, and returns a symbol without data as empty', () => {
    const json = spark({ symbol: 'AAA.NS', bars: [] });
    const parsed = parseYahooSpark(json, after);
    expect([...parsed.keys()]).toEqual(['AAA.NS']);
    expect(parsed.get('AAA.NS')).toEqual([]);
    expect(parsed.has('NOPE.NS')).toBe(false);
  });

  it('throws on an error answer or something that is not a spark response', () => {
    expect(() =>
      parseYahooSpark(
        { spark: { result: null, error: { code: 'Bad Request', description: 'Missing symbols' } } },
        after,
      ),
    ).toThrow('Yahoo Finance answered: Missing symbols');
    expect(() => parseYahooSpark({ finance: { error: 'x' } }, after)).toThrow(
      'Unexpected response from Yahoo Finance',
    );
    expect(() => parseYahooSpark('Too Many Requests', after)).toThrow(
      'Unexpected response from Yahoo Finance',
    );
  });
});

describe('parseMfapiLatest', () => {
  it('reads the latest NAV and its date', () => {
    const json = {
      meta: { scheme_code: 100001, scheme_name: 'Synthetic Fund - Direct Plan - Growth' },
      data: [{ date: '18-12-2026', nav: '96.53370' }],
      status: 'SUCCESS',
    };
    expect(parseMfapiLatest(json)).toEqual({ date: '2026-12-18', price: 965_337 });
  });

  it('answers null for a scheme mfapi does not know', () => {
    expect(parseMfapiLatest({ meta: { scheme_code: 0 }, data: [], status: 'SUCCESS' })).toBeNull();
  });

  it('throws on anything unexpected', () => {
    expect(() => parseMfapiLatest({ status: 'ERROR' })).toThrow(
      'Unexpected response from mfapi.in',
    );
    expect(() => parseMfapiLatest({ data: [{ date: '31-02-2026', nav: '10' }] })).toThrow(
      'Unexpected NAV from mfapi.in',
    );
    expect(() => parseMfapiLatest({ data: [{ date: '18-12-2026', nav: 'N.A.' }] })).toThrow(
      'Unexpected NAV from mfapi.in',
    );
  });
});

describe('parseAmfiNavAll', () => {
  const file = [
    'Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date',
    ' ',
    'Open Ended Schemes(Equity Scheme - Flexi Cap Fund)',
    ' ',
    'Synthetic Mutual Fund',
    ' ',
    '100001;INF000A01011;-;Synthetic Flexi Cap Fund;Direct Plan;Growth;96.5337;18-Dec-2026',
    '1000012;INF000A01029;-;Synthetic Liquid Fund;Direct Plan;Growth;1234.56789012;18-Dec-2026',
    '100002;INF000A01037;-;Synthetic Closed Fund;Direct Plan;Growth;N.A.;02-Jul-2018',
    '100003;INF000A01045;-;Synthetic Odd Fund;Direct Plan;Growth;12.5;31-Feb-2026',
    '100004;INF000A01052;-;Synthetic Small Cap Fund;Direct Plan;Growth;45.1;17-Dec-2026',
  ].join('\r\n');

  it('finds each wanted scheme and parses its NAV and date', () => {
    const found = parseAmfiNavAll(file, ['100001', '1000012', '100004', '999999']);
    expect(Object.fromEntries(found)).toEqual({
      '100001': { date: '2026-12-18', price: 965_337 },
      '1000012': { date: '2026-12-18', price: 12_345_679 },
      '100004': { date: '2026-12-17', price: 451_000 },
    });
  });

  it('skips a scheme without a valid NAV or date', () => {
    expect(parseAmfiNavAll(file, ['100002', '100003']).size).toBe(0);
  });

  it('does not mistake one code for the start of another', () => {
    const found = parseAmfiNavAll(file.replace(/^100001;.*$/m, ''), ['100001']);
    expect(found.size).toBe(0);
  });

  it('throws when the text is not the NAV file', () => {
    expect(() => parseAmfiNavAll('<html>Service unavailable</html>', ['100001'])).toThrow(
      'Unexpected file from AMFI',
    );
  });
});

describe('fetchedPriceReplaces', () => {
  const at = (date: string, price: number, source: 'manual' | 'sheet' | 'api') => ({
    date,
    price,
    source,
  });
  const fetched = { date: '2026-12-18', price: 100_000 };

  it('takes a fetched price when there is none, or when it is for a later date', () => {
    expect(fetchedPriceReplaces(null, fetched)).toBe(true);
    expect(fetchedPriceReplaces(undefined, fetched)).toBe(true);
    for (const source of ['manual', 'sheet', 'api'] as const) {
      expect(fetchedPriceReplaces(at('2026-12-17', 90_000, source), fetched), source).toBe(true);
    }
  });

  it('never goes back to an older date', () => {
    for (const source of ['manual', 'sheet', 'api'] as const) {
      expect(fetchedPriceReplaces(at('2026-12-19', 90_000, source), fetched), source).toBe(false);
    }
  });

  it('on the same date, keeps a manual price and skips an identical fetched one', () => {
    expect(fetchedPriceReplaces(at('2026-12-18', 90_000, 'manual'), fetched)).toBe(false);
    expect(fetchedPriceReplaces(at('2026-12-18', 90_000, 'sheet'), fetched)).toBe(true);
    expect(fetchedPriceReplaces(at('2026-12-18', 100_000, 'sheet'), fetched)).toBe(true);
    expect(fetchedPriceReplaces(at('2026-12-18', 90_000, 'api'), fetched)).toBe(true);
    expect(fetchedPriceReplaces(at('2026-12-18', 100_000, 'api'), fetched)).toBe(false);
  });
});

describe('price freshness (PLAN 8.5)', () => {
  it('counts weekdays after a date', () => {
    // 2026-12-18 is a Friday.
    expect(workingDaysAfter('2026-12-18', '2026-12-18')).toBe(0);
    expect(workingDaysAfter('2026-12-18', '2026-12-20')).toBe(0); // the weekend
    expect(workingDaysAfter('2026-12-18', '2026-12-23')).toBe(3); // Mon–Wed
    expect(workingDaysAfter('2026-12-18', '2026-12-24')).toBe(4);
    expect(workingDaysAfter('2026-12-24', '2026-12-18')).toBe(0);
  });

  it('dates the prices, and lists stale and missing ones among held instruments', () => {
    const f = priceFreshness(
      [
        { instrumentId: 'a', held: true, priceDate: '2026-12-18' }, // Friday: 3 working days old
        { instrumentId: 'b', held: true, priceDate: '2026-12-17' }, // 4: stale
        { instrumentId: 'c', held: true, priceDate: null },
        { instrumentId: 'd', held: false, priceDate: '2026-11-02' }, // sold out: ignored
        { instrumentId: 'e', held: true, priceDate: '2026-12-10' },
      ],
      '2026-12-23',
    );
    expect(f).toEqual({
      asOf: '2026-12-18',
      stale: [
        { instrumentId: 'e', date: '2026-12-10' },
        { instrumentId: 'b', date: '2026-12-17' },
      ],
      missing: ['c'],
    });
    expect(priceFreshness([], '2026-12-23')).toEqual({ asOf: null, stale: [], missing: [] });
  });
});

describe('month-end prices (PLAN 8.7c)', () => {
  it("looks in the month's last 10 days and picks the latest on or before its end", () => {
    expect(monthEndWindow('2026-11')).toEqual({ from: '2026-11-21', to: '2026-11-30' });
    expect(monthEndWindow('2027-02')).toEqual({ from: '2027-02-19', to: '2027-02-28' });
    const w = monthEndWindow('2026-11');
    expect(
      pickMonthEnd(
        [
          { date: '2026-11-20', price: 1 },
          { date: '2026-11-27', price: 2 },
          { date: '2026-11-30', price: 3 },
          { date: '2026-12-01', price: 4 },
        ],
        w,
      ),
    ).toEqual({ date: '2026-11-30', price: 3 });
    expect(pickMonthEnd([{ date: '2026-11-20', price: 1 }], w)).toBeNull();
  });

  it("parses Yahoo's chart for a date window", () => {
    // Two NSE sessions (09:15 IST = 03:45 UTC), one close missing.
    const json = {
      chart: {
        result: [
          {
            meta: { symbol: 'ALPHA.NS', gmtoffset: IST, priceHint: 2 },
            timestamp: [
              utc('2026-11-26T03:45:00'),
              utc('2026-11-27T03:45:00'),
              utc('2026-11-30T03:45:00'),
            ],
            indicators: { quote: [{ close: [101.250000001, null, 99.5] }] },
          },
        ],
        error: null,
      },
    };
    expect(parseYahooChart(json)).toEqual([
      { date: '2026-11-26', price: 1_012_500 },
      { date: '2026-11-30', price: 995_000 },
    ]);
    expect(() =>
      parseYahooChart({ chart: { result: null, error: { code: 'Not Found' } } }),
    ).toThrow('Yahoo Finance answered: Not Found');
    expect(() => parseYahooChart({ nope: 1 })).toThrow('Unexpected response');
  });

  it("parses mfapi.in's NAVs for a date range, oldest first", () => {
    expect(
      parseMfapiHistory({
        status: 'SUCCESS',
        data: [
          { date: '30-11-2026', nav: '50.12345' },
          { date: '27-11-2026', nav: '49.9' },
          { date: 'bad', nav: '1' },
        ],
      }),
    ).toEqual([
      { date: '2026-11-27', price: 499_000 },
      { date: '2026-11-30', price: 501_235 },
    ]);
    expect(parseMfapiHistory({ status: 'SUCCESS', data: [] })).toEqual([]);
    expect(() => parseMfapiHistory({})).toThrow('Unexpected response from mfapi.in');
  });
});
