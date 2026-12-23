import { describe, expect, it } from 'vitest';
import { isLongMoney, percentText, wholeIsZero } from './money-display';

describe('isLongMoney', () => {
  it('keeps everyday amounts at full size', () => {
    expect(isLongMoney('₹12,34,567')).toBe(false);
    expect(isLongMoney('-₹1,23,456.50')).toBe(true);
    expect(isLongMoney('₹1,23,45,678')).toBe(false);
    expect(isLongMoney('₹12,34,56,789')).toBe(true);
  });
});

describe('wholeIsZero', () => {
  it('is true under half a unit, by the currency’s minor units', () => {
    expect(wholeIsZero(0, 'INR')).toBe(true);
    expect(wholeIsZero(49, 'INR')).toBe(true);
    expect(wholeIsZero(-49, 'INR')).toBe(true);
    expect(wholeIsZero(50, 'INR')).toBe(false);
    expect(wholeIsZero(-50, 'INR')).toBe(false);
    expect(wholeIsZero(1, 'JPY')).toBe(false);
    expect(wholeIsZero(499, 'KWD')).toBe(true);
  });
});

describe('percentText', () => {
  it('reads whole percents by default and one decimal where it matters', () => {
    expect(percentText(3_450)).toBe('35 %');
    expect(percentText(3_440)).toBe('34 %');
    expect(percentText(3_450, { decimals: 1 })).toBe('34.5 %');
    expect(percentText(3_600, { decimals: 1 })).toBe('36.0 %');
    expect(percentText(3_600, { decimals: 1, trim: true })).toBe('36 %');
    expect(percentText(30, { decimals: 1, trim: true })).toBe('0.3 %');
  });

  it('never shows a positive sliver as 0', () => {
    expect(percentText(40)).toBe('<1 %');
    expect(percentText(4, { decimals: 1 })).toBe('<0.1 %');
    expect(percentText(0)).toBe('0 %');
    expect(percentText(0, { decimals: 1 })).toBe('0.0 %');
  });

  it('signs on request; negatives always', () => {
    expect(percentText(1_230, { decimals: 1, signed: true })).toBe('+12.3 %');
    expect(percentText(-400, { decimals: 1, signed: true })).toBe('-4.0 %');
    expect(percentText(-400, { decimals: 1 })).toBe('-4.0 %');
    expect(percentText(0, { decimals: 1, signed: true })).toBe('0.0 %');
  });
});
