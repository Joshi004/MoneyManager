import { describe, expect, it } from 'vitest';
import { VALUE_CHANGE_ID } from './categories';
import { baseMonthSummary, ledgerTotals, monthSummary, type SummaryCategory } from './summary';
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

describe('ledgerTotals', () => {
  const row = (
    t: Partial<ReturnType<typeof txn>> & Pick<ReturnType<typeof txn>, 'type' | 'amount'>,
    baseAmount: number | null = null,
  ) => ({ ...txn({ accountId: 'a', ...t }), baseAmount });

  it('spent = expenses − refunds and income, in the base currency', () => {
    expect(
      ledgerTotals(
        [
          row({ type: 'expense', amount: 450_00, categoryId: 'food' }),
          row({ type: 'expense', amount: 320_00, categoryId: 'food' }),
          row({ type: 'refund', amount: 50_00, categoryId: 'food' }),
          row({ type: 'income', amount: 90_000_00, categoryId: 'salary' }),
        ],
        'INR',
      ),
    ).toEqual({ spent: 720_00, income: 90_000_00, unconverted: 0 });
  });

  it('goes negative when refunds are larger than expenses', () => {
    expect(
      ledgerTotals(
        [row({ type: 'expense', amount: 100_00 }), row({ type: 'refund', amount: 150_00 })],
        'INR',
      ),
    ).toEqual({ spent: -50_00, income: 0, unconverted: 0 });
  });

  it('uses the base amount of a foreign row, and counts one without it as not converted', () => {
    expect(
      ledgerTotals(
        [
          row({ type: 'expense', amount: 10_00, currency: 'AED' }, 230_00),
          row({ type: 'expense', amount: 20_00, currency: 'AED' }),
          row({ type: 'income', amount: 5_00, currency: 'AED' }),
          // A base-currency row with a stored base amount uses it.
          row({ type: 'expense', amount: 99_00 }, 99_00),
        ],
        'INR',
      ),
    ).toEqual({ spent: 329_00, income: 0, unconverted: 2 });
  });

  it('leaves out Value change, unconfirmed rows, transfers and trades', () => {
    expect(
      ledgerTotals(
        [
          row({ type: 'expense', amount: 1_000_00, categoryId: VALUE_CHANGE_ID }),
          row({ type: 'income', amount: 1_000_00, categoryId: VALUE_CHANGE_ID }),
          row({ type: 'expense', amount: 200_00, status: 'pending' }),
          row({ type: 'expense', amount: 300_00, status: 'ignored' }),
          row({ type: 'transfer', amount: 5_000_00, counterAccountId: 'b' }),
          row({ type: 'investment', amount: 10_000_00, currency: 'USD' }),
          row({ type: 'redemption', amount: 2_000_00 }),
          row({ type: 'expense', amount: 1_00 }),
        ],
        'INR',
      ),
    ).toEqual({ spent: 1_00, income: 0, unconverted: 0 });
  });

  it('agrees with baseMonthSummary on the same month', () => {
    const rows = [
      row({ type: 'expense', amount: 450_00, categoryId: 'food' }),
      row({ type: 'refund', amount: 50_00, categoryId: 'food' }),
      row({ type: 'income', amount: 5000_00, currency: 'AED', categoryId: 'salary' }, 112_000_00),
      row({ type: 'expense', amount: 10_00, currency: 'AED' }),
      row({ type: 'transfer', amount: 1000_00, counterAccountId: 'b' }),
    ];
    const { totals, unconvertedCount } = baseMonthSummary(rows, categories, '2026-12', 'INR');
    expect(ledgerTotals(rows, 'INR')).toEqual({
      spent: totals.spending,
      income: totals.income,
      unconverted: unconvertedCount,
    });
  });
});
