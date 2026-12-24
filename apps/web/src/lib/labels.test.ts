import { describe, expect, it } from 'vitest';
import { transferLabel } from './labels';

describe('transferLabel', () => {
  it('names a transfer by its two accounts', () => {
    expect(transferLabel('bank', 'credit_card')).toBe('Card payment');
    expect(transferLabel('bank', 'lent')).toBe('Owed');
    expect(transferLabel('lent', 'bank')).toBe('Paid back');
    // Between two people's balances nobody has paid anything back.
    expect(transferLabel('lent', 'lent')).toBe('Transfer');
    expect(transferLabel('bank', 'bank')).toBe('Transfer');
    expect(transferLabel(undefined, undefined)).toBe('Transfer');
  });
});
