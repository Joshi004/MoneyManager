import { describe, expect, it } from 'vitest';
import { groupAmountInput, ungroupAmountInput } from './money-input';

describe('groupAmountInput', () => {
  it('groups Indian and international amounts', () => {
    expect(groupAmountInput('123456', 'INR', 'indian')).toBe('1,23,456');
    expect(groupAmountInput('123456', 'INR', 'international')).toBe('123,456');
    expect(groupAmountInput('1234567.5', 'INR', 'indian')).toBe('12,34,567.50');
  });
  it('keeps decimals the owner typed, and none when there were none', () => {
    expect(groupAmountInput('450.00', 'INR', 'indian')).toBe('450.00');
    expect(groupAmountInput('450', 'INR', 'indian')).toBe('450');
  });
  it('re-groups an amount typed with its own commas', () => {
    expect(groupAmountInput('12,3456', 'AED', 'international')).toBe('123,456');
  });
  it('leaves invalid text as typed, for the form to explain', () => {
    expect(groupAmountInput('12.3.4', 'INR', 'indian')).toBe('12.3.4');
    expect(groupAmountInput('1.234', 'INR', 'indian')).toBe('1.234');
    expect(groupAmountInput('-50', 'INR', 'indian')).toBe('-50');
  });
  it('allows a negative amount when asked', () => {
    expect(groupAmountInput('-125000', 'INR', 'indian', true)).toBe('-1,25,000');
  });
  it('clears blank text', () => {
    expect(groupAmountInput('  ', 'INR', 'indian')).toBe('');
  });
});

describe('ungroupAmountInput', () => {
  it('drops grouping for editing', () => {
    expect(ungroupAmountInput('12,34,567.50')).toBe('1234567.50');
    expect(ungroupAmountInput('1 234')).toBe('1234');
  });
});
