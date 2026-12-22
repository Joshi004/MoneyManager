import { describe, expect, it } from 'vitest';
import {
  accountWealthClass,
  accountsSummary,
  netWorth,
  netWorthComposition,
  sharesBp,
  type NetWorthAccount,
} from './net-worth';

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

describe('netWorthComposition', () => {
  const accounts = [
    acc({ id: 'bank', balance: 1_00_000_00 }),
    acc({ id: 'wallet', type: 'wallet', balance: 2_000_00 }),
    acc({ id: 'card', type: 'credit_card', balance: -12_000_00 }),
    acc({ id: 'card2', type: 'credit_card', balance: 500_00 }),
    acc({ id: 'aed', currency: 'AED', balance: 1_000_00, baseBalance: 23_281_14 }),
    acc({ id: 'lent', type: 'lent', balance: 50_000_00 }),
    acc({ id: 'gold', type: 'other', balance: 5_00_000_00 }),
    acc({ id: 'old', type: 'other', status: 'closed', balance: 9_00 }),
    acc({ id: 'imported', type: 'other', hideBalance: true, balance: -5_00_000_00 }),
    acc({ id: 'usd', currency: 'USD', balance: 10_00, baseBalance: null }),
  ];
  const portfolio = { stocks: 2_00_000_00, funds: 1_00_000_00 };

  it('splits net worth into the six classes, and adds up to netWorth', () => {
    const c = netWorthComposition(accounts, 'INR', portfolio);
    const w = netWorth(accounts, 'INR', portfolio.stocks + portfolio.funds);
    expect(c.total).toBe(w.total);
    expect(c.unconverted).toEqual(['usd']);
    expect(c.classes.map((x) => [x.class, x.value, x.count])).toEqual([
      ['cash', 1_25_281_14, 3],
      ['stocks', 2_00_000_00, null],
      ['funds', 1_00_000_00, null],
      ['lent', 50_000_00, 1],
      ['other', 5_00_000_00, 1],
      // ₹12,000 owed on one card, ₹500 in credit on the other.
      ['debt', 11_500_00, 2],
    ]);
    expect(c.owed).toBe(11_500_00);
    expect(c.assets - c.owed).toBe(c.total);
    expect(c.classes.find((x) => x.class === 'debt')!.shareBp).toBeNull();
  });

  it('gives the assets shares that sum to 100 %', () => {
    const c = netWorthComposition(accounts, 'INR', portfolio);
    const shares = c.classes.map((x) => x.shareBp ?? 0);
    expect(shares.reduce((s, x) => s + x, 0)).toBe(10_000);
    // Cash ₹1,25,281.14 of ₹9,75,281.14 = 1284.56 bp; the three larger remainders (other
    // assets .70, stocks .68, lent .67) take the three basis points left.
    expect(c.classes.map((x) => x.shareBp)).toEqual([1284, 2051, 1025, 513, 5127, null]);
  });

  it('works without a portfolio, and leaves an overdrawn class out of the assets', () => {
    const c = netWorthComposition(
      [
        acc({ id: 'bank', balance: -3_000_00 }),
        acc({ id: 'lent', type: 'lent', balance: 10_000_00 }),
      ],
      'INR',
      { stocks: 0, funds: 0 },
    );
    expect(c.assets).toBe(10_000_00);
    expect(c.owed).toBe(3_000_00);
    expect(c.total).toBe(7_000_00);
    expect(c.classes.map((x) => x.shareBp)).toEqual([null, null, null, 10_000, null, null]);
  });

  it('counts a foreign account without a rate as unconverted', () => {
    const c = netWorthComposition(
      [acc({ id: 'aed', currency: 'AED', balance: 100_00, baseBalance: null })],
      'INR',
      { stocks: 0, funds: 0 },
    );
    expect(c).toMatchObject({ assets: 0, owed: 0, total: 0, unconverted: ['aed'] });
  });
});

describe('sharesBp', () => {
  it('rounds by largest remainder so the shares sum to 10 000', () => {
    expect(sharesBp([1, 1, 1])).toEqual([3334, 3333, 3333]);
    expect(sharesBp([2, 1])).toEqual([6667, 3333]);
    expect(sharesBp([0, 0])).toEqual([0, 0]);
  });
});
