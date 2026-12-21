import {
  budgetMonth,
  todayLocal,
  type BudgetMonth,
  type Category,
  type CategoryLimitHistoryResponse,
  type CategoryLimitPut,
  type CategoryLimitsResponse,
} from '@mm/core';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { useCategories } from './categories';
import { keys } from './keys';
import { useSummary } from './summary';

/** The limits in effect in a month (SPEC §6.11, UX_PLAN U5). */
export function useCategoryLimits(month: string) {
  return useQuery({
    queryKey: keys.categoryLimits(month),
    queryFn: () =>
      request<CategoryLimitsResponse>('GET', '/category-limits', { query: { month } }),
    placeholderData: keepPreviousData,
  });
}

/** Every limit row of one category, newest month first (the edit sheet's history). */
export function useCategoryLimitHistory(categoryId: string | null) {
  return useQuery({
    queryKey: keys.categoryLimitHistory(categoryId ?? ''),
    queryFn: () =>
      request<CategoryLimitHistoryResponse>('GET', '/category-limits/history', {
        query: { categoryId: categoryId ?? '' },
      }),
    enabled: categoryId !== null,
  });
}

/** Set, change or remove a limit from a month, or for that month only. */
export function useSetCategoryLimit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CategoryLimitPut) =>
      request<CategoryLimitHistoryResponse>('PUT', '/category-limits', { body: input }),
    onSuccess: (history) => {
      qc.setQueryData(keys.categoryLimitHistory(history.categoryId), history);
      return qc.invalidateQueries({ queryKey: keys.categoryLimitsAll });
    },
  });
}

export interface BudgetData {
  budget: BudgetMonth<Category> | undefined;
  baseCurrency: string | undefined;
  /** Transactions in the month left out because they have no base amount yet. */
  unconvertedCount: number;
  isLoading: boolean;
  error: Error | null;
}

/**
 * A month's budget: categories, the limits in effect and the month's spending (from the summary
 * until U6 adds a lighter spending endpoint), joined by core `budgetMonth` with today's local date.
 */
export function useBudget(month: string): BudgetData {
  const categories = useCategories();
  const limits = useCategoryLimits(month);
  const summary = useSummary(month);
  const today = todayLocal();
  const budget = useMemo(() => {
    if (!categories.data || !limits.data || !summary.data) return undefined;
    return budgetMonth({
      categories: categories.data,
      limits: limits.data.limits,
      spendingByCategory: summary.data.base.spendingByCategory,
      totalSpent: summary.data.base.spending,
      month,
      today,
      currency: summary.data.baseCurrency,
    });
  }, [categories.data, limits.data, summary.data, month, today]);
  return {
    budget,
    baseCurrency: summary.data?.baseCurrency ?? limits.data?.baseCurrency,
    unconvertedCount: summary.data?.unconvertedCount ?? 0,
    isLoading: categories.isLoading || limits.isLoading || summary.isLoading,
    error: categories.error ?? limits.error ?? summary.error ?? null,
  };
}
