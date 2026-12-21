import { describe, expect, it } from 'vitest';
import {
  formatAxisMoney,
  formatCompact,
  formatMoney,
  minorUnits,
  niceAxisDomain,
  parseAmount,
  toDecimalString,
} from './money';

describe('minorUnits', () => {
  it.each([
    ['INR', 2],
    ['AED', 2],
    ['USD', 2],
    ['inr', 2],
    ['JPY', 0],
    ['KWD', 3],
  ])('%s has %i decimals', (currency, digits) => {
    expect(minorUnits(currency)).toBe(digits);
  });
});

describe('parseAmount', () => {
  const ok = (input: string, currency = 'INR', opts = {}) => {
    const r = parseAmount(input, currency, opts);
    if (!r.ok) throw new Error(r.error);
    return r.minor;
  };

  it.each([
    ['1,234.50', 123450],
    ['1234.5', 123450],
    ['1234', 123400],
    ['1,23,456', 12345600],
    ['123,456', 12345600],
    [' 450 ', 45000],
    ['0.01', 1],
    ['.5', 50],
    ['5.', 500],
    ['007', 700],
    ['1 234,00'.replace(',', '.'), 123400],
  ])('parses %s as %i paise', (input, minor) => {
    expect(ok(input)).toBe(minor);
  });

  it('handles currencies without decimals', () => {
    expect(ok('1,500', 'JPY')).toBe(1500);
    expect(parseAmount('1.5', 'JPY')).toEqual({ ok: false, error: 'JPY has no decimal places' });
  });

  it('handles three-decimal currencies', () => {
    expect(ok('1.234', 'KWD')).toBe(1234);
  });

  it('never uses float arithmetic (0.1 + 0.2 style inputs stay exact)', () => {
    expect(ok('0.29')).toBe(29);
    expect(ok('1.15')).toBe(115);
    expect(ok('4.35')).toBe(435);
    expect(ok('19999999.99')).toBe(1999999999);
  });

  it.each([
    ['', 'Enter an amount'],
    ['   ', 'Enter an amount'],
    ['abc', 'Enter a valid number, e.g. 1,234.50'],
    ['1.2.3', 'Enter a valid number, e.g. 1,234.50'],
    ['.', 'Enter a valid number, e.g. 1,234.50'],
    ['1.234', 'INR allows at most 2 decimal places'],
    ['-5', 'Enter a positive amount'],
    ['0', 'Amount must be more than zero'],
    ['0.00', 'Amount must be more than zero'],
    ['99999999999999999', 'Amount is too large'],
  ])('rejects %j', (input, error) => {
    expect(parseAmount(input, 'INR')).toEqual({ ok: false, error });
  });

  it('allows negative and zero when asked (opening balances)', () => {
    expect(ok('-5,000', 'INR', { allowNegative: true })).toBe(-500000);
    expect(ok('−5000', 'INR', { allowNegative: true })).toBe(-500000);
    expect(ok('0', 'INR', { allowZero: true })).toBe(0);
    expect(ok('-0', 'INR', { allowNegative: true, allowZero: true })).toBe(0);
  });
});

describe('toDecimalString', () => {
  it.each([
    [123450, 'INR', '1234.50'],
    [1, 'INR', '0.01'],
    [0, 'INR', '0.00'],
    [-500000, 'INR', '-5000.00'],
    [1500, 'JPY', '1500'],
    [1234, 'KWD', '1.234'],
  ])('%i %s → %s', (minor, currency, text) => {
    expect(toDecimalString(minor, currency)).toBe(text);
  });

  it('round-trips through parseAmount', () => {
    for (const minor of [1, 99, 100, 123450, 12345600]) {
      expect(parseAmount(toDecimalString(minor, 'INR'), 'INR')).toEqual({ ok: true, minor });
    }
  });
});

describe('formatMoney', () => {
  it('uses Indian grouping by default (D2)', () => {
    expect(formatMoney(12345600, 'INR')).toBe('₹1,23,456');
    expect(formatMoney(123456789, 'INR')).toBe('₹12,34,567.89');
  });

  it('supports international grouping', () => {
    expect(formatMoney(12345600, 'INR', { grouping: 'international' })).toBe('₹123,456');
    expect(formatMoney(123456789, 'INR', { grouping: 'international' })).toBe('₹1,234,567.89');
  });

  it('groups every currency the same way, with its symbol or code', () => {
    expect(formatMoney(12345650, 'AED')).toBe('AED\u00a01,23,456.50');
    expect(formatMoney(12345650, 'USD')).toBe('$1,23,456.50');
    expect(formatMoney(1234567, 'JPY')).toBe('¥12,34,567');
    expect(formatMoney(1234567, 'KWD')).toBe('KWD\u00a01,234.567');
  });

  it('never shows a minus on zero', () => {
    expect(formatMoney(0, 'INR')).toBe('₹0');
    expect(formatMoney(-0, 'INR')).toBe('₹0');
    expect(formatMoney(0, 'INR', { signed: true })).toBe('₹0');
    expect(formatMoney(-40, 'INR', { whole: true })).toBe('₹0');
  });

  it('rounds to whole units for totals', () => {
    expect(formatMoney(123456789, 'INR', { whole: true })).toBe('₹12,34,568');
    expect(formatMoney(123456749, 'INR', { whole: true })).toBe('₹12,34,567');
    expect(formatMoney(-123456789, 'INR', { whole: true })).toBe('-₹12,34,568');
    expect(formatMoney(123450, 'INR', { whole: true, signed: true })).toBe('+₹1,235');
    expect(formatMoney(1234567, 'JPY', { whole: true })).toBe('¥12,34,567');
  });

  it('shows decimals only when needed, unless asked', () => {
    expect(formatMoney(45050, 'INR')).toBe('₹450.50');
    expect(formatMoney(45000, 'INR')).toBe('₹450');
    expect(formatMoney(45000, 'INR', { alwaysShowDecimals: true })).toBe('₹450.00');
  });

  it('formats negative balances', () => {
    expect(formatMoney(-545000, 'INR')).toBe('-₹5,450');
  });

  it('always shows the currency', () => {
    expect(formatMoney(5000, 'AED')).toMatch(/AED|د\.إ/);
    expect(formatMoney(2000, 'USD')).toBe('$20');
    expect(formatMoney(1500, 'JPY')).toBe('¥1,500');
  });

  it('can omit the symbol and show a sign', () => {
    expect(formatMoney(123450, 'INR', { symbol: false })).toBe('1,234.50');
    expect(formatMoney(45000, 'INR', { signed: true })).toBe('+₹450');
  });
});

describe('formatCompact', () => {
  const inr = (major: number) => formatCompact(Math.round(major * 100), 'INR');

  it('uses K, L and Cr with one decimal (research 03 §5)', () => {
    expect(inr(950)).toBe('₹950');
    expect(inr(999.4)).toBe('₹999');
    expect(inr(1000)).toBe('₹1K');
    expect(inr(12345)).toBe('₹12.3K');
    expect(inr(50000)).toBe('₹50K');
    expect(inr(95000)).toBe('₹95K');
    expect(inr(99949)).toBe('₹99.9K');
    expect(inr(150000)).toBe('₹1.5L');
    expect(inr(1234567)).toBe('₹12.3L');
    expect(inr(34000000)).toBe('₹3.4Cr');
    expect(inr(12345678901)).toBe('₹1,234.6Cr');
  });

  it('carries up to the next unit instead of showing 100K or 100L', () => {
    expect(inr(99950)).toBe('₹1L');
    expect(inr(9995000)).toBe('₹1Cr');
  });

  it('handles zero and negatives', () => {
    expect(inr(0)).toBe('₹0');
    expect(formatCompact(-0, 'INR')).toBe('₹0');
    expect(inr(-50000)).toBe('-₹50K');
    expect(inr(-1234567)).toBe('-₹12.3L');
  });

  it('keeps the currency code for other currencies', () => {
    expect(formatCompact(12345650, 'AED')).toBe('AED\u00a01.2L');
    expect(formatCompact(5000000, 'JPY')).toBe('¥50L');
  });

  it('follows international grouping', () => {
    expect(formatCompact(123456700, 'INR', 'international')).toBe('₹1.2M');
    expect(formatCompact(5000000, 'INR', 'international')).toBe('₹50K');
    expect(formatCompact(-5000000, 'INR', 'international')).toBe('-₹50K');
  });
});

describe('formatAxisMoney', () => {
  it('is compact when one decimal is exact', () => {
    expect(formatAxisMoney(5000000, 'INR')).toBe('₹50K');
    expect(formatAxisMoney(15000000, 'INR')).toBe('₹1.5L');
    expect(formatAxisMoney(0, 'INR')).toBe('₹0');
    expect(formatAxisMoney(-2000000, 'INR')).toBe('-₹20K');
    expect(formatAxisMoney(150000000, 'INR', 'international')).toBe('₹1.5M');
  });

  it('shows the whole amount rather than a rounded label', () => {
    expect(formatAxisMoney(28500000, 'INR')).toBe('₹2,85,000');
    expect(formatAxisMoney(10200000, 'INR')).toBe('₹1,02,000');
    expect(formatAxisMoney(128500000, 'INR', 'international')).toBe('₹1,285,000');
  });
});

describe('niceAxisDomain', () => {
  it('uses four steps of 1, 2 or 5 × 10ⁿ from zero', () => {
    // Total Cash up to ₹3,80,000: steps of ₹1L, not ₹95K.
    expect(niceAxisDomain([0, 38000000])).toEqual([0, 40000000]);
    expect(niceAxisDomain([0, 18000000])).toEqual([0, 20000000]);
    expect(niceAxisDomain([0, 21000000])).toEqual([0, 40000000]);
    expect(niceAxisDomain([0, 4500])).toEqual([0, 8000]);
  });

  it('includes zero and negative values', () => {
    expect(niceAxisDomain([5000000, 12000000])).toEqual([0, 20000000]);
    expect(niceAxisDomain([-3500000, 6000000])).toEqual([-5000000, 15000000]);
    expect(niceAxisDomain([-3000000, -1000000])).toEqual([-3000000, 1000000]);
  });

  it('handles an empty or flat range', () => {
    expect(niceAxisDomain([0, 0])).toEqual([0, 4]);
    expect(niceAxisDomain([Infinity, -Infinity])).toEqual([0, 4]);
  });
});
