import { formatMoney } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { missingAnchorMonth, resetText, startText } from './reset-balance';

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

it('missingAnchorMonth: only for an account that was open the month before', () => {
  const at = { date: '2027-01-03', month: 'open', anchor: null, neverChecked: false } as const;
  expect(missingAnchorMonth({ openingDate: '2026-10-01' }, at)).toBe('2026-12');
  expect(missingAnchorMonth({ openingDate: '2027-01-01' }, at)).toBeNull();
  expect(
    missingAnchorMonth({ openingDate: '2026-10-01' }, { ...at, neverChecked: true }),
  ).toBeNull();
  const anchor = { month: '2026-12', balance: 0 };
  expect(missingAnchorMonth({ openingDate: '2026-10-01' }, { ...at, anchor })).toBeNull();
});
