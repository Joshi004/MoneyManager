import { describe, expect, it } from 'vitest';
import { accountWealthClass, accountsSummary, netWorth, type NetWorthAccount } from './net-worth';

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

describe('accountWealthClass', () => {
  it('maps each type to its part of wealth', () => {
    expect(
      (['bank', 'credit_card', 'wallet', 'cash', 'lent', 'other'] as const).map(accountWealthClass),
    ).toEqual(['cash', 'debt', 'cash', 'cash', 'lent', 'other']);
  });
});

describe('accountsSummary', () => {
  it('adds cash and card debt in the base currency; lent and other assets stay out', () => {
    const s = accountsSummary(
      [
        acc({ id: 'bank', balance: 8_00_000_00 }),
        acc({ id: 'wallet', type: 'wallet', balance: 2_000_00 }),
        acc({ id: 'card', type: 'credit_card', balance: -38_500_00 }),
        acc({ id: 'paid', type: 'credit_card', balance: 500_00 }),
        acc({ id: 'lent', type: 'lent', balance: 25_000_00 }),
        acc({ id: 'pf', type: 'other', balance: 1_00_000_00 }),
        acc({ id: 'old', status: 'closed', balance: 9_00 }),
        acc({ id: 'hidden', hideBalance: true, balance: -5_00 }),
      ],
      'INR',
    );
    // A card in credit lowers the debt, so Cash − Card debt is exact.
    expect(s).toEqual({
      cash: 8_02_000_00,
      cardDebt: 38_000_00,
      unconverted: [],
      approximate: false,
    });
  });

  it('converts a foreign account at the current rate; one without a rate is left out', () => {
    const s = accountsSummary(
      [
        acc({ id: 'bank', balance: 1_000_00 }),
        acc({ id: 'aed', currency: 'AED', balance: 100_00, baseBalance: 2_300_00 }),
        acc({
          id: 'usd',
          type: 'credit_card',
          currency: 'USD',
          balance: -10_00,
          baseBalance: null,
        }),
        acc({ id: 'gbp', type: 'lent', currency: 'GBP', balance: 10_00, baseBalance: null }),
      ],
      'INR',
    );
    expect(s).toEqual({ cash: 3_300_00, cardDebt: 0, unconverted: ['usd'], approximate: true });
  });
});
