import type { BudgetCategoryLine, BudgetLine, Category } from '@mm/core';
import { useMoney } from '@/lib/format';

/** A budget line with its category, as the Budgets page and Home list them. */
export type BudgetRowLine = BudgetCategoryLine<Category>;

type Money = ReturnType<typeof useMoney>;
export type Whole = (minor: number, currency: string) => string;

/** Whether a category can have a limit: top-level expense categories that aren't system ones. */
export function canHaveLimit(category: Category): boolean {
  return category.parentId === null && !category.isSystem && category.kind !== 'income';
}

/** Whole units: budgets are planned in rupees, not paise (D2). */
export function useWhole(): Whole {
  const money = useMoney();
  return (minor, currency) => money(minor, currency, { whole: true });
}

/** The meter's words: "₹8,200 of ₹10,000, ₹6,774 expected by today". */
export function valueText(
  line: Pick<BudgetLine, 'spent' | 'limit' | 'expected' | 'timing'>,
  base: string,
  whole: Whole,
): string {
  const text = `${whole(line.spent, base)} of ${whole(line.limit ?? 0, base)}`;
  return line.timing === 'current' && line.expected !== null
    ? `${text}, ${whole(line.expected, base)} expected by today`
    : text;
}

/**
 * Home's status under a bar (UX_PLAN U6): "₹1,400 over", "₹500 over pace", "On track", "Spent".
 * Null without a limit.
 */
export function statusText(
  line: Pick<BudgetLine, 'spent' | 'limit' | 'expected' | 'status'>,
  base: string,
  whole: Whole,
): string | null {
  switch (line.status) {
    case 'over':
      return `${whole(line.spent - (line.limit ?? 0), base)} over`;
    case 'pace':
      return `${whole(line.spent - (line.expected ?? 0), base)} over pace`;
    case 'ok':
      return 'On track';
    case 'spent':
      return 'Spent';
    default:
      return null;
  }
}

/** "Limit AED 1,500 · ₹34,005" for a limit entered in another currency. */
export function foreignLimit(line: BudgetRowLine, base: string, money: Money): string | null {
  const l = line.limit;
  if (!l || l.amount === null || l.currency === base || l.baseAmount === null) return null;
  return `Limit ${money(l.amount, l.currency, { whole: true })} · ${money(l.baseAmount, base, { whole: true })}`;
}
