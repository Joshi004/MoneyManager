/**
 * Money utilities (R13): amounts are integer minor units plus an ISO 4217 currency code.
 * Floats are only ever used to *display* a value, never to calculate one.
 */

export type DigitGrouping = 'international' | 'indian';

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
  /** `international` → 123,456 (default, matches the sheet); `indian` → 1,23,456. */
  grouping?: DigitGrouping;
  /** Show the currency symbol or code. Default true. */
  symbol?: boolean;
  /** Always show decimals, even for whole amounts. Default false (₹450, but ₹450.50). */
  alwaysShowDecimals?: boolean;
  /** Show a "+" for positive amounts. Default false. */
  signed?: boolean;
}

/** Format minor units for display: formatMoney(12345600, 'INR') → "₹123,456". */
export function formatMoney(
  minor: number,
  currency: string,
  options: FormatMoneyOptions = {},
): string {
  const {
    grouping = 'international',
    symbol = true,
    alwaysShowDecimals = false,
    signed = false,
  } = options;
  const code = currency.toUpperCase();
  const digits = minorUnits(code);
  const formatter = new Intl.NumberFormat(grouping === 'indian' ? 'en-IN' : 'en-US', {
    ...(symbol
      ? { style: 'currency' as const, currency: code, currencyDisplay: 'narrowSymbol' as const }
      : {}),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    trailingZeroDisplay: alwaysShowDecimals ? 'auto' : 'stripIfInteger',
    signDisplay: signed ? 'exceptZero' : 'auto',
  });
  // Display only: converting to a float here is safe because the result is never used in maths.
  return formatter.format(minor / 10 ** digits);
}
