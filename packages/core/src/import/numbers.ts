/**
 * Exact number handling for imported spreadsheet cells (R13). A cell's cached number arrives as
 * the decimal text of the stored double (e.g. "12345.67" or "1e-7"); it becomes minor units with
 * BigInt arithmetic, rounded half away from zero, never through float multiplication.
 */
import { decimalToScaled } from '../fx';

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** Decimal text → minor units with `digits` decimals: ("-12.345", 2) → -1235. */
export function decimalToMinor(text: string, digits = 2): number {
  const match = DECIMAL.exec(text.trim());
  if (!match || ((match[2] ?? '') === '' && (match[3] ?? '') === '')) {
    throw new RangeError(`Not a number: ${text}`);
  }
  const negative = match[1] === '-';
  const all = (match[2] ?? '') + (match[3] ?? '');
  // Where the decimal point falls in `all` once scaled to minor units.
  const point = (match[2] ?? '').length + Number(match[4] ?? 0) + digits;
  let minor: bigint;
  if (point >= all.length) minor = BigInt(all || '0') * 10n ** BigInt(point - all.length);
  else if (point < 0) minor = 0n;
  else {
    minor = BigInt(all.slice(0, point) || '0');
    if (Number(all[point]) >= 5) minor += 1n;
  }
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError(`Amount too large: ${text}`);
  const n = Number(minor);
  return negative && n !== 0 ? -n : n;
}

/**
 * A balance written as `=<amount>*<rate>` (the cash sheet's foreign-currency cells, SPEC §6.5):
 * the amount in minor units of its currency and the rate scaled by 10¹⁰ ("1 unit = x base").
 * Null for any other formula shape.
 */
export function parseAmountTimesRate(
  formula: string,
  digits = 2,
): { amount: number; rate: number } | null {
  const m = /^\s*=?\s*\(?\s*(-?\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)\s*\)?\s*$/.exec(formula);
  if (!m) return null;
  return { amount: decimalToMinor(m[1]!, digits), rate: decimalToScaled(m[2]!) };
}
