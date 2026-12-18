import { describe, expect, it } from 'vitest';
import { baseMonthSummary, monthSummary, type SummaryCategory } from './summary';
import { txn } from './test-helpers';

const categories: SummaryCategory[] = [
  { id: 'food', name: 'Food', parentId: null },
  { id: 'restaurants', name: 'Restaurants', parentId: 'food' },
  { id: 'shopping', name: 'Shopping', parentId: null },
  { id: 'salary', name: 'Salary', parentId: null },
];

describe('monthSummary', () => {
  it('never counts transfers (card payments, lending) as spending or income', () => {
    const result = monthSummary(
      [
        txn({ type: 'expense', accountId: 'card', amount: 450_00, categoryId: 'food' }),
        txn({ type: 'income', accountId: 'hdfc', amount: 90_000_00, categoryId: 'salary' }),
        txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 5_450_00 }),
        txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'lent', amount: 1_000_00 }),
      ],
      categories,
      '2026-12',
    );
    expect(result).toEqual([
      {
        currency: 'INR',
        income: 90_000_00,
        spending: 450_00,
        expenses: 450_00,
        refunds: 0,
        spendingByCategory: [{ categoryId: 'food', name: 'Food', amount: 450_00 }],
        incomeByCategory: [{ categoryId: 'salary', name: 'Salary', amount: 90_000_00 }],
      },
    ]);
  });

  it('subtracts refunds from spending and rolls sub-categories up', () => {
    const [inr] = monthSummary(
      [
        txn({ type: 'expense', accountId: 'a', amount: 1000, categoryId: 'restaurants' }),
        txn({ type: 'expense', accountId: 'a', amount: 500, categoryId: 'food' }),
        txn({ type: 'expense', accountId: 'a', amount: 3000, categoryId: 'shopping' }),
        txn({ type: 'refund', accountId: 'a', amount: 3000, categoryId: 'shopping' }),
      ],
      categories,
      '2026-12',
    );
    expect(inr?.spending).toBe(1500);
    expect(inr?.expenses).toBe(4500);
    expect(inr?.refunds).toBe(3000);
    expect(inr?.spendingByCategory).toEqual([{ categoryId: 'food', name: 'Food', amount: 1500 }]);
  });

  it('keeps each currency separate', () => {
    const result = monthSummary(
      [
        txn({ type: 'expense', accountId: 'card', amount: 450_00, categoryId: 'food' }),
        txn({
          type: 'expense',
          accountId: 'mashreq',
          amount: 50_00,
          categoryId: 'food',
          currency: 'AED',
        }),
      ],
      categories,
      '2026-12',
    );
    expect(result.map((r) => [r.currency, r.spending])).toEqual([
      ['AED', 50_00],
      ['INR', 450_00],
    ]);
  });

  it('only includes the requested month and confirmed, non-deleted rows', () => {
    const result = monthSummary(
      [
        txn({ type: 'expense', accountId: 'a', amount: 1, date: '2026-11-30', categoryId: 'food' }),
        txn({ type: 'expense', accountId: 'a', amount: 2, date: '2027-01-01', categoryId: 'food' }),
        txn({ type: 'expense', accountId: 'a', amount: 4, status: 'pending', categoryId: 'food' }),
        txn({ type: 'expense', accountId: 'a', amount: 8, deletedAt: 'x', categoryId: 'food' }),
        txn({
          type: 'expense',
          accountId: 'a',
          amount: 16,
          date: '2026-12-31',
          categoryId: 'food',
        }),
      ],
      categories,
      '2026-12',
    );
    expect(result[0]?.spending).toBe(16);
  });

  it('labels missing categories as Uncategorized and returns [] for an empty month', () => {
    const [inr] = monthSummary(
      [txn({ type: 'expense', accountId: 'a', amount: 7 })],
      categories,
      '2026-12',
    );
    expect(inr?.spendingByCategory).toEqual([
      { categoryId: null, name: 'Uncategorized', amount: 7 },
    ]);
    expect(monthSummary([], categories, '2026-12')).toEqual([]);
  });
});

describe('baseMonthSummary', () => {
  it('totals in the base currency from base amounts, counting rows not yet converted', () => {
    const { totals, unconvertedCount } = baseMonthSummary(
      [
        // INR row saved before Phase 3: no base amount, counts at its own amount.
        txn({ type: 'expense', accountId: 'card', amount: 450_00, categoryId: 'food' }),
        // USD 20 spent on an INR card, ₹1,712 charged: the account amount is already INR.
        {
          ...txn({ type: 'expense', accountId: 'card', amount: 1712_00, categoryId: 'shopping' }),
          baseAmount: 1712_00,
        },
        // AED salary, converted.
        {
          ...txn({ type: 'income', accountId: 'm', amount: 5000_00, categoryId: 'salary' }),
          currency: 'AED',
          baseAmount: 112_000_00,
        },
        // AED expense with no rate yet.
        {
          ...txn({ type: 'expense', accountId: 'm', amount: 10_00, categoryId: 'food' }),
          currency: 'AED',
          baseAmount: null,
        },
        // Transfers never count, converted or not.
        {
          ...txn({ type: 'transfer', accountId: 'm', counterAccountId: 'h', amount: 1000_00 }),
          currency: 'AED',
          baseAmount: null,
        },
        // Other months don't count.
        {
          ...txn({ type: 'expense', accountId: 'card', amount: 99_00, date: '2026-11-30' }),
          baseAmount: 99_00,
        },
      ].map((t) => ({ baseAmount: null, ...t })),
      categories,
      '2026-12',
      'INR',
    );
    expect(unconvertedCount).toBe(1);
    expect(totals).toEqual({
      currency: 'INR',
      income: 112_000_00,
      spending: 2162_00,
      expenses: 2162_00,
      refunds: 0,
      spendingByCategory: [
        { categoryId: 'shopping', name: 'Shopping', amount: 1712_00 },
        { categoryId: 'food', name: 'Food', amount: 450_00 },
      ],
      incomeByCategory: [{ categoryId: 'salary', name: 'Salary', amount: 112_000_00 }],
    });
  });

  it('returns zero totals for an empty month', () => {
    const { totals, unconvertedCount } = baseMonthSummary([], categories, '2026-12', 'INR');
    expect(unconvertedCount).toBe(0);
    expect(totals.spending).toBe(0);
    expect(totals.currency).toBe('INR');
  });
});
