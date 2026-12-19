/**
 * Price sources (SPEC §6.6 "Price sources", v0.14; PLAN 8.1–8.2): what Yahoo Finance, mfapi.in
 * and AMFI's NAV file answer, parsed into prices on the dates they are for. Pure functions; the
 * API fetches and stores (apps/api/src/lib/price-sources.ts, jobs/stock-prices.ts, jobs/mf-navs.ts).
 *
 * Formats (checked 2026-12-19):
 * - Yahoo `v7/finance/spark?symbols=…&range=5d&interval=1d`:
 *   `{ spark: { result: [{ symbol, response: [{ meta, timestamp: [s…], indicators: { quote:
 *   [{ close: [n…] }] } }] }], error } }`. A daily bar's timestamp is the session's start; its
 *   date is in the exchange's time zone (`meta.gmtoffset`, seconds). A symbol Yahoo doesn't know
 *   is left out of `result`. Closes are binary floats: rounded to `meta.priceHint` decimals.
 * - mfapi.in `/mf/<code>/latest`: `{ meta, data: [{ date: "18-12-2026", nav: "96.53370" }],
 *   status: "SUCCESS" }`; an unknown code answers `SUCCESS` with `data: []`.
 * - AMFI `NAVAll.txt`: CRLF lines `Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div
 *   Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date`, dates like `18-Dec-2026`,
 *   NAVs with up to 8 decimals, group headings and blank lines in between.
 */
import { isValidDate, lastDayOfMonth } from './dates';
import { PRICE_SCALE } from './investments';
import type { PriceView } from './portfolio-edit';

/** A price (`PRICE_SCALE`) for the date it is for: a trading day's close, a NAV's date. */
export interface DatedPrice {
  date: string;
  price: number;
}

const PRICE_DECIMALS = String(PRICE_SCALE).length - 1;

/**
 * Whether a fetched price should become an instrument's current price (SPEC v0.17): when there is
 * none, when it is for a later date, or for the same date unless the current one was entered by
 * hand. An identical fetched price for the same date changes nothing, so it isn't rewritten.
 */
export function fetchedPriceReplaces(
  current: PriceView | null | undefined,
  fetched: DatedPrice,
): boolean {
  if (!current) return true;
  if (fetched.date !== current.date) return fetched.date > current.date;
  if (current.source === 'manual') return false;
  return current.source !== 'api' || current.price !== fetched.price;
}

/**
 * A decimal string → a price in `PRICE_SCALE`, rounded half up to four decimals:
 * "96.53370" → 965_337, "10.123456" → 101_235. Null when it isn't a number above zero
 * (AMFI writes "N.A." for a NAV it doesn't have).
 */
export function decimalToPrice(text: string): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  let price =
    Number(match[1]) * PRICE_SCALE +
    Number(fraction.slice(0, PRICE_DECIMALS).padEnd(PRICE_DECIMALS, '0'));
  if (Number(fraction[PRICE_DECIMALS] ?? '0') >= 5) price += 1;
  return Number.isSafeInteger(price) && price > 0 ? price : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const finite = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/** Seconds since the epoch, shifted by the exchange's UTC offset → that local date. */
const localDate = (seconds: number, offset: number) =>
  new Date((seconds + offset) * 1000).toISOString().slice(0, 10);

/**
 * The Yahoo symbol of an NSE stock: `M&M` → `M&M.NS` (URL-encode it in the request). Upper case,
 * as Yahoo answers with it.
 */
export const yahooSymbol = (nseSymbol: string) => `${nseSymbol.trim().toUpperCase()}.NS`;

/** Symbols per Yahoo request (PLAN 8.1). */
export const YAHOO_BATCH_SIZE = 20;

/**
 * Yahoo's spark response → each symbol's closes, by Yahoo symbol, oldest first. A bar of a
 * session still open at `nowSeconds` is left out: its "close" is the latest trade, and the next
 * run stores the real close. Missing closes (`null`) are skipped; two bars on one date keep the
 * later. Throws when the response isn't a spark answer at all.
 *
 * Yahoo sometimes leaves the latest session's close `null` for hours after the market closes
 * (5 of 24 NSE stocks on 2026-12-19), while `meta.regularMarketPrice` already holds the session's
 * last price. For a session that has ended and has no close, that price is used when its
 * `regularMarketTime` falls on the session's date; a later run replaces it with the bar's close.
 */
export function parseYahooSpark(json: unknown, nowSeconds: number): Map<string, DatedPrice[]> {
  const spark = isRecord(json) ? json.spark : undefined;
  if (!isRecord(spark)) throw new Error('Unexpected response from Yahoo Finance');
  if (isRecord(spark.error)) {
    const description = spark.error.description ?? spark.error.code ?? 'error';
    throw new Error(`Yahoo Finance answered: ${String(description)}`);
  }
  if (!Array.isArray(spark.result)) throw new Error('Unexpected response from Yahoo Finance');

  const bySymbol = new Map<string, DatedPrice[]>();
  for (const item of spark.result) {
    if (!isRecord(item) || typeof item.symbol !== 'string') continue;
    const response = Array.isArray(item.response) ? item.response[0] : undefined;
    const meta = isRecord(response) && isRecord(response.meta) ? response.meta : {};
    const offset = finite(meta.gmtoffset) ?? 0;
    const hint = Math.min(Math.max(Math.trunc(finite(meta.priceHint) ?? 2), 0), PRICE_DECIMALS);
    const period = isRecord(meta.currentTradingPeriod) ? meta.currentTradingPeriod.regular : null;
    const sessionStart = isRecord(period) ? finite(period.start) : null;
    const sessionEnd = isRecord(period) ? finite(period.end) : null;
    const sessionDate = sessionStart !== null ? localDate(sessionStart, offset) : null;
    const sessionOpen = sessionEnd !== null && nowSeconds < sessionEnd;
    const openSessionDate = sessionOpen ? sessionDate : null;

    const byDate = barCloses(response, offset, hint, openSessionDate);

    const lastPrice = finite(meta.regularMarketPrice);
    const lastTime = finite(meta.regularMarketTime);
    if (
      sessionDate !== null &&
      sessionEnd !== null &&
      !sessionOpen &&
      !byDate.has(sessionDate) &&
      lastPrice !== null &&
      lastPrice > 0 &&
      lastTime !== null &&
      localDate(lastTime, offset) === sessionDate
    ) {
      const price = decimalToPrice(lastPrice.toFixed(hint));
      if (price !== null) byDate.set(sessionDate, price);
    }
    bySymbol.set(
      item.symbol,
      [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, price]) => ({ date, price })),
    );
  }
  return bySymbol;
}

/**
 * A Yahoo chart or spark response's daily closes by exchange date (`timestamp` +
 * `indicators.quote[0].close`), rounded to `hint` decimals. Missing closes are skipped; two bars
 * on one date keep the later; `skipDate` (a session still open) is left out.
 */
function barCloses(
  response: unknown,
  offset: number,
  hint: number,
  skipDate: string | null,
): Map<string, number> {
  const timestamps =
    isRecord(response) && Array.isArray(response.timestamp) ? response.timestamp : [];
  const indicators = isRecord(response) ? response.indicators : undefined;
  const quote =
    isRecord(indicators) && Array.isArray(indicators.quote) ? indicators.quote[0] : undefined;
  const closes = isRecord(quote) && Array.isArray(quote.close) ? quote.close : [];
  const byDate = new Map<string, number>();
  timestamps.forEach((ts, i) => {
    const seconds = finite(ts);
    const close = finite(closes[i]);
    if (seconds === null || close === null || close <= 0) return;
    const date = localDate(seconds, offset);
    if (date === skipDate) return;
    const price = decimalToPrice(close.toFixed(hint));
    if (price !== null) byDate.set(date, price);
  });
  return byDate;
}

/** "18-12-2026" → "2026-12-18"; null if it isn't a real date. */
function fromDayMonthYear(text: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text.trim());
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  return isValidDate(iso) ? iso : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "18-Dec-2026" → "2026-12-18"; null if it isn't a real date. */
function fromAmfiDate(text: string): string | null {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === m[2]!.toLowerCase()) + 1;
  const iso = `${m[3]}-${String(month).padStart(2, '0')}-${m[1]}`;
  return month > 0 && isValidDate(iso) ? iso : null;
}

/**
 * mfapi.in's `/mf/<code>/latest` → the latest NAV, or null when mfapi doesn't know the scheme
 * (it answers `data: []`). Throws on anything else unexpected.
 */
export function parseMfapiLatest(json: unknown): DatedPrice | null {
  if (!isRecord(json) || !Array.isArray(json.data)) {
    throw new Error('Unexpected response from mfapi.in');
  }
  const latest = json.data[0];
  if (latest === undefined) return null;
  const date =
    isRecord(latest) && typeof latest.date === 'string' ? fromDayMonthYear(latest.date) : null;
  const price =
    isRecord(latest) && typeof latest.nav === 'string' ? decimalToPrice(latest.nav) : null;
  if (date === null || price === null) throw new Error('Unexpected NAV from mfapi.in');
  return { date, price };
}

const AMFI_HEADER = 'Scheme Code;';

/**
 * AMFI's `NAVAll.txt` → the NAV of each wanted scheme code it lists with a valid NAV and date.
 * Looks the codes up instead of splitting the whole file (about 1.5 MB, 14,000 schemes), to stay
 * well inside the Worker's CPU limit (R19). Throws when the text isn't the NAV file.
 */
export function parseAmfiNavAll(text: string, codes: readonly string[]): Map<string, DatedPrice> {
  if (!text.startsWith(AMFI_HEADER) && !text.startsWith(`\uFEFF${AMFI_HEADER}`)) {
    throw new Error('Unexpected file from AMFI');
  }
  const found = new Map<string, DatedPrice>();
  for (const code of new Set(codes)) {
    if (!/^\d+$/.test(code)) continue;
    const at = text.indexOf(`\n${code};`);
    if (at < 0) continue;
    const end = text.indexOf('\n', at + 1);
    const columns = text
      .slice(at + 1, end < 0 ? undefined : end)
      .replace(/\r$/, '')
      .split(';');
    if (columns.length !== 8) continue;
    const price = decimalToPrice(columns[6]!);
    const date = fromAmfiDate(columns[7]!);
    if (price !== null && date !== null) found.set(code, { date, price });
  }
  return found;
}

// ── Price freshness (PLAN 8.5) ──────────────────────────────────────────────────────────────────

/** Weekdays (Mon–Fri) after `from` up to and including `to`; 0 when `to` isn't after `from`. */
export function workingDaysAfter(from: string, to: string): number {
  const day = 86_400_000;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  let n = 0;
  for (let t = start + day; t <= end; t += day) {
    const weekday = new Date(t).getUTCDay();
    if (weekday !== 0 && weekday !== 6) n += 1;
  }
  return n;
}

/** A price older than this many working days is stale (PLAN 8.5; market holidays aren't known). */
export const STALE_AFTER_WORKING_DAYS = 3;

export interface FreshnessInput {
  instrumentId: string;
  /** Units or pending buys are held. */
  held: boolean;
  priceDate: string | null;
}

export interface PriceFreshness {
  /** The latest price date among held instruments; null when none has a price. */
  asOf: string | null;
  /** Held instruments whose price is more than 3 working days older than `today`, oldest first. */
  stale: { instrumentId: string; date: string }[];
  /** Held instruments without a price. */
  missing: string[];
}

/** How current the held instruments' prices are on `today` (the India date). */
export function priceFreshness(holdings: readonly FreshnessInput[], today: string): PriceFreshness {
  const held = holdings.filter((h) => h.held);
  const dated = held.filter((h): h is FreshnessInput & { priceDate: string } => !!h.priceDate);
  return {
    asOf: dated.reduce<string | null>(
      (m, h) => (m === null || h.priceDate > m ? h.priceDate : m),
      null,
    ),
    stale: dated
      .filter((h) => workingDaysAfter(h.priceDate, today) > STALE_AFTER_WORKING_DAYS)
      .map((h) => ({ instrumentId: h.instrumentId, date: h.priceDate }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.instrumentId.localeCompare(b.instrumentId)),
    missing: held.filter((h) => !h.priceDate).map((h) => h.instrumentId),
  };
}

// ── Month-end prices (PLAN 8.7c, SPEC v0.17/v0.21) ──────────────────────────────────────────────

/** Days before a month's end in which its month-end price is looked for. */
export const MONTH_END_WINDOW_DAYS = 10;

/** The dates a month-end price is looked for in: the month's last 10 days. */
export function monthEndWindow(month: string): { from: string; to: string } {
  const to = lastDayOfMonth(month);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (MONTH_END_WINDOW_DAYS - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { from, to };
}

/** The latest price on or before `to` (and not before `from`); null when there is none. */
export function pickMonthEnd(
  prices: readonly DatedPrice[],
  window: { from: string; to: string },
): DatedPrice | null {
  let best: DatedPrice | null = null;
  for (const p of prices) {
    if (p.date < window.from || p.date > window.to) continue;
    if (!best || p.date > best.date) best = p;
  }
  return best;
}

/**
 * Yahoo `v8/finance/chart/<symbol>?period1&period2&interval=1d` → its daily closes, oldest first
 * (checked 2026-12-19: `{ chart: { result: [{ meta, timestamp, indicators: { quote: [{ close
 * }] } }], error } }`; an unknown symbol answers 404 with `result: null` and an error). Only for
 * past months, so no session is still open. Throws when the answer isn't a chart.
 */
export function parseYahooChart(json: unknown): DatedPrice[] {
  const chart = isRecord(json) ? json.chart : undefined;
  if (!isRecord(chart)) throw new Error('Unexpected response from Yahoo Finance');
  if (isRecord(chart.error)) {
    const description = chart.error.description ?? chart.error.code ?? 'error';
    throw new Error(`Yahoo Finance answered: ${String(description)}`);
  }
  const result = Array.isArray(chart.result) ? chart.result[0] : undefined;
  if (!isRecord(result)) throw new Error('Unexpected response from Yahoo Finance');
  const meta = isRecord(result.meta) ? result.meta : {};
  const offset = finite(meta.gmtoffset) ?? 0;
  const hint = Math.min(Math.max(Math.trunc(finite(meta.priceHint) ?? 2), 0), PRICE_DECIMALS);
  return [...barCloses(result, offset, hint, null)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, price]) => ({ date, price }));
}

/**
 * mfapi.in `/mf/<code>?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` → the NAVs in the range, oldest
 * first (checked 2026-12-19: newest first, `{ date: "30-11-2026", nav: "97.78580" }`; an unknown
 * code answers `data: []`). Rows without a valid date or NAV are skipped.
 */
export function parseMfapiHistory(json: unknown): DatedPrice[] {
  if (!isRecord(json) || !Array.isArray(json.data)) {
    throw new Error('Unexpected response from mfapi.in');
  }
  const out: DatedPrice[] = [];
  for (const row of json.data) {
    if (!isRecord(row) || typeof row.date !== 'string' || typeof row.nav !== 'string') continue;
    const date = fromDayMonthYear(row.date);
    const price = decimalToPrice(row.nav);
    if (date !== null && price !== null) out.push({ date, price });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
