/**
 * Home's spending (SPEC §6.11, §6.12 v0.34; UX_PLAN U6): the month's spending by category at each
 * category's own level, as `GET /api/spending` returns it, rolled up and ordered for Home, plus
 * the series of its chart. Pure functions in integer minor units (R13), run in the browser (R19).
 */
import {
  budgetLine,
  type BudgetCategory,
  type BudgetCategoryLine,
  type BudgetMonth,
} from './budgets';
import { UNCATEGORIZED_ID } from './categories';
import { lastDayOfMonth } from './dates';
import { divRound } from './fx';
import type { CategoryTotal, LimitPacing, SpendingByCategory, SpendingByDay } from './schemas';
import type { SummaryCategory } from './summary';

/**
 * A function from a category id to its top-level category id, walking up the tree as
 * `monthSummary` does: an unknown id or null gives null (counted as Uncategorized).
 */
export function topLevelResolver(
  categories: readonly SummaryCategory[],
): (categoryId: string | null) => string | null {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return (categoryId) => {
    let category = categoryId ? byId.get(categoryId) : undefined;
    // Two levels only, but walk up defensively.
    for (let i = 0; category?.parentId && i < 5; i++) {
      category = byId.get(category.parentId) ?? category;
      if (!category.parentId) break;
    }
    return category?.id ?? null;
  };
}

/**
 * Spending by top-level category, sub-categories included: the same list as the summary's
 * `spendingByCategory` (names, zero totals left out, largest first, then by name).
 */
export function rollUpSpending(
  byCategory: readonly SpendingByCategory[],
  categories: readonly SummaryCategory[],
): CategoryTotal[] {
  const topLevel = topLevelResolver(categories);
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const totals = new Map<string | null, number>();
  for (const s of byCategory) {
    const key = topLevel(s.categoryId);
    totals.set(key, (totals.get(key) ?? 0) + s.amount);
  }
  return [...totals.entries()]
    .filter(([, amount]) => amount !== 0)
    .map(([categoryId, amount]) => ({
      categoryId,
      name: categoryId ? (nameOf.get(categoryId) ?? 'Unknown') : 'Uncategorized',
      amount,
    }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/**
 * This month's figure for every category row on the Categories page (SPEC §6.2, v0.48): a
 * top-level category's total with its sub-categories (`rollUpSpending`; rows without a known
 * category under Uncategorized), a sub-category's own amount. Zeros are left out.
 */
export function categoryMonthAmounts(
  byCategory: readonly SpendingByCategory[],
  categories: readonly SummaryCategory[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const total of rollUpSpending(byCategory, categories)) {
    const id = total.categoryId ?? UNCATEGORIZED_ID;
    out.set(id, (out.get(id) ?? 0) + total.amount);
  }
  const subs = new Map(categories.filter((c) => c.parentId !== null).map((c) => [c.id, c]));
  for (const s of byCategory) {
    if (s.categoryId === null || !subs.has(s.categoryId)) continue;
    out.set(s.categoryId, (out.get(s.categoryId) ?? 0) + s.amount);
  }
  for (const [id, amount] of out) if (amount === 0) out.delete(id);
  return out;
}

export interface ChildSpending {
  /** The sub-category, or the category itself for its own rows ("Other", D4). */
  categoryId: string;
  name: string;
  amount: number;
  /** True for the category's own rows, shown as "Other". */
  own: boolean;
}

/**
 * One top-level category's spending split into its sub-categories, with the rows recorded on the
 * category itself as "Other" (D4), last. Rows without a category count as Uncategorized's own.
 * Zero amounts are left out; the rest largest first.
 */
export function childSpending(
  byCategory: readonly SpendingByCategory[],
  categories: readonly SummaryCategory[],
  parentId: string,
): ChildSpending[] {
  const topLevel = topLevelResolver(categories);
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const amounts = new Map<string, number>();
  for (const s of byCategory) {
    const top = topLevel(s.categoryId) ?? UNCATEGORIZED_ID;
    if (top !== parentId) continue;
    const key = s.categoryId !== null && nameOf.has(s.categoryId) ? s.categoryId : parentId;
    amounts.set(key, (amounts.get(key) ?? 0) + s.amount);
  }
  const children: ChildSpending[] = [];
  let own: ChildSpending | null = null;
  for (const [categoryId, amount] of amounts) {
    if (amount === 0) continue;
    if (categoryId === parentId) own = { categoryId, name: 'Other', amount, own: true };
    else
      children.push({ categoryId, name: nameOf.get(categoryId) ?? 'Unknown', amount, own: false });
  }
  children.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  return own ? [...children, own] : children;
}

/** How urgent a line is on Home: over budget, then over pace, then the rest. */
function urgency(status: BudgetCategoryLine['line']['status']): number {
  return status === 'over' ? 0 : status === 'pace' ? 1 : 2;
}

/**
 * Home's category lines (SPEC §6.12, v0.34): the budget's lines that have a limit or spending,
 * plus a no-limit line for every other top-level category with spending (system ones such as
 * Uncategorized and Unaccounted, an income category with expenses). Rows without a category
 * count as Uncategorized. Ordered over budget, then over pace, then by amount.
 */
export function homeLines<C extends BudgetCategory>(input: {
  budget: BudgetMonth<C>;
  /** The month's spending by top-level category (`rollUpSpending`). */
  spendingByCategory: readonly CategoryTotal[];
  categories: readonly C[];
  month: string;
  today: string;
  currency: string;
}): BudgetCategoryLine<C>[] {
  const lines = input.budget.lines.filter((l) => l.line.limit !== null || l.line.spent !== 0);
  const listed = new Set(lines.map((l) => l.category.id));
  const extra = new Map<string, number>();
  for (const s of input.spendingByCategory) {
    const id = s.categoryId ?? UNCATEGORIZED_ID;
    if (listed.has(id)) continue;
    extra.set(id, (extra.get(id) ?? 0) + s.amount);
  }
  const byId = new Map(input.categories.map((c) => [c.id, c]));
  for (const [id, spent] of extra) {
    const category = byId.get(id);
    if (!category || spent === 0) continue;
    lines.push({
      category,
      limit: null,
      line: budgetLine({
        limit: null,
        pacing: 'linear',
        spent,
        month: input.month,
        today: input.today,
        currency: input.currency,
      }),
    });
  }
  return lines.sort(
    (a, b) =>
      urgency(a.line.status) - urgency(b.line.status) ||
      b.line.spent - a.line.spent ||
      a.category.sortOrder - b.category.sortOrder ||
      a.category.name.localeCompare(b.category.name),
  );
}

export interface DayPoint {
  /** Day of the month, from 1. */
  day: number;
  amount: number;
}

/**
 * The month's spending added up day by day: one point per day from the 1st to `upToDay` (the
 * whole month when left out), each the total so far.
 */
export function cumulativeDaily(
  daily: readonly SpendingByDay[],
  month: string,
  upToDay?: number,
): DayPoint[] {
  const days = Number(lastDayOfMonth(month).slice(8));
  const last = Math.max(0, Math.min(upToDay ?? days, days));
  const byDay = new Array<number>(days + 1).fill(0);
  for (const d of daily) {
    if (!d.date.startsWith(`${month}-`)) continue;
    const day = Number(d.date.slice(8, 10));
    byDay[day] = (byDay[day] ?? 0) + d.amount;
  }
  const points: DayPoint[] = [];
  let total = 0;
  for (let day = 1; day <= last; day++) {
    total += byDay[day]!;
    points.push({ day, amount: total });
  }
  return points;
}

/**
 * The total limit's expected spending on each day of the month (the chart's dotted line): every
 * linear limit L × d ÷ D, rounded as `budgetLine` does, plus every Due-at-once limit whole from
 * the 1st. On today's day it equals `budgetTotals`' expected amount for the current month.
 */
export function limitPaceSeries(
  limits: readonly { limit: number | null; pacing: LimitPacing }[],
  month: string,
): DayPoint[] {
  const days = Number(lastDayOfMonth(month).slice(8));
  const points: DayPoint[] = [];
  for (let day = 1; day <= days; day++) {
    let amount = 0;
    for (const l of limits) {
      if (l.limit === null) continue;
      amount +=
        l.pacing === 'upfront'
          ? l.limit
          : Number(divRound(BigInt(l.limit) * BigInt(day), BigInt(days)));
    }
    points.push({ day, amount });
  }
  return points;
}
