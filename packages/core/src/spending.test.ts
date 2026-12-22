import { describe, expect, it } from 'vitest';
import { budgetMonth } from './budgets';
import { UNCATEGORIZED_ID } from './categories';
import {
  childSpending,
  cumulativeDaily,
  homeLines,
  limitPaceSeries,
  categoryMonthAmounts,
  rollUpSpending,
  topLevelResolver,
} from './spending';
import { monthSummary, type SummaryTransaction } from './summary';

const cat = (
  id: string,
  over: Partial<{
    name: string;
    parentId: string | null;
    kind: 'expense' | 'income' | 'both';
    isSystem: boolean;
    archivedAt: string | null;
    sortOrder: number;
  }> = {},
) => ({
  id,
  name: id,
  parentId: null,
  kind: 'expense' as const,
  isSystem: false,
  archivedAt: null,
  sortOrder: 0,
  ...over,
});

const categories = [
  cat('food', { name: 'Food', sortOrder: 1 }),
  cat('delivery', { name: 'Food delivery', parentId: 'food' }),
  cat('groceries', { name: 'Groceries', parentId: 'food' }),
  cat('travel', { name: 'Travel', sortOrder: 2 }),
  cat('shopping', { name: 'Shopping', sortOrder: 3 }),
  cat('health', { name: 'Health', sortOrder: 4 }),
  cat('salary', { name: 'Salary', kind: 'income' }),
  cat(UNCATEGORIZED_ID, { name: 'Uncategorized', isSystem: true, sortOrder: 99 }),
  cat('unaccounted', { name: 'Unaccounted', isSystem: true, kind: 'both', sortOrder: 98 }),
];

const limit = (
  categoryId: string,
  baseAmount: number,
  pacing: 'linear' | 'upfront' = 'linear',
) => ({
  id: `l-${categoryId}`,
  categoryId,
  startMonth: '2026-12',
  amount: baseAmount,
  currency: 'INR',
  baseAmount,
  baseRate: null,
  pacing,
  createdAt: 'x',
  updatedAt: 'x',
});

describe('topLevelResolver', () => {
  it('walks a sub-category up to its parent; unknown and null give null', () => {
    const top = topLevelResolver(categories);
    expect(top('delivery')).toBe('food');
    expect(top('food')).toBe('food');
    expect(top('nope')).toBeNull();
    expect(top(null)).toBeNull();
  });
});

describe('rollUpSpending', () => {
  it('gives the same list as the summary for the same rows', () => {
    const txns: SummaryTransaction[] = [
      { type: 'expense', categoryId: 'delivery', amount: 450_00 },
      { type: 'expense', categoryId: 'groceries', amount: 1_200_00 },
      { type: 'expense', categoryId: 'food', amount: 100_00 },
      { type: 'refund', categoryId: 'delivery', amount: 50_00 },
      { type: 'expense', categoryId: 'travel', amount: 300_00 },
      { type: 'refund', categoryId: 'shopping', amount: 700_00 },
      { type: 'expense', categoryId: null, amount: 20_00 },
      { type: 'expense', categoryId: 'gone', amount: 5_00 },
      { type: 'expense', categoryId: 'health', amount: 10_00 },
      { type: 'refund', categoryId: 'health', amount: 10_00 },
    ].map((t) => ({
      ...t,
      type: t.type as 'expense' | 'refund',
      status: 'confirmed' as const,
      date: '2026-12-05',
      currency: 'INR',
      deletedAt: null,
    }));
    const byCategory = txns.map((t) => ({
      categoryId: t.categoryId,
      amount: t.type === 'expense' ? t.amount : -t.amount,
    }));
    const [summary] = monthSummary(txns, categories, '2026-12');
    expect(rollUpSpending(byCategory, categories)).toEqual(summary!.spendingByCategory);
    expect(rollUpSpending(byCategory, categories)).toEqual([
      { categoryId: 'food', name: 'Food', amount: 1_700_00 },
      { categoryId: 'travel', name: 'Travel', amount: 300_00 },
      { categoryId: null, name: 'Uncategorized', amount: 25_00 },
      { categoryId: 'shopping', name: 'Shopping', amount: -700_00 },
    ]);
  });

  it('returns [] for no spending', () => {
    expect(rollUpSpending([], categories)).toEqual([]);
  });
});

describe('categoryMonthAmounts (v0.48)', () => {
  it("gives top-level totals equal to rollUpSpending and each sub-category's own amount", () => {
    const byCategory = [
      { categoryId: 'delivery', amount: 400_00 },
      { categoryId: 'groceries', amount: 1_200_00 },
      { categoryId: 'food', amount: 100_00 },
      { categoryId: 'travel', amount: 300_00 },
      { categoryId: 'health', amount: 10_00 },
      { categoryId: 'health', amount: -10_00 },
      { categoryId: null, amount: 20_00 },
      { categoryId: 'gone', amount: 5_00 },
      { categoryId: UNCATEGORIZED_ID, amount: 30_00 },
    ];
    const amounts = categoryMonthAmounts(byCategory, categories);
    // rollUpSpending lists rows without a category apart from Uncategorized's own; here they add up.
    const rolled = new Map<string, number>();
    for (const total of rollUpSpending(byCategory, categories)) {
      const id = total.categoryId ?? UNCATEGORIZED_ID;
      rolled.set(id, (rolled.get(id) ?? 0) + total.amount);
    }
    for (const [id, amount] of rolled) expect(amounts.get(id)).toBe(amount);
    expect(Object.fromEntries(amounts)).toEqual({
      food: 1_700_00,
      delivery: 400_00,
      groceries: 1_200_00,
      travel: 300_00,
      [UNCATEGORIZED_ID]: 55_00,
    });
  });
});

describe('childSpending', () => {
  const byCategory = [
    { categoryId: 'delivery', amount: 400_00 },
    { categoryId: 'groceries', amount: 1_200_00 },
    { categoryId: 'food', amount: 100_00 },
    { categoryId: 'travel', amount: 300_00 },
    { categoryId: null, amount: 20_00 },
    { categoryId: UNCATEGORIZED_ID, amount: 30_00 },
  ];

  it('splits a category into its sub-categories, its own rows last as Other', () => {
    expect(childSpending(byCategory, categories, 'food')).toEqual([
      { categoryId: 'groceries', name: 'Groceries', amount: 1_200_00, own: false },
      { categoryId: 'delivery', name: 'Food delivery', amount: 400_00, own: false },
      { categoryId: 'food', name: 'Other', amount: 100_00, own: true },
    ]);
  });

  it('counts rows without a category as Uncategorized', () => {
    expect(childSpending(byCategory, categories, UNCATEGORIZED_ID)).toEqual([
      { categoryId: UNCATEGORIZED_ID, name: 'Other', amount: 50_00, own: true },
    ]);
  });

  it('leaves out zero amounts', () => {
    expect(
      childSpending(
        [
          { categoryId: 'delivery', amount: 100_00 },
          { categoryId: 'delivery', amount: -100_00 },
        ],
        categories,
        'food',
      ),
    ).toEqual([]);
  });
});

describe('homeLines', () => {
  const month = '2026-12';
  const today = '2026-12-21';

  function lines(
    byCategory: { categoryId: string | null; amount: number }[],
    limits = [] as ReturnType<typeof limit>[],
  ) {
    const spending = rollUpSpending(byCategory, categories);
    const budget = budgetMonth({
      categories,
      limits,
      spendingByCategory: spending,
      totalSpent: spending.reduce((s, c) => s + c.amount, 0),
      month,
      today,
      currency: 'INR',
    });
    return homeLines({
      budget,
      spendingByCategory: spending,
      categories,
      month,
      today,
      currency: 'INR',
    });
  }

  it('orders over budget, then over pace, then by amount; leaves out empty categories', () => {
    const result = lines(
      [
        { categoryId: 'shopping', amount: 9_400_00 }, // over 8,000
        { categoryId: 'delivery', amount: 8_200_00 }, // 10,000 linear, day 21: expected 6,774 → pace
        { categoryId: 'travel', amount: 2_100_00 }, // 4,000: on track
        { categoryId: 'health', amount: 12_000_00 }, // no limit, largest
      ],
      [limit('shopping', 8_000_00), limit('food', 10_000_00), limit('travel', 4_000_00)],
    );
    expect(result.map((l) => [l.category.id, l.line.status])).toEqual([
      ['shopping', 'over'],
      ['food', 'pace'],
      ['health', 'none'],
      ['travel', 'ok'],
    ]);
  });

  it('keeps a limited category with nothing spent', () => {
    const result = lines([], [limit('travel', 4_000_00)]);
    expect(result.map((l) => l.category.id)).toEqual(['travel']);
  });

  it('adds system categories and rows without a category as no-limit lines', () => {
    const result = lines([
      { categoryId: null, amount: 20_00 },
      { categoryId: UNCATEGORIZED_ID, amount: 30_00 },
      { categoryId: 'unaccounted', amount: 5_000_00 },
      { categoryId: 'salary', amount: 100_00 },
      { categoryId: 'food', amount: 400_00 },
    ]);
    expect(result.map((l) => [l.category.name, l.line.spent, l.line.status])).toEqual([
      ['Unaccounted', 5_000_00, 'none'],
      ['Food', 400_00, 'none'],
      ['Salary', 100_00, 'none'],
      ['Uncategorized', 50_00, 'none'],
    ]);
  });

  it('lists a category whose refunds exceed its expenses', () => {
    const result = lines([{ categoryId: 'shopping', amount: -700_00 }]);
    expect(result.map((l) => [l.category.id, l.line.spent])).toEqual([['shopping', -700_00]]);
  });
});

describe('cumulativeDaily', () => {
  const daily = [
    { date: '2026-12-01', amount: 100_00 },
    { date: '2026-12-03', amount: 50_00 },
    { date: '2026-12-03', amount: 25_00 },
    { date: '2026-12-31', amount: 10_00 },
    { date: '2026-11-30', amount: 999_00 },
  ];

  it('adds up day by day over the whole month', () => {
    const points = cumulativeDaily(daily, '2026-12');
    expect(points).toHaveLength(31);
    expect(points.slice(0, 4)).toEqual([
      { day: 1, amount: 100_00 },
      { day: 2, amount: 100_00 },
      { day: 3, amount: 175_00 },
      { day: 4, amount: 175_00 },
    ]);
    expect(points.at(-1)).toEqual({ day: 31, amount: 185_00 });
  });

  it('stops at a given day, and handles February', () => {
    expect(cumulativeDaily(daily, '2026-12', 2)).toEqual([
      { day: 1, amount: 100_00 },
      { day: 2, amount: 100_00 },
    ]);
    expect(cumulativeDaily([], '2027-02')).toHaveLength(28);
    expect(cumulativeDaily([], '2028-02')).toHaveLength(29);
    expect(cumulativeDaily(daily, '2026-12', 0)).toEqual([]);
  });
});

describe('limitPaceSeries', () => {
  it('rises linearly and counts Due at once from the 1st', () => {
    const points = limitPaceSeries(
      [
        { limit: 31_000_00, pacing: 'linear' },
        { limit: 45_000_00, pacing: 'upfront' },
        { limit: null, pacing: 'linear' },
      ],
      '2026-12',
    );
    expect(points).toHaveLength(31);
    expect(points[0]).toEqual({ day: 1, amount: 46_000_00 });
    expect(points[20]).toEqual({ day: 21, amount: 66_000_00 });
    expect(points.at(-1)).toEqual({ day: 31, amount: 76_000_00 });
  });

  it("matches the budget's expected total on today's day", () => {
    const limits = [
      limit('food', 10_000_00),
      limit('travel', 4_333_33),
      limit('shopping', 8_000_00, 'upfront'),
    ];
    const budget = budgetMonth({
      categories,
      limits,
      spendingByCategory: [],
      totalSpent: 0,
      month: '2026-12',
      today: '2026-12-21',
      currency: 'INR',
    });
    const series = limitPaceSeries(
      budget.lines.map((l) => ({ limit: l.line.limit, pacing: l.limit?.pacing ?? 'linear' })),
      '2026-12',
    );
    expect(series[20]!.amount).toBe(budget.totals.expected);
  });

  it('is zero without limits', () => {
    expect(limitPaceSeries([], '2026-12').every((p) => p.amount === 0)).toBe(true);
  });
});
