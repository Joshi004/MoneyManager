import { describe, expect, it } from 'vitest';
import { netWorth, type NetWorthAccount } from './net-worth';

// Phase 8.7b (SPEC §6.6, v0.21). Synthetic accounts.
const acc = (over: Partial<NetWorthAccount> & Pick<NetWorthAccount, 'id'>): NetWorthAccount => ({
  type: 'bank',
  status: 'active',
  hideBalance: false,
  currency: 'INR',
  balance: 0,
  ...over,
});

describe('netWorth', () => {
  it('adds cash, the portfolio and the open other accounts, in the base currency', () => {
    const w = netWorth(
      [
        acc({ id: 'bank', balance: 1_00_000_00 }),
        acc({ id: 'card', type: 'credit_card', balance: -12_000_00 }),
        acc({ id: 'aed', currency: 'AED', balance: 1_000_00, baseBalance: 23_281_14 }),
        acc({ id: 'pf', type: 'other', balance: 5_00_000_00 }),
        acc({ id: 'old', type: 'other', status: 'closed', balance: 9_00 }),
        acc({ id: 'imported', type: 'other', hideBalance: true, balance: -5_00_000_00 }),
        acc({ id: 'usd', currency: 'USD', balance: 10_00, baseBalance: null }),
      ],
      'INR',
      3_00_000_00,
    );
    expect(w).toEqual({
      cash: 1_11_281_14,
      investments: 3_00_000_00,
      other: 5_00_000_00,
      total: 9_11_281_14,
      unconverted: ['usd'],
    });
  });
});
