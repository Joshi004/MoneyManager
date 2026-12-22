import { addMonths, AVERAGE_MONTHS, monthReview, type MonthReview } from '@mm/core';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useBudget } from './budgets';
import { useCategories } from './categories';
import { keys } from './keys';
import { useMonth } from './months';
import { useReport } from './reports';
import { useTransactions } from './transactions';

// Its own module, so core's review (and the bridge it uses) stays in the month page's lazy chunk.
/**
 * The review of a locked live month (SPEC §6.4 v0.45, UX_PLAN U14): the monthly report for
 * M−12…M (figures, comparisons, the bridge), M's stored tally, its budget and its transactions,
 * joined by core `monthReview`. Only fetches while `enabled` (a locked live month).
 */
export function useMonthReview(month: string, options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  const qc = useQueryClient();
  const detail = useMonth(month, { enabled });
  const report = useReport({ from: addMonths(month, -AVERAGE_MONTHS), to: month }, { enabled });
  const budget = useBudget(month, { enabled });
  const txns = useTransactions({ month }, { enabled });
  const categories = useCategories();

  const review = useMemo((): MonthReview | undefined => {
    const tally = detail.data?.tally;
    if (!tally || !report.data || !txns.data || !categories.data) return undefined;
    // Wait for the budget unless it failed: the review still shows without it.
    if (!budget.budget && !budget.error) return undefined;
    const parentOf = new Map(categories.data.map((c) => [c.id, c.parentId ?? c.id]));
    return monthReview({
      month,
      months: report.data.months,
      tally,
      budget:
        budget.budget?.lines.map((l) => ({
          categoryId: l.category.id,
          limit: l.line.limit,
          spent: l.line.spent,
        })) ?? null,
      transactions: txns.data,
      topLevelOf: (id) => parentOf.get(id) ?? null,
    });
  }, [month, detail.data, report.data, txns.data, categories.data, budget.budget, budget.error]);

  const error = detail.error ?? report.error ?? txns.error ?? categories.error ?? null;
  return {
    review,
    detail: detail.data,
    isLoading: enabled && !review && !error,
    error,
    budgetError: budget.error,
    retry: () =>
      Promise.all([detail.refetch(), report.refetch(), txns.refetch(), categories.refetch()]),
    /** The budget alone (its card shows its own error). */
    retryBudget: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.categoryLimits(month) }),
        qc.invalidateQueries({ queryKey: keys.spending(month) }),
      ]),
  };
}
