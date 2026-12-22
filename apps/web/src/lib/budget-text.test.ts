import { describe, expect, it } from 'vitest';
import { statusText, valueText } from './budget-text';

const whole = (minor: number, currency: string) =>
  `${currency === 'INR' ? '₹' : currency}${Math.round(minor / 100).toLocaleString('en-US')}`;

const line = (status: 'over' | 'pace' | 'ok' | 'spent' | 'none', spent: number) => ({
  spent,
  limit: status === 'none' ? null : 800000,
  expected: status === 'none' ? null : 600000,
  status,
});

describe('statusText', () => {
  it('says how far over the limit or the pace', () => {
    expect(statusText(line('over', 940000), 'INR', whole)).toBe('₹1,400 over');
    expect(statusText(line('pace', 650000), 'INR', whole)).toBe('₹500 over pace');
  });
  it('uses words for the rest, and nothing without a limit', () => {
    expect(statusText(line('ok', 100000), 'INR', whole)).toBe('On track');
    expect(statusText(line('spent', 800000), 'INR', whole)).toBe('Spent');
    expect(statusText(line('none', 100000), 'INR', whole)).toBeNull();
  });
});

describe('valueText', () => {
  it('adds the expected amount in the current month only', () => {
    const l = { spent: 820000, limit: 1000000, expected: 677400 };
    expect(valueText({ ...l, timing: 'current' }, 'INR', whole)).toBe(
      '₹8,200 of ₹10,000, ₹6,774 expected by today',
    );
    expect(valueText({ ...l, timing: 'past' }, 'INR', whole)).toBe('₹8,200 of ₹10,000');
  });
});
