/**
 * Exchange rates and currency conversion (SPEC §6.3, R13).
 *
 * A current rate is kept per USD ("units of the currency for 1 USD") as an integer scaled by
 * 10¹⁰, e.g. INR 92.26054089 → 922605408900. USD itself is implicit (1). A transaction stores the
 * rate it used ("1 foreign = x base", also scaled). Conversions use BigInt maths and round half
 * away from zero, so results are exact and reproducible.
 */
import { minorUnits } from './money';

export const RATE_DECIMALS = 10;
export const RATE_SCALE = 10n ** BigInt(RATE_DECIMALS);
/** USD per USD, scaled. */
export const USD_RATE = Number(RATE_SCALE);
/** The UAE dirham's fixed peg: AED per USD. Used when a source has no AED (Frankfurter/ECB). */
export const AED_USD_PEG = '3.6725';
/** A current rate older than this isn't used automatically; the owner enters the rate instead. */
export const RATE_MAX_AGE_DAYS = 7;

export type FxSource = 'jsdelivr' | 'frankfurter' | 'peg' | 'fixture';

/** One rate from a source: units of `currency` per 1 USD, scaled by 10¹⁰, as published for `date`. */
export interface FxQuote {
  date: string;
  currency: string;
  rateScaled: number;
  source: FxSource;
}

/** Rates per USD (scaled), keyed by currency code. USD may be omitted. */
export type RateTable = Readonly<Record<string, number>>;

const pow10 = (n: number) => 10n ** BigInt(n);

/** Integer division of BigInts, rounding half away from zero. */
export function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('Division by zero');
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let q = n / d;
  if ((n % d) * 2n >= d) q += 1n;
  return negative ? -q : q;
}

function toSafeNumber(value: bigint, what: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError(`${what} is too large`);
  return n;
}

/**
 * A positive decimal (as a JSON number or a string) → a rate scaled by 10¹⁰.
 * Uses string arithmetic, so 92.26054089 is exact; handles exponent notation (1e-7, 1.5E+3).
 * Digits beyond 10 decimal places are rounded half up.
 */
export function decimalToScaled(value: number | string): number {
  const text = typeof value === 'number' ? String(value) : value.trim();
  const match = /^(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match || ((match[1] ?? '') === '' && (match[2] ?? '') === '')) {
    throw new RangeError(`Not a decimal number: ${text}`);
  }
  const digits = (match[1] ?? '') + (match[2] ?? '');
  // Position of the decimal point within `digits`, shifted by the exponent and the scale.
  const point = (match[1] ?? '').length + Number(match[3] ?? 0) + RATE_DECIMALS;
  let scaled: bigint;
  if (point >= digits.length) {
    scaled = BigInt(digits || '0') * pow10(point - digits.length);
  } else if (point <= 0) {
    scaled = 0n;
  } else {
    scaled = BigInt(digits.slice(0, point) || '0');
    if (Number(digits[point]) >= 5) scaled += 1n;
  }
  if (scaled <= 0n) throw new RangeError(`Rate must be more than zero: ${text}`);
  return toSafeNumber(scaled, 'Rate');
}

/**
 * A scaled rate → a decimal string without trailing zeros: 922605408900 → "92.26054089".
 * `maxDecimals` rounds (half away from zero) for display: (…, 2) → "92.26".
 */
export function scaledToDecimal(scaled: number, maxDecimals: number = RATE_DECIMALS): string {
  const rounded =
    maxDecimals >= RATE_DECIMALS
      ? BigInt(scaled)
      : divRound(BigInt(scaled), pow10(RATE_DECIMALS - maxDecimals)) *
        pow10(RATE_DECIMALS - maxDecimals);
  const text = rounded.toString().padStart(RATE_DECIMALS + 1, '0');
  const whole = text.slice(0, -RATE_DECIMALS);
  const fraction = text.slice(-RATE_DECIMALS).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/** The scaled per-USD rate for a currency from a table; USD is always 1. */
export function rateIn(rates: RateTable, currency: string): number | undefined {
  return currency === 'USD' ? USD_RATE : rates[currency];
}

/**
 * Convert minor units between currencies through USD:
 * amount × rate(to) × 10^digits(to) ÷ (rate(from) × 10^digits(from)), rounded half away from zero.
 * Returns null when either rate is missing. Same currency → unchanged.
 */
export function convert(
  amountMinor: number,
  from: string,
  to: string,
  rates: RateTable,
): number | null {
  if (from === to) return amountMinor;
  const fromRate = rateIn(rates, from);
  const toRate = rateIn(rates, to);
  if (fromRate === undefined || toRate === undefined) return null;
  const numerator = BigInt(amountMinor) * BigInt(toRate) * pow10(minorUnits(to));
  const denominator = BigInt(fromRate) * pow10(minorUnits(from));
  return toSafeNumber(divRound(numerator, denominator), 'Converted amount');
}

/** "1 `from` = x `to`" as a scaled rate, from two per-USD rates. Null when a rate is missing. */
export function crossRate(from: string, to: string, rates: RateTable): number | null {
  if (from === to) return USD_RATE;
  const fromRate = rateIn(rates, from);
  const toRate = rateIn(rates, to);
  if (fromRate === undefined || toRate === undefined) return null;
  return toSafeNumber(divRound(BigInt(toRate) * RATE_SCALE, BigInt(fromRate)), 'Rate');
}

/** Apply a scaled cross rate ("1 `from` = rate `to`") to minor units of `from`. */
export function applyRate(amountMinor: number, from: string, to: string, rate: number): number {
  if (from === to) return amountMinor;
  const numerator = BigInt(amountMinor) * BigInt(rate) * pow10(minorUnits(to));
  const denominator = RATE_SCALE * pow10(minorUnits(from));
  return toSafeNumber(divRound(numerator, denominator), 'Converted amount');
}

/**
 * The inverse of applyRate: minor units of `base` → `target`, at a scaled rate "1 `target` =
 * rate `base`" (the month_rates convention). Rounds half away from zero (R13). Used by the
 * reports' currency view (SPEC §6.9).
 */
export function fromBase(amountMinor: number, rate: number, base: string, target: string): number {
  if (base === target) return amountMinor;
  if (rate <= 0) throw new RangeError('Rate must be more than zero');
  const numerator = BigInt(amountMinor) * RATE_SCALE * pow10(minorUnits(target));
  const denominator = BigInt(rate) * pow10(minorUnits(base));
  return toSafeNumber(divRound(numerator, denominator), 'Converted amount');
}

/**
 * The rate actually obtained in a cross-currency transfer, "1 sent = x received", scaled.
 * E.g. AED 1,000 sent, ₹22,710 received → 22.71.
 */
export function impliedRate(
  sentMinor: number,
  sentCurrency: string,
  receivedMinor: number,
  receivedCurrency: string,
): number {
  if (sentMinor <= 0 || receivedMinor <= 0) throw new RangeError('Amounts must be more than zero');
  const numerator = BigInt(receivedMinor) * pow10(minorUnits(sentCurrency)) * RATE_SCALE;
  const denominator = BigInt(sentMinor) * pow10(minorUnits(receivedCurrency));
  return toSafeNumber(divRound(numerator, denominator), 'Rate');
}

/** Whole days from `a` to `b` (both `YYYY-MM-DD`). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Whether a rate published on `rateDate` may still be used on `today` (at most 7 days old). */
export function isRateFresh(rateDate: string, today: string): boolean {
  return daysBetween(rateDate, today) <= RATE_MAX_AGE_DAYS;
}

/**
 * The currency a transaction needs a rate for: the account's, if it isn't the base currency;
 * else, for a transfer, the destination's, if that isn't. Null when everything is in the base.
 */
export function foreignSide(
  currency: string,
  counterCurrency: string | null | undefined,
  base: string,
): string | null {
  if (currency !== base) return currency;
  if (counterCurrency && counterCurrency !== base) return counterCurrency;
  return null;
}

/**
 * Base amounts of a transaction. The foreign side (see foreignSide) converts at `baseRate`
 * ("1 foreign = x base", scaled). In the rare transfer between two foreign currencies, the other
 * side converts through the current per-USD rates (`perUsd`); null if one is missing.
 */
export function baseAmounts(
  t: {
    currency: string;
    amount: number;
    counterCurrency?: string | null | undefined;
    counterAmount: number | null;
  },
  base: string,
  baseRate: number | null,
  perUsd: RateTable = {},
): { baseAmount: number | null; counterBaseAmount: number | null } {
  const foreign = foreignSide(t.currency, t.counterCurrency, base);
  const toBase = (amount: number, currency: string): number | null => {
    if (currency === base) return amount;
    if (currency === foreign)
      return baseRate === null ? null : applyRate(amount, currency, base, baseRate);
    return convert(amount, currency, base, perUsd);
  };
  return {
    baseAmount: toBase(t.amount, t.currency),
    counterBaseAmount:
      t.counterCurrency && t.counterAmount !== null
        ? toBase(t.counterAmount, t.counterCurrency)
        : null,
  };
}

// ---------- Source parsers (fetching happens in the Worker and in scripts) ----------

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function quote(
  date: string,
  currency: string,
  value: unknown,
  source: FxSource,
): FxQuote | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  try {
    return { date, currency, rateScaled: decimalToScaled(value), source };
  } catch {
    return undefined;
  }
}

/**
 * The jsDelivr currency API (`…/currency-api@latest/v1/currencies/usd.json`):
 * `{ "date": "2026-12-17", "usd": { "inr": 92.26, "aed": 3.6725, … } }`.
 * Returns the wanted currencies (USD excluded) for the date the file reports.
 */
export function parseJsDelivr(json: unknown, wanted: readonly string[]): FxQuote[] {
  if (!isRecord(json) || typeof json.date !== 'string' || !isRecord(json.usd)) {
    throw new Error('Unexpected response from the jsDelivr currency API');
  }
  const date = json.date;
  const usd = json.usd;
  return wanted
    .filter((c) => c !== 'USD')
    .map((c) => quote(date, c, usd[c.toLowerCase()], 'jsdelivr'))
    .filter((q): q is FxQuote => q !== undefined);
}

/**
 * Frankfurter (ECB) with `base=USD`: a single day `{ "date", "rates": { "INR": 92.3 } }` or a range
 * `{ "rates": { "2020-06-01": { "INR": 75.5 }, … } }` (Phase 5 fetches month-end rates with ranges).
 * ECB has no AED: it's added from the USD peg.
 */
export function parseFrankfurter(json: unknown, wanted: readonly string[]): FxQuote[] {
  if (!isRecord(json) || !isRecord(json.rates)) {
    throw new Error('Unexpected response from Frankfurter');
  }
  const days: [string, Record<string, unknown>][] =
    typeof json.date === 'string'
      ? [[json.date, json.rates]]
      : Object.entries(json.rates).filter((e): e is [string, Record<string, unknown>] =>
          isRecord(e[1]),
        );
  const result: FxQuote[] = [];
  for (const [date, rates] of days) {
    for (const c of wanted) {
      if (c === 'USD') continue;
      const q =
        c === 'AED' && rates[c] === undefined
          ? quote(date, c, AED_USD_PEG, 'peg')
          : quote(date, c, rates[c], 'frankfurter');
      if (q) result.push(q);
    }
  }
  return result;
}

/**
 * A Frankfurter time series (base USD) → per-USD quotes, one per currency per published day.
 * Accepts v2 `/v2/rates` (an array of `{ date, base, quote, rate }`) and a v1 range
 * (`{ rates: { "YYYY-MM-DD": { INR: … } } }`). AED comes from the USD peg when missing.
 */
export function parseFrankfurterSeries(json: unknown, wanted: readonly string[]): FxQuote[] {
  if (!Array.isArray(json)) return parseFrankfurter(json, wanted);
  const byDate = new Map<string, Record<string, unknown>>();
  for (const item of json) {
    if (!isRecord(item) || typeof item.date !== 'string' || typeof item.quote !== 'string') {
      throw new Error('Unexpected response from Frankfurter');
    }
    if (item.base !== 'USD') throw new Error('Frankfurter answered with another base');
    const day = byDate.get(item.date) ?? {};
    day[item.quote] = item.rate;
    byDate.set(item.date, day);
  }
  const result: FxQuote[] = [];
  for (const [date, rates] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const c of wanted) {
      if (c === 'USD') continue;
      const q =
        c === 'AED' && rates[c] === undefined
          ? quote(date, c, AED_USD_PEG, 'peg')
          : quote(date, c, rates[c], 'frankfurter');
      if (q) result.push(q);
    }
  }
  return result;
}

/**
 * The month-end quote per currency: the last one published on or before the month's last day,
 * and no more than 7 days before its first (sources publish on working days only).
 */
export function monthEndQuotes(
  quotes: readonly FxQuote[],
  months: readonly string[],
): Map<string, Map<string, FxQuote>> {
  const result = new Map<string, Map<string, FxQuote>>();
  for (const month of months) {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const earliest = new Date(Date.UTC(y, m - 1, 1) - 7 * 86_400_000).toISOString().slice(0, 10);
    const picked = new Map<string, FxQuote>();
    for (const q of quotes) {
      if (q.date > last || q.date < earliest) continue;
      const current = picked.get(q.currency);
      if (!current || q.date > current.date) picked.set(q.currency, q);
    }
    result.set(month, picked);
  }
  return result;
}
