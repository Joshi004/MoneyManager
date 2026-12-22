import { describe, expect, it } from 'vitest';
import {
  applyKey,
  groupTyped,
  spokenAmount,
  sumResult,
  ungroupTyped,
  type AmountKey,
} from './amount-keys';

const type = (keys: AmountKey[], currency = 'INR', start = '') =>
  keys.reduce((text, k) => applyKey(text, k, currency), start);

describe('applyKey', () => {
  it('types digits, a decimal point and operators', () => {
    expect(type(['1', '2', '0', '+', '4', '5'])).toBe('120+45');
    expect(type(['9', '.', '5', '0'])).toBe('9.50');
  });
  it('stops at the currency decimals for an amount, allows more for a factor', () => {
    expect(type(['1', '.', '2', '3', '4'])).toBe('1.23');
    expect(type(['1', '0', '×', '1', '.', '0', '7', '5'])).toBe('10×1.075');
  });
  it('has no decimal point in JPY amounts, but in factors', () => {
    expect(type(['5', '.', '0'], 'JPY')).toBe('50');
    expect(type(['5', '÷', '2', '.', '5'], 'JPY')).toBe('5÷2.5');
  });
  it('allows one decimal point per number, and starts ".5" as "0.5"', () => {
    expect(type(['1', '.', '.', '5'])).toBe('1.5');
    expect(type(['.', '5'])).toBe('0.5');
    expect(type(['1', '+', '.', '5'])).toBe('1+0.5');
  });
  it('replaces an operator, and ignores one at the start', () => {
    expect(type(['+'])).toBe('');
    expect(type(['1', '2', '0', '+', '×'])).toBe('120×');
  });
  it('drops leading zeros', () => {
    expect(type(['0', '0', '5'])).toBe('5');
    expect(type(['1', '+', '0', '7'])).toBe('1+7');
    expect(type(['0', '.', '5'])).toBe('0.5');
  });
  it('deletes and clears', () => {
    expect(type(['1', '2', 'backspace'])).toBe('1');
    expect(type(['1', '2', 'clear'])).toBe('');
    expect(type(['backspace'])).toBe('');
  });
  it('stops at 40 characters', () => {
    expect(type(Array<AmountKey>(50).fill('9')).length).toBe(40);
  });
});

describe('groupTyped', () => {
  it('groups each number, keeping decimals and operators as typed', () => {
    expect(groupTyped('123456.5', 'indian')).toBe('1,23,456.5');
    expect(groupTyped('123456.5', 'international')).toBe('123,456.5');
    expect(groupTyped('1250+45×2', 'indian')).toBe('1,250+45×2');
    expect(groupTyped('1234.', 'indian')).toBe('1,234.');
    expect(groupTyped('0.123456', 'indian')).toBe('0.123456');
    expect(groupTyped('', 'indian')).toBe('');
  });
  it('is exact for long numbers', () => {
    expect(groupTyped('12345678901234567890', 'international')).toBe('12,345,678,901,234,567,890');
  });
  it('round-trips with ungroupTyped', () => {
    expect(ungroupTyped(groupTyped('1234567+89.5', 'indian'))).toBe('1234567+89.5');
  });
});

describe('sumResult and spokenAmount', () => {
  it('shows a result for a sum only', () => {
    expect(sumResult('120+45', 'INR', 'indian')).toBe('165');
    expect(sumResult('100000+0.5', 'INR', 'indian')).toBe('1,00,000.50');
    expect(sumResult('120', 'INR', 'indian')).toBeNull();
    expect(sumResult('1/0', 'INR', 'indian')).toBeNull();
  });
  it('reads the amount out', () => {
    expect(spokenAmount('', 'INR', 'indian')).toBe('No amount, INR');
    expect(spokenAmount('1250', 'INR', 'indian')).toBe('1,250 INR');
    expect(spokenAmount('120+45', 'INR', 'indian')).toBe('120+45 equals 165 INR');
  });
});
