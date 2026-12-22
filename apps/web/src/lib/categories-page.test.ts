import type { Category } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { alsoUnderText, categoryDetail, limitValueText, orderDraftOf } from './categories-page';
import { buildCategoryTree } from './categories';

const whole = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN')}`;

describe('categoryDetail', () => {
  it('reads spending and the limit', () => {
    expect(categoryDetail(820_000, 1_000_000, 'INR', whole)).toEqual({
      text: '₹8,200 this month · limit ₹10,000',
      over: null,
    });
  });

  it('the limit alone when nothing is spent; spending alone without a limit', () => {
    expect(categoryDetail(0, 1_000_000, 'INR', whole)).toEqual({
      text: 'limit ₹10,000',
      over: null,
    });
    expect(categoryDetail(120_000, null, 'INR', whole)).toEqual({
      text: '₹1,200 this month',
      over: null,
    });
  });

  it('says how much is over the limit', () => {
    expect(categoryDetail(1_120_000, 1_000_000, 'INR', whole)?.over).toBe('₹1,200 over');
  });

  it('nothing without spending or a limit', () => {
    expect(categoryDetail(0, null, 'INR', whole)).toBeNull();
  });
});

const cat = (id: string, parentId: string | null, sortOrder: number, isSystem = false): Category =>
  ({
    id,
    name: id,
    kind: 'expense',
    parentId,
    isSystem,
    sortOrder,
    archivedAt: null,
    icon: null,
    color: null,
  }) as unknown as Category;

describe('orderDraftOf', () => {
  it('takes the movable categories in the order shown, system ones left out', () => {
    const tree = buildCategoryTree([
      cat('groceries', null, 1),
      cat('food', null, 0),
      cat('uncategorized', null, 900, true),
      cat('delivery', 'food', 1),
      cat('restaurants', 'food', 0),
    ]);
    expect(orderDraftOf(tree)).toEqual({
      top: ['food', 'groceries'],
      subs: { food: ['restaurants', 'delivery'] },
    });
  });
});

describe('limitValueText', () => {
  it('the amount in its currency and the month it starts', () => {
    const limit = { amount: 1_000_000, currency: 'INR', startMonth: '2026-12' };
    expect(limitValueText(limit, '2026-12', whole)).toBe('₹10,000 from Dec');
    expect(limitValueText({ ...limit, startMonth: '2025-04' }, '2026-12', whole)).toBe(
      '₹10,000 from Apr 2025',
    );
    expect(limitValueText(null, '2026-12', whole)).toBe('No limit');
    expect(limitValueText({ ...limit, amount: null }, '2026-12', whole)).toBe('No limit');
  });
});

describe('alsoUnderText', () => {
  it('names one parent or several', () => {
    expect(alsoUnderText('Fuel', ['Transport'])).toBe(
      'Fuel is also under Transport. They stay separate; pickers show each with its parent.',
    );
    expect(alsoUnderText(' Fuel ', ['Transport', 'Travel', 'Car'])).toMatch(
      /^Fuel is also under Transport, Travel and Car\./,
    );
  });
});
