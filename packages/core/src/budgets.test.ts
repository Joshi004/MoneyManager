import { describe, expect, it } from 'vitest';
import {
  budgetLine,
  budgetMonth,
  budgetTotals,
  limitForMonth,
  limitWrites,
  monthPace,
  type LimitValues,
} from './budgets';
import { applyRate, decimalToScaled } from './fx';

type Row = {
  id: string;
  categoryId: string;
  startMonth: string;
  deletedAt?: string | null;
} & LimitValues;

const inr = (amount: number | null, pacing: LimitValues['pacing'] = 'linear'): LimitValues => ({
  amount,
  currency: 'INR',
  baseAmount: amount,
  baseRate: null,
  pacing,
});

let seq = 0;
const row = (startMonth: string, values: LimitValues, categoryId = 'food'): Row => ({
  id: `r${++seq}`,
  categoryId,
  startMonth,
  ...values,
});

/** Apply writes as the API would, so the rules can be checked month by month. */
function apply(rows: Row[], categoryId: string, writes: ReturnType<typeof limitWrites>): Row[] {
  const next = rows.map((r) => ({ ...r }));
  for (const w of writes) {
    if (w.kind === 'update')
      Object.assign(
        next.find((r) => r.id === w.id)!,
        w.values,
      );
    else next.push(row(w.startMonth, w.values, categoryId));
  }
  return next;
}

const amountIn = (rows: Row[], month: string, categoryId = 'food') =>
  limitForMonth(rows, categoryId, month)?.amount ?? null;

describe('limitForMonth', () => {
  const rows = [
    row('2026-10', inr(8_000_00)),
    row('2026-12', inr(10_000_00)),
    row('2027-03', inr(null)),
    row('2026-11', inr(99_00), 'travel'),
    { ...row('2027-01', inr(1_00)), deletedAt: '2026-12-20T00:00:00Z' },
  ];

  it('carries the latest row at or before the month forward', () => {
    expect(amountIn(rows, '2026-09')).toBeNull();
    expect(amountIn(rows, '2026-10')).toBe(8_000_00);
    expect(amountIn(rows, '2026-11')).toBe(8_000_00);
    expect(amountIn(rows, '2026-12')).toBe(10_000_00);
    expect(amountIn(rows, '2027-02')).toBe(10_000_00);
  });

  it('a null amount means no limit from its month on', () => {
    expect(limitForMonth(rows, 'food', '2027-03')?.amount).toBeNull();
    expect(amountIn(rows, '2028-01')).toBeNull();
  });

  it('ignores deleted rows and other categories', () => {
    expect(amountIn(rows, '2027-01')).toBe(10_000_00);
    expect(amountIn(rows, '2026-11', 'travel')).toBe(99_00);
    expect(amountIn(rows, '2026-11', 'rent')).toBeNull();
  });
});

describe('limitWrites', () => {
  it('from this month: inserts a row that reaches every later month', () => {
    const rows = apply(
      [],
      'food',
      limitWrites([], 'food', '2026-12', inr(10_000_00), 'from_month'),
    );
    expect(rows).toHaveLength(1);
    expect(amountIn(rows, '2026-11')).toBeNull();
    expect(amountIn(rows, '2026-12')).toBe(10_000_00);
    expect(amountIn(rows, '2027-06')).toBe(10_000_00);
  });

  it('updates the row that already starts in the month instead of adding one', () => {
    const start = [row('2026-12', inr(10_000_00))];
    const writes = limitWrites(start, 'food', '2026-12', inr(12_000_00), 'from_month');
    expect(writes).toEqual([
      { kind: 'update', id: start[0]!.id, startMonth: '2026-12', values: inr(12_000_00) },
    ]);
  });

  it('only this month: the next month returns to the previous limit', () => {
    let rows = apply([], 'food', limitWrites([], 'food', '2026-12', inr(10_000_00), 'from_month'));
    rows = apply(rows, 'food', limitWrites(rows, 'food', '2026-12', inr(15_000_00), 'only_month'));
    expect(amountIn(rows, '2026-12')).toBe(15_000_00);
    expect(amountIn(rows, '2027-01')).toBe(10_000_00);
    expect(amountIn(rows, '2027-05')).toBe(10_000_00);
  });

  it('only this month without an earlier limit: the next month has none', () => {
    const rows = apply(
      [],
      'food',
      limitWrites([], 'food', '2027-02', inr(5_000_00, 'upfront'), 'only_month'),
    );
    expect(amountIn(rows, '2027-02')).toBe(5_000_00);
    expect(limitForMonth(rows, 'food', '2027-03')).toMatchObject({ amount: null });
    expect(amountIn(rows, '2027-03')).toBeNull();
  });

  it('only this month leaves a next month that has its own row alone', () => {
    const start = [row('2026-12', inr(10_000_00)), row('2027-01', inr(9_000_00))];
    const writes = limitWrites(start, 'food', '2026-12', inr(15_000_00), 'only_month');
    expect(writes).toHaveLength(1);
    const rows = apply(start, 'food', writes);
    expect(amountIn(rows, '2027-01')).toBe(9_000_00);
  });

  it('only this month with the same values writes nothing for the next month', () => {
    const start = [row('2026-11', inr(10_000_00))];
    expect(limitWrites(start, 'food', '2026-12', inr(10_000_00), 'only_month')).toHaveLength(1);
  });

  it('removal: a null row from the month; earlier months keep their limit', () => {
    let rows = [row('2026-12', inr(10_000_00))];
    rows = apply(rows, 'food', limitWrites(rows, 'food', '2027-02', inr(null), 'from_month'));
    expect(amountIn(rows, '2026-12')).toBe(10_000_00);
    expect(amountIn(rows, '2027-01')).toBe(10_000_00);
    expect(amountIn(rows, '2027-02')).toBeNull();
    expect(amountIn(rows, '2027-09')).toBeNull();
  });

  it('removal for only this month brings the limit back the month after', () => {
    let rows = [row('2026-12', inr(10_000_00))];
    rows = apply(rows, 'food', limitWrites(rows, 'food', '2027-02', inr(null), 'only_month'));
    expect(amountIn(rows, '2027-02')).toBeNull();
    expect(amountIn(rows, '2027-03')).toBe(10_000_00);
  });

  it('a later row is unaffected by a change to an earlier month', () => {
    let rows = [row('2026-12', inr(10_000_00)), row('2027-03', inr(20_000_00))];
    rows = apply(rows, 'food', limitWrites(rows, 'food', '2027-01', inr(12_000_00), 'from_month'));
    expect(amountIn(rows, '2026-12')).toBe(10_000_00);
    expect(amountIn(rows, '2027-02')).toBe(12_000_00);
    expect(amountIn(rows, '2027-03')).toBe(20_000_00);
  });

  it('never touches rows of earlier months or other categories', () => {
    const start = [row('2026-10', inr(1_00)), row('2026-12', inr(2_00), 'travel')];
    const writes = limitWrites(start, 'food', '2026-12', inr(3_00), 'only_month');
    expect(writes.every((w) => w.kind === 'insert')).toBe(true);
    expect(writes.map((w) => w.startMonth)).toEqual(['2026-12', '2027-01']);
    expect(writes[1]!.values.amount).toBe(1_00);
  });

  it('keeps a foreign limit as entered with its stored base amount and rate', () => {
    const rate = decimalToScaled('22.67');
    const aed: LimitValues = {
      amount: 1_500_00,
      currency: 'AED',
      baseAmount: applyRate(1_500_00, 'AED', 'INR', rate),
      baseRate: rate,
      pacing: 'linear',
    };
    expect(aed.baseAmount).toBe(34_005_00);
    let rows = apply([], 'travel', limitWrites([], 'travel', '2026-12', aed, 'from_month'));
    rows = apply(rows, 'travel', limitWrites(rows, 'travel', '2027-01', inr(1_00), 'only_month'));
    // The next month gets the AED row back with the same base amount: never re-converted.
    expect(limitForMonth(rows, 'travel', '2027-02')).toMatchObject({
      amount: 1_500_00,
      currency: 'AED',
      baseAmount: 34_005_00,
      baseRate: rate,
    });
  });
});

describe('monthPace', () => {
  it('past, current and future months', () => {
    expect(monthPace('2026-11', '2026-12-21')).toEqual({
      timing: 'past',
      days: 30,
      day: 30,
      daysLeft: 0,
    });
    expect(monthPace('2026-12', '2026-12-21')).toEqual({
      timing: 'current',
      days: 31,
      day: 21,
      daysLeft: 11,
    });
    expect(monthPace('2027-01', '2026-12-21')).toEqual({
      timing: 'future',
      days: 31,
      day: 0,
      daysLeft: 31,
    });
  });

  it('February in common and leap years', () => {
    expect(monthPace('2027-02', '2027-02-14')).toMatchObject({ days: 28, daysLeft: 15 });
    expect(monthPace('2028-02', '2028-02-29')).toMatchObject({ days: 29, day: 29, daysLeft: 1 });
  });
});

describe('budgetLine', () => {
  const line = (
    over: Partial<Parameters<typeof budgetLine>[0]> & { spent: number; today: string },
  ) =>
    budgetLine({
      limit: 10_000_00,
      pacing: 'linear',
      month: '2026-12',
      currency: 'INR',
      ...over,
    });

  it('linear pace in the current month, with left and per day', () => {
    const l = line({ spent: 4_000_00, today: '2026-12-21' });
    // 10,000 × 21 ÷ 31 = 6,774.19…
    expect(l.expected).toBe(6_774_19);
    expect(l.left).toBe(6_000_00);
    // 6,000 ÷ 11 days = 545.45 → whole rupees, rounded down
    expect(l.perDay).toBe(545_00);
    expect(l.daysLeft).toBe(11);
    expect(l.status).toBe('ok');
  });

  it('rounds the expected amount half away from zero', () => {
    // 1 × 1 ÷ 2 = 0.5 paise → 1
    expect(
      budgetLine({
        limit: 1,
        pacing: 'linear',
        spent: 0,
        month: '2027-02',
        today: '2027-02-14',
        currency: 'INR',
      }).expected,
    ).toBe(1);
  });

  it('over pace only from day 5', () => {
    expect(line({ spent: 2_000_00, today: '2026-12-04' }).status).toBe('ok');
    expect(line({ spent: 2_000_00, today: '2026-12-05' }).status).toBe('pace');
    expect(line({ spent: 1_000_00, today: '2026-12-05' }).status).toBe('ok');
  });

  it('over budget, and the limit exactly reached', () => {
    const over = line({ spent: 11_200_00, today: '2026-12-02' });
    expect(over.status).toBe('over');
    expect(over.left).toBe(-1_200_00);
    expect(over.perDay).toBe(0);
    expect(line({ spent: 10_000_00, today: '2026-12-21' }).status).toBe('spent');
  });

  it('upfront (Due at once) expects the whole limit from the 1st and is never over pace', () => {
    const rent = line({ pacing: 'upfront', limit: 45_000_00, spent: 0, today: '2026-12-01' });
    expect(rent.expected).toBe(45_000_00);
    expect(rent.status).toBe('ok');
    const paid = line({
      pacing: 'upfront',
      limit: 45_000_00,
      spent: 45_000_00,
      today: '2026-12-03',
    });
    expect(paid.status).toBe('spent');
    expect(paid.perDay).toBe(0);
  });

  it('a past month counts as complete: no per day, no pace', () => {
    const l = line({ month: '2026-11', spent: 9_900_00, today: '2026-12-21' });
    expect(l.expected).toBe(10_000_00);
    expect(l.perDay).toBeNull();
    expect(l.daysLeft).toBe(0);
    expect(l.status).toBe('ok');
  });

  it('a future month counts as not started', () => {
    const l = line({ month: '2027-01', spent: 0, today: '2026-12-21' });
    expect(l.expected).toBe(0);
    expect(l.perDay).toBe(322_00); // 10,000 ÷ 31 = 322.58
    expect(l.status).toBe('ok');
    const upfront = line({ month: '2027-01', pacing: 'upfront', spent: 0, today: '2026-12-21' });
    expect(upfront.expected).toBe(0);
  });

  it('refunds larger than expenses: negative spent, on track', () => {
    const l = line({ spent: -500_00, today: '2026-12-21' });
    expect(l.left).toBe(10_500_00);
    expect(l.status).toBe('ok');
  });

  it('February: the last day has one day left', () => {
    const l = line({ month: '2027-02', spent: 9_000_00, today: '2027-02-28' });
    expect(l.expected).toBe(10_000_00);
    expect(l.daysLeft).toBe(1);
    expect(l.perDay).toBe(1_000_00);
  });

  it('per day in a currency without minor units', () => {
    const l = budgetLine({
      limit: 10_000,
      pacing: 'linear',
      spent: 0,
      month: '2026-12',
      today: '2026-12-21',
      currency: 'JPY',
    });
    expect(l.perDay).toBe(909);
  });

  it('no limit', () => {
    const l = line({ limit: null, spent: 1_200_00, today: '2026-12-21' });
    expect(l).toMatchObject({ status: 'none', expected: null, left: null, perDay: null });
  });
});

describe('budgetTotals', () => {
  const today = '2026-12-21';
  const base = { month: '2026-12', today, currency: 'INR' };
  const lines = [
    budgetLine({ ...base, limit: 10_000_00, pacing: 'linear', spent: 8_200_00 }),
    budgetLine({ ...base, limit: 45_000_00, pacing: 'upfront', spent: 45_000_00 }),
    budgetLine({ ...base, limit: null, pacing: 'linear', spent: 1_200_00 }),
  ];

  it('sums the limits and puts the rest of the spending under Unbudgeted', () => {
    const t = budgetTotals({ ...base, lines, totalSpent: 8_200_00 + 45_000_00 + 3_100_00 });
    expect(t.limit).toBe(55_000_00);
    expect(t.spent).toBe(53_200_00);
    expect(t.expected).toBe(6_774_19 + 45_000_00);
    expect(t.left).toBe(1_800_00);
    expect(t.perDay).toBe(163_00); // 1,800 ÷ 11 = 163.6
    expect(t.unbudgeted).toBe(3_100_00);
    expect(t.status).toBe('pace');
  });

  it('without any limit everything is unbudgeted', () => {
    const t = budgetTotals({ ...base, lines: [lines[2]!], totalSpent: 3_100_00 });
    expect(t).toMatchObject({ limit: 0, spent: 0, unbudgeted: 3_100_00, status: 'none' });
    expect(t.perDay).toBeNull();
  });
});

describe('budgetMonth', () => {
  const cat = (
    id: string,
    over: Partial<{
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
  const limit = (
    categoryId: string,
    baseAmount: number,
    pacing: LimitValues['pacing'] = 'linear',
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

  it('lists the categories that can have a limit, limited ones first, and Unbudgeted', () => {
    const result = budgetMonth({
      categories: [
        cat('food', { sortOrder: 1 }),
        cat('rent', { sortOrder: 2 }),
        cat('shopping', { sortOrder: 3 }),
        cat('health', { sortOrder: 4 }),
        cat('gifts', { kind: 'both', sortOrder: 5 }),
        cat('restaurants', { parentId: 'food' }),
        cat('salary', { kind: 'income' }),
        cat('uncategorized', { isSystem: true }),
        cat('old', { archivedAt: '2026-01-01' }),
        cat('old-spent', { archivedAt: '2026-01-01' }),
      ],
      limits: [limit('food', 10_000_00), limit('rent', 45_000_00, 'upfront')],
      spendingByCategory: [
        { categoryId: 'rent', name: 'Rent', amount: 45_000_00 },
        { categoryId: 'food', name: 'Food', amount: 8_200_00 },
        { categoryId: 'health', name: 'Health', amount: 1_200_00 },
        { categoryId: 'old-spent', name: 'Old', amount: 300_00 },
        { categoryId: null, name: 'Uncategorized', amount: 600_00 },
      ],
      totalSpent: 45_000_00 + 8_200_00 + 1_200_00 + 300_00 + 600_00,
      month: '2026-12',
      today: '2026-12-21',
      currency: 'INR',
    });
    expect(result.lines.map((l) => l.category.id)).toEqual([
      'rent',
      'food',
      'health',
      'old-spent',
      'shopping',
      'gifts',
    ]);
    expect(result.lines[0]!.line.status).toBe('spent');
    expect(result.lines[1]!.line).toMatchObject({ limit: 10_000_00, spent: 8_200_00 });
    expect(result.lines[2]!.line.status).toBe('none');
    expect(result.totals).toMatchObject({
      limit: 55_000_00,
      spent: 53_200_00,
      unbudgeted: 2_100_00,
    });
  });
});
