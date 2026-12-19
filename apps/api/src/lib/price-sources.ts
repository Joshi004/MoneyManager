/**
 * Fetching prices from the free sources (SPEC §6.6 "Price sources", v0.14; PLAN 8.1–8.2).
 * Parsing lives in packages/core (prices.ts), with the response formats.
 *
 * - Yahoo Finance `v7/finance/spark`: up to 20 symbols per request, `range=5d&interval=1d`. It
 *   answers `User-Agent: Mozilla/5.0` (or none) and refuses a full browser User-Agent with 429
 *   (checked 2026-12-18 and 2026-12-19). `M&M.NS` must be sent as `M%26M.NS`.
 * - mfapi.in `/mf/<code>/latest`: about 300 bytes per scheme (`/mf/<code>` is the full history).
 * - AMFI `portal.amfiindia.com/spages/NAVAll.txt`: every scheme's latest NAV, about 1.5 MB; took
 *   4–5 s from a Mac, so it gets its own long timeout.
 *
 * - Month-end prices (PLAN 8.7c): Yahoo `v8/finance/chart/<symbol>?period1&period2` (one
 *   symbol, a date window; spark ignores the window) and mfapi.in `/mf/<code>?startDate&endDate`
 *   (checked 2026-12-19).
 *
 * With `PRICE_SOURCE=fixture` in development (the E2E server), nothing is fetched: every stock
 * closes at ₹200 and every fund's NAV is ₹20, dated today (UTC), or a month's last day.
 */
import {
  parseAmfiNavAll,
  parseMfapiHistory,
  parseMfapiLatest,
  parseYahooChart,
  parseYahooSpark,
  PRICE_SCALE,
  YAHOO_BATCH_SIZE,
  type DatedPrice,
} from '@mm/core';

/** The bindings the fetchers read. */
export interface PriceSourceEnv {
  ENVIRONMENT?: string | undefined;
  PRICE_SOURCE?: string | undefined;
}

const useFixture = (env: PriceSourceEnv) =>
  env.ENVIRONMENT === 'development' && env.PRICE_SOURCE === 'fixture';

/** The fixture's prices (E2E): ₹200 a share, a NAV of ₹20, dated today. */
const fixturePrice = (rupees: number): DatedPrice => ({
  date: new Date().toISOString().slice(0, 10),
  price: rupees * PRICE_SCALE,
});

const TIMEOUT_MS = 10_000;
const AMFI_TIMEOUT_MS = 45_000;
/** A short generic User-Agent: Yahoo refuses full browser strings (PLAN 8.1). */
const USER_AGENT = 'Mozilla/5.0';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function get(url: string, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res;
}

export interface YahooResult {
  /** Closes by Yahoo symbol, oldest first; a symbol Yahoo doesn't know is absent. */
  closes: Map<string, DatedPrice[]>;
  /** Requests that failed, e.g. "AAA.NS…ZZZ.NS: HTTP 429 from query1.finance.yahoo.com". */
  failures: string[];
  /** The symbols of the failed requests: not known to be missing from Yahoo. */
  unanswered: Set<string>;
}

/**
 * The last five trading days' closes of each Yahoo symbol, 20 symbols per request, one request
 * after another. A failed request is reported in `failures`; the others still count.
 */
export async function fetchYahooCloses(
  symbols: readonly string[],
  env: PriceSourceEnv,
  now: Date = new Date(),
): Promise<YahooResult> {
  const closes = new Map<string, DatedPrice[]>();
  const failures: string[] = [];
  const unanswered = new Set<string>();
  if (useFixture(env)) {
    for (const symbol of symbols) closes.set(symbol, [fixturePrice(200)]);
    return { closes, failures, unanswered };
  }
  for (let i = 0; i < symbols.length; i += YAHOO_BATCH_SIZE) {
    const batch = symbols.slice(i, i + YAHOO_BATCH_SIZE);
    const url =
      'https://query1.finance.yahoo.com/v7/finance/spark' +
      `?symbols=${batch.map(encodeURIComponent).join(',')}&range=5d&interval=1d`;
    try {
      const parsed = parseYahooSpark(await (await get(url)).json(), now.getTime() / 1000);
      for (const [symbol, prices] of parsed) closes.set(symbol, prices);
    } catch (e) {
      const label = batch.length > 1 ? `${batch[0]}…${batch[batch.length - 1]}` : batch[0];
      failures.push(`${label}: ${message(e)}`);
      for (const symbol of batch) unanswered.add(symbol);
    }
  }
  return { closes, failures, unanswered };
}

/** A scheme's latest NAV from mfapi.in, or null when mfapi doesn't know the code. Throws on failure. */
export async function fetchMfapiLatest(
  code: string,
  env: PriceSourceEnv,
): Promise<DatedPrice | null> {
  if (useFixture(env)) return fixturePrice(20);
  const res = await get(`https://api.mfapi.in/mf/${encodeURIComponent(code)}/latest`);
  return parseMfapiLatest(await res.json());
}

/** The NAVs of the given scheme codes from AMFI's daily file. Throws on failure. */
export async function fetchAmfiNavs(
  codes: readonly string[],
  env: PriceSourceEnv,
): Promise<Map<string, DatedPrice>> {
  if (useFixture(env)) return new Map(codes.map((code) => [code, fixturePrice(20)]));
  const res = await get('https://portal.amfiindia.com/spages/NAVAll.txt', AMFI_TIMEOUT_MS);
  return parseAmfiNavAll(await res.text(), codes);
}

const DAY_S = 86_400;
const seconds = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000;

/**
 * A stock's daily closes in a date window (PLAN 8.7c), or null when Yahoo doesn't know the symbol
 * (404). Throws on any other failure. The request reaches a day past each end of the window.
 */
export async function fetchYahooChart(
  symbol: string,
  window: { from: string; to: string },
  env: PriceSourceEnv,
): Promise<DatedPrice[] | null> {
  if (useFixture(env)) return [{ date: window.to, price: 200 * PRICE_SCALE }];
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?period1=${seconds(window.from) - DAY_S}&period2=${seconds(window.to) + 2 * DAY_S}&interval=1d`;
  const res = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return parseYahooChart(await res.json());
}

/** A scheme's NAVs in a date window from mfapi.in (empty when it doesn't know the code). */
export async function fetchMfapiRange(
  code: string,
  window: { from: string; to: string },
  env: PriceSourceEnv,
): Promise<DatedPrice[]> {
  if (useFixture(env)) return [{ date: window.to, price: 20 * PRICE_SCALE }];
  const res = await get(
    `https://api.mfapi.in/mf/${encodeURIComponent(code)}?startDate=${window.from}&endDate=${window.to}`,
  );
  return parseMfapiHistory(await res.json());
}
