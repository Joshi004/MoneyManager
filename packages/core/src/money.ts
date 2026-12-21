/**
 * Money utilities (R13): amounts are integer minor units plus an ISO 4217 currency code.
 * Floats are only ever used to *display* a value, never to calculate one.
 */

export type DigitGrouping = 'international' | 'indian';

/** The default digit grouping (D2, SPEC v0.30): lakhs and crores, for every currency. */
export const DEFAULT_DIGIT_GROUPING: DigitGrouping = 'indian';

const precisionCache = new Map<string, number>();

/** Number of minor-unit digits for a currency: INR/AED/USD → 2, JPY → 0, KWD → 3. */
export function minorUnits(currency: string): number {
  const code = currency.toUpperCase();
  const cached = precisionCache.get(code);
  if (cached !== undefined) return cached;
  let digits: number;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  precisionCache.set(code, digits);
  return digits;
}

export type ParseAmountResult = { ok: true; minor: number } | { ok: false; error: string };

export interface ParseAmountOptions {
  /** Allow a leading minus sign (e.g. an opening balance on a credit card). Default false. */
  allowNegative?: boolean;
  /** Allow zero. Default false. */
  allowZero?: boolean;
}

/**
 * Parse what the user typed into integer minor units.
 * "1,234.50" (INR) → 123450. Grouping commas and spaces are ignored.
 * Uses only string and integer arithmetic.
 */
export function parseAmount(
  input: string,
  currency: string,
  options: ParseAmountOptions = {},
): ParseAmountResult {
  const { allowNegative = false, allowZero = false } = options;
  let text = input.trim().replace(/[,\s\u00a0\u202f_]/g, '');
  if (text === '') return { ok: false, error: 'Enter an amount' };

  let negative = false;
  if (text.startsWith('-') || text.startsWith('−')) {
    negative = true;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }
  if (negative && !allowNegative) return { ok: false, error: 'Enter a positive amount' };

  const match = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) {
    return { ok: false, error: 'Enter a valid number, e.g. 1,234.50' };
  }
  const whole = match[1] ?? '';
  const fraction = match[2] ?? '';
  const digits = minorUnits(currency);
  if (fraction.length > digits) {
    return {
      ok: false,
      error:
        digits === 0
          ? `${currency.toUpperCase()} has no decimal places`
          : `${currency.toUpperCase()} allows at most ${digits} decimal places`,
    };
  }

  const minorText = ((whole || '0') + fraction.padEnd(digits, '0')).replace(/^0+(?=\d)/, '');
  const value = Number(minorText);
  if (!Number.isSafeInteger(value)) return { ok: false, error: 'Amount is too large' };
  if (value === 0 && !allowZero) return { ok: false, error: 'Amount must be more than zero' };

  return { ok: true, minor: negative && value !== 0 ? -value : value };
}

/**
 * Minor units → a plain decimal string for an input field: 123450 (INR) → "1234.50".
 * No grouping and no symbol, so it round-trips through parseAmount.
 */
export function toDecimalString(minor: number, currency: string): string {
  const digits = minorUnits(currency);
  const negative = minor < 0;
  const abs = String(Math.abs(minor));
  if (digits === 0) return (negative ? '-' : '') + abs;
  const padded = abs.padStart(digits + 1, '0');
  const whole = padded.slice(0, -digits);
  const fraction = padded.slice(-digits);
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

export interface FormatMoneyOptions {
  /** `indian` → 1,23,456 (default, D2); `international` → 123,456. */
  grouping?: DigitGrouping;
  /** Show the currency symbol or code. Default true. */
  symbol?: boolean;
  /** Always show decimals, even for whole amounts. Default false (₹450, but ₹450.50). */
  alwaysShowDecimals?: boolean;
  /** Show a "+" for positive amounts. Default false. Zero never gets a sign. */
  signed?: boolean;
  /** Round to whole units (totals, net worth, summary tiles): ₹12,34,567.89 → ₹12,34,568. */
  whole?: boolean;
}

const LOCALE: Record<DigitGrouping, string> = { indian: 'en-IN', international: 'en-US' };

/** Format minor units for display: formatMoney(12345600, 'INR') → "₹1,23,456". */
export function formatMoney(
  minor: number,
  currency: string,
  options: FormatMoneyOptions = {},
): string {
  const {
    grouping = DEFAULT_DIGIT_GROUPING,
    symbol = true,
    alwaysShowDecimals = false,
    signed = false,
    whole = false,
  } = options;
  const code = currency.toUpperCase();
  const digits = minorUnits(code);
  const fractionDigits = whole ? 0 : digits;
  const formatter = new Intl.NumberFormat(LOCALE[grouping], {
    ...(symbol
      ? { style: 'currency' as const, currency: code, currencyDisplay: 'narrowSymbol' as const }
      : {}),
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    trailingZeroDisplay: alwaysShowDecimals ? 'auto' : 'stripIfInteger',
    // 'negative' and 'exceptZero' never print "-₹0" for −0 or an amount that rounds to zero.
    signDisplay: signed ? 'exceptZero' : 'negative',
  });
  // Display only: converting to a float here is safe because the result is never used in maths.
  return formatter.format(minor / 10 ** digits);
}

/** Indian compact units, largest first. */
const INDIAN_UNITS = [
  [1e7, 'Cr'],
  [1e5, 'L'],
  [1e3, 'K'],
] as const;

/**
 * A short amount for chart axes and small tiles, never for lists (on Indian statements "Cr" also
 * means credit). Indian grouping: one decimal with K, L and Cr, carrying 99,950 up to "₹1L" and
 * 99,95,000 to "₹1Cr"; below 1,000 the whole number. International grouping: "₹1.2M".
 * Display only (R13): the amount becomes a float just to be formatted.
 */
export function formatCompact(
  minor: number,
  currency: string,
  grouping: DigitGrouping = DEFAULT_DIGIT_GROUPING,
): string {
  const code = currency.toUpperCase();
  const major = minor / 10 ** minorUnits(code);
  const money = (maximumFractionDigits: number, notation?: 'compact') =>
    new Intl.NumberFormat(LOCALE[grouping], {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0,
      maximumFractionDigits,
      signDisplay: 'negative',
      ...(notation ? { notation } : {}),
    });
  if (grouping === 'international') return money(1, 'compact').format(major);

  const abs = Math.abs(major);
  let i = INDIAN_UNITS.findIndex(([unit]) => abs >= unit);
  if (i === -1) return money(0).format(major);
  let scaled = Math.round((abs / INDIAN_UNITS[i]![0]) * 10) / 10;
  // 99,950 rounds to 100K: show the next unit up instead (₹1L).
  if (i > 0 && scaled >= INDIAN_UNITS[i - 1]![0] / INDIAN_UNITS[i]![0]) {
    i -= 1;
    scaled = Math.round((abs / INDIAN_UNITS[i]![0]) * 10) / 10;
  }
  return `${money(1).format(major < 0 ? -scaled : scaled)}${INDIAN_UNITS[i]![1]}`;
}

/** Compact units per grouping, largest first. */
const COMPACT_UNITS: Record<DigitGrouping, readonly number[]> = {
  indian: [1e7, 1e5, 1e3],
  international: [1e12, 1e9, 1e6, 1e3],
};

/**
 * A chart-axis label: `formatCompact` when one decimal shows the value exactly ("₹1.5L"),
 * otherwise the whole amount ("₹1,02,000"), so a gridline is never labelled with a rounded value.
 */
export function formatAxisMoney(
  minor: number,
  currency: string,
  grouping: DigitGrouping = DEFAULT_DIGIT_GROUPING,
): string {
  const scale = 10 ** minorUnits(currency);
  const abs = Math.abs(minor) / scale;
  const unit = COMPACT_UNITS[grouping].find((u) => abs >= u) ?? 1;
  const tenths = (abs / unit) * 10;
  return Math.abs(tenths - Math.round(tenths)) < 1e-9
    ? formatCompact(minor, currency, grouping)
    : formatMoney(minor, currency, { grouping, whole: true });
}

/** Steps an axis may use, per power of ten: 1, 2 and 5 keep compact labels short and exact. */
const NICE_STEPS = [1, 2, 5] as const;

/**
 * A chart's value domain with round gridlines: [lo, hi] in minor units, made of `intervals` equal
 * steps of 1, 2 or 5 × 10ⁿ, always including zero (bars start at zero) and the data's range.
 * With `tickCount = intervals + 1`, the axis ticks land on round amounts (₹50K, ₹1L, ₹1.5L).
 */
export function niceAxisDomain(
  [dataMin, dataMax]: readonly [number, number],
  intervals = 4,
): [number, number] {
  const min = Math.min(0, Number.isFinite(dataMin) ? dataMin : 0);
  const max = Math.max(0, Number.isFinite(dataMax) ? dataMax : 0);
  if (min === max) return [0, intervals];
  let power = 10 ** Math.floor(Math.log10((max - min) / intervals));
  let i = 0;
  for (;;) {
    const step = NICE_STEPS[i]! * power;
    const lo = Math.floor(min / step) * step;
    if (step >= (max - min) / intervals && lo + intervals * step >= max) {
      return [lo, lo + intervals * step];
    }
    i += 1;
    if (i === NICE_STEPS.length) {
      i = 0;
      power *= 10;
    }
  }
}
