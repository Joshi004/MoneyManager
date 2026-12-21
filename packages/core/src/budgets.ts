/**
 * Budgets (SPEC §6.11, v0.30; UX_PLAN U5): monthly limits per top-level category, as dated rows
 * carried forward, and the month's pace. Pure functions in integer minor units (R13); the app
 * runs them in the browser over the limits and the month's spending (R19).
 */
import { addMonths, lastDayOfMonth, monthOf } from './dates';
import { divRound } from './fx';
import { minorUnits } from './money';
import type { Category, CategoryLimit, CategoryTotal, LimitPacing, LimitScope } from './schemas';

/** The fields of a limit row the rules need. `deletedAt` set = not live (ignored). */
export interface LimitRowLike {
  id: string;
  categoryId: string;
  startMonth: string;
  amount: number | null;
  deletedAt?: string | null;
}

/** What a limit row holds, apart from its id, category and month. */
export interface LimitValues {
  amount: number | null;
  currency: string;
  baseAmount: number | null;
  baseRate: number | null;
  pacing: LimitPacing;
}

/**
 * The row in effect for a category in a month: the live row with the largest `startMonth` ≤
 * `month`, or null. A row with a null `amount` means "no limit" from its month.
 */
export function limitForMonth<T extends LimitRowLike>(
  rows: readonly T[],
  categoryId: string,
  month: string,
): T | null {
  let best: T | null = null;
  for (const r of rows) {
    if (r.deletedAt || r.categoryId !== categoryId || r.startMonth > month) continue;
    if (!best || r.startMonth > best.startMonth) best = r;
  }
  return best;
}

export type LimitWrite =
  | { kind: 'insert'; startMonth: string; values: LimitValues }
  | { kind: 'update'; id: string; startMonth: string; values: LimitValues };

const NO_LIMIT = (next: LimitValues): LimitValues => ({
  amount: null,
  currency: next.currency,
  baseAmount: null,
  baseRate: null,
  pacing: 'linear',
});

const sameValues = (a: LimitValues, b: LimitValues): boolean =>
  a.amount === null && b.amount === null
    ? true
    : a.amount === b.amount &&
      a.currency === b.currency &&
      a.baseAmount === b.baseAmount &&
      a.baseRate === b.baseRate &&
      a.pacing === b.pacing;

/**
 * The writes that set a category's limit from `month` (SPEC §6.11):
 * - the row for `month` (updated if one starts there, else inserted);
 * - for `only_month`, also `month + 1` with the values in effect before the change, unless that
 *   month already has its own row (it keeps it) or nothing would differ.
 * Rows of earlier months are never touched, so past months keep their limit.
 */
export function limitWrites<T extends LimitRowLike & LimitValues>(
  rows: readonly T[],
  categoryId: string,
  month: string,
  next: LimitValues,
  scope: LimitScope,
): LimitWrite[] {
  const live = rows.filter((r) => !r.deletedAt && r.categoryId === categoryId);
  const own = live.find((r) => r.startMonth === month);
  const writes: LimitWrite[] = [
    own
      ? { kind: 'update', id: own.id, startMonth: month, values: next }
      : { kind: 'insert', startMonth: month, values: next },
  ];
  if (scope === 'only_month') {
    const following = addMonths(month, 1);
    const before = limitForMonth(live, categoryId, month);
    const previous: LimitValues = before
      ? {
          amount: before.amount,
          currency: before.currency,
          baseAmount: before.baseAmount,
          baseRate: before.baseRate,
          pacing: before.pacing,
        }
      : NO_LIMIT(next);
    const hasOwn = live.some((r) => r.startMonth === following);
    if (!hasOwn && !sameValues(previous, next)) {
      writes.push({ kind: 'insert', startMonth: following, values: previous });
    }
  }
  return writes;
}

/** Where a month stands against today: finished, under way, or not started. */
export type MonthTiming = 'past' | 'current' | 'future';

export interface MonthPace {
  timing: MonthTiming;
  /** Days in the month. */
  days: number;
  /** Days counted so far: today's day in the current month, all of a past one, none of a future one. */
  day: number;
  /** Days left, today included: 0 for a past month, all of a future one. */
  daysLeft: number;
}

/** How far through `month` the local date `today` is (R14). */
export function monthPace(month: string, today: string): MonthPace {
  const days = Number(lastDayOfMonth(month).slice(8));
  const current = monthOf(today);
  if (month < current) return { timing: 'past', days, day: days, daysLeft: 0 };
  if (month > current) return { timing: 'future', days, day: 0, daysLeft: days };
  const day = Number(today.slice(8, 10));
  return { timing: 'current', days, day, daysLeft: days - day + 1 };
}

/** No "over pace" before this day of the month: a few early purchases aren't a trend. */
export const PACE_FROM_DAY = 5;

/** Matches the web's `BudgetBar` statuses, plus `none` for a category without a limit. */
export type BudgetStatus = 'over' | 'pace' | 'ok' | 'spent' | 'none';

export interface BudgetLine extends MonthPace {
  /** Minor units of the base currency; null without a limit. */
  limit: number | null;
  /** Expenses − refunds (may be negative when refunds are larger). */
  spent: number;
  /** Expected by today at the limit's pace; null without a limit. */
  expected: number | null;
  /** limit − spent; negative when over; null without a limit. */
  left: number | null;
  /** What can be spent per day for the days left, in whole units; null when not applicable. */
  perDay: number | null;
  status: BudgetStatus;
}

/** Whole units (₹) per day for the days left, rounded down; 0 when nothing is left. */
function perDayOf(left: number, pace: MonthPace, currency: string): number | null {
  if (pace.timing === 'past' || pace.daysLeft === 0) return null;
  if (left <= 0) return 0;
  const unit = 10 ** minorUnits(currency);
  return Math.floor(left / (pace.daysLeft * unit)) * unit;
}

function statusOf(
  limit: number,
  spent: number,
  expected: number,
  pace: MonthPace,
  linear: boolean,
): BudgetStatus {
  if (spent > limit) return 'over';
  if (spent === limit) return 'spent';
  if (linear && pace.timing === 'current' && pace.day >= PACE_FROM_DAY && spent > expected) {
    return 'pace';
  }
  return 'ok';
}

/**
 * One category's figures for a month (SPEC §6.11): expected by today (linear L × d ÷ D, rounded
 * half away from zero; upfront the whole L; a future month 0), what's left, per day, and the
 * status: over budget, limit reached (`spent`), over pace (linear, the current month, from day
 * 5), on track, or no limit.
 */
export function budgetLine(input: {
  limit: number | null;
  pacing: LimitPacing;
  spent: number;
  month: string;
  today: string;
  /** The base currency, for rounding per day to whole units. */
  currency: string;
}): BudgetLine {
  const pace = monthPace(input.month, input.today);
  const { limit, spent } = input;
  if (limit === null) {
    return { ...pace, limit, spent, expected: null, left: null, perDay: null, status: 'none' };
  }
  const expected =
    pace.timing === 'future'
      ? 0
      : input.pacing === 'upfront'
        ? limit
        : Number(divRound(BigInt(limit) * BigInt(pace.day), BigInt(pace.days)));
  const left = limit - spent;
  return {
    ...pace,
    limit,
    spent,
    expected,
    left,
    perDay: perDayOf(left, pace, input.currency),
    status: statusOf(limit, spent, expected, pace, input.pacing === 'linear'),
  };
}

export interface BudgetTotals extends MonthPace {
  /** Σ limits (0 when no category has one). */
  limit: number;
  /** Spending in categories with a limit. */
  spent: number;
  /** Σ expected by today. */
  expected: number;
  left: number;
  perDay: number | null;
  /** Spending in categories without a limit (Uncategorized and Unaccounted included). */
  unbudgeted: number;
  status: BudgetStatus;
}

/**
 * The month's total budget (SPEC §6.11): the sum of the limits against the spending in those
 * categories, and everything else as Unbudgeted. `totalSpent` is the month's whole spending.
 */
export function budgetTotals(input: {
  lines: readonly BudgetLine[];
  totalSpent: number;
  month: string;
  today: string;
  currency: string;
}): BudgetTotals {
  const pace = monthPace(input.month, input.today);
  let limit = 0;
  let spent = 0;
  let expected = 0;
  let count = 0;
  for (const l of input.lines) {
    if (l.limit === null) continue;
    count++;
    limit += l.limit;
    spent += l.spent;
    expected += l.expected ?? 0;
  }
  const left = limit - spent;
  return {
    ...pace,
    limit,
    spent,
    expected,
    left,
    perDay: count === 0 ? null : perDayOf(left, pace, input.currency),
    unbudgeted: input.totalSpent - spent,
    // Mixed pacings: judge the pace on the total expected, which counts upfront limits whole.
    status: count === 0 ? 'none' : statusOf(limit, spent, expected, pace, true),
  };
}

/** One category on the Budgets page (and Home, U6): its limit row, spending and figures. */
export interface BudgetCategoryLine<C extends BudgetCategory = BudgetCategory> {
  category: C;
  /** The row in effect this month, or null without a limit. */
  limit: CategoryLimit | null;
  line: BudgetLine;
}

export type BudgetCategory = Pick<
  Category,
  'id' | 'name' | 'parentId' | 'kind' | 'isSystem' | 'archivedAt' | 'sortOrder'
>;

export interface BudgetMonth<C extends BudgetCategory = BudgetCategory> {
  lines: BudgetCategoryLine<C>[];
  totals: BudgetTotals;
}

/**
 * A month's budget from the categories, the limits in effect and the month's spending by
 * top-level category in the base currency (SPEC §6.11). Lists the categories that can have a
 * limit (top-level, expense or both, not system); an archived one only if it has a limit or
 * spending this month. Categories with a limit come first, each group by spending, then in the
 * categories' own order.
 */
export function budgetMonth<C extends BudgetCategory>(input: {
  categories: readonly C[];
  limits: readonly CategoryLimit[];
  spendingByCategory: readonly CategoryTotal[];
  /** The month's whole spending (expenses − refunds), for Unbudgeted. */
  totalSpent: number;
  month: string;
  today: string;
  currency: string;
}): BudgetMonth<C> {
  const { month, today, currency } = input;
  const limitOf = new Map(input.limits.map((l) => [l.categoryId, l]));
  const spentOf = new Map(
    input.spendingByCategory.flatMap((s) => (s.categoryId ? [[s.categoryId, s.amount]] : [])),
  );
  const lines: BudgetCategoryLine<C>[] = [];
  for (const category of input.categories) {
    if (category.parentId !== null || category.kind === 'income' || category.isSystem) continue;
    const limit = limitOf.get(category.id) ?? null;
    const spent = spentOf.get(category.id) ?? 0;
    if (category.archivedAt && !limit && spent === 0) continue;
    lines.push({
      category,
      limit,
      line: budgetLine({
        limit: limit?.baseAmount ?? null,
        pacing: limit?.pacing ?? 'linear',
        spent,
        month,
        today,
        currency,
      }),
    });
  }
  lines.sort(
    (a, b) =>
      Number(b.line.limit !== null) - Number(a.line.limit !== null) ||
      b.line.spent - a.line.spent ||
      a.category.sortOrder - b.category.sortOrder ||
      a.category.name.localeCompare(b.category.name),
  );
  return {
    lines,
    totals: budgetTotals({
      lines: lines.map((l) => l.line),
      totalSpent: input.totalSpent,
      month,
      today,
      currency,
    }),
  };
}
