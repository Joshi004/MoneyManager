import { formatMoney } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { firstOpenMonth, resetText, startText } from './reset-balance';

const money = (minor: number, currency: string) => formatMoney(minor, currency);
const bank = { type: 'bank', currency: 'INR' } as const;

describe('resetText', () => {
  it('names each part', () => {
    const expense = { type: 'expense', amount: 200_00 };
    expect(resetText({ openingChange: -500_00, adjustment: expense }, bank, money)).toBe(
      'Starting balance corrected by ₹500. ₹200 recorded as unaccounted spending.',
    );
    expect(resetText({ openingChange: 500_00, adjustment: null }, bank, money)).toBe(
      'Starting balance corrected by ₹500.',
    );
    expect(
      resetText({ openingChange: 0, adjustment: { type: 'income', amount: 50_00 } }, bank, money),
    ).toBe('₹50 recorded as unaccounted income.');
    expect(resetText({ openingChange: 0, adjustment: null }, bank, money)).toBe(
      'Same as the app’s balance.',
    );
  });

  it('an `other` account changes its value', () => {
    const gold = { type: 'other', currency: 'INR' } as const;
    expect(
      resetText({ openingChange: 0, adjustment: { type: 'income', amount: 50_00 } }, gold, money),
    ).toBe('₹50 more, recorded as a value change (not income or spending).');
  });
});

it('startText shows a card as outstanding', () => {
  const card = {
    type: 'credit_card',
    currency: 'INR',
    openingBalance: 0,
    openingDate: '2026-11-01',
  } as const;
  expect(startText(-18_000_00, card, money)).toBe(
    'On 1 Nov 2026: ₹0 → ₹18,000. Not spending or income.',
  );
});

describe('firstOpenMonth', () => {
  const at = { date: '2027-01-05', month: 'open', anchor: null, neverChecked: false } as const;
  const item = (month: string, status: 'open' | 'locked', kind: 'full' | 'snapshot_only') => ({
    month,
    status,
    kind,
  });
  const months = [
    item('2027-01', 'open', 'full'),
    item('2026-12', 'open', 'full'),
    item('2026-11', 'open', 'full'),
    item('2026-10', 'open', 'snapshot_only'),
    item('2026-09', 'locked', 'full'),
  ];
  const account = { openingDate: '2026-01-01' };

  it('is the first open live month after the latest actual balance', () => {
    const anchored = (month: string) => ({ ...at, anchor: { month, balance: 0 } });
    expect(firstOpenMonth(account, anchored('2026-11'), months)).toBe('2026-12');
    expect(firstOpenMonth(account, anchored('2026-09'), months)).toBe('2026-11');
    expect(firstOpenMonth(account, anchored('2026-12'), months)).toBeNull();
  });

  it('without one, from the month the account opened; never for an account never checked', () => {
    expect(firstOpenMonth(account, at, months)).toBe('2026-11');
    expect(firstOpenMonth({ openingDate: '2026-12-10' }, at, months)).toBe('2026-12');
    expect(firstOpenMonth({ openingDate: '2027-01-01' }, at, months)).toBeNull();
    expect(firstOpenMonth(account, { ...at, neverChecked: true }, months)).toBeNull();
  });
});
