import { describe, expect, it } from 'vitest';
import { formatMoney, minorUnits, parseAmount, toDecimalString } from './money';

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
    ['4,43,106', 44310600],
    ['443,106', 44310600],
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
    for (const minor of [1, 99, 100, 123450, 44310600]) {
      expect(parseAmount(toDecimalString(minor, 'INR'), 'INR')).toEqual({ ok: true, minor });
    }
  });
});

describe('formatMoney', () => {
  it('uses international grouping by default, like the sheet', () => {
    expect(formatMoney(44310600, 'INR')).toBe('₹443,106');
  });

  it('supports Indian grouping', () => {
    expect(formatMoney(44310600, 'INR', { grouping: 'indian' })).toBe('₹4,43,106');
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
