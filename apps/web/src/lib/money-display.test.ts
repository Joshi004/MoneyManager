import { describe, expect, it } from 'vitest';
import { isLongMoney } from './money-display';

describe('isLongMoney', () => {
  it('keeps everyday amounts at full size', () => {
    expect(isLongMoney('₹12,34,567')).toBe(false);
    expect(isLongMoney('-₹1,23,456.50')).toBe(true);
    expect(isLongMoney('₹1,23,45,678')).toBe(false);
    expect(isLongMoney('₹12,34,56,789')).toBe(true);
  });
});
