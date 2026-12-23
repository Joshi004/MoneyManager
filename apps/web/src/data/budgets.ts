import {
  budgetMonth,
  rollUpSpending,
  todayLocal,
  type BudgetMonth,
  type Category,
  type CategoryLimitHistoryResponse,
  type CategoryLimitPut,
  type CategoryLimitsResponse,
  type CategoryTotal,
  type SpendingResponse,
} from '@mm/core';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { useCategories } from './categories';
import { keys } from './keys';
import { useSpending } from './spending';

/** The limits in effect in a month (SPEC §6.11, UX_PLAN U5). */
export function useCategoryLimits(month: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.categoryLimits(month),
    queryFn: () => request<CategoryLimitsResponse>('GET', '/category-limits', { query: { month } }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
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
  /** The month's spending as the API returns it: by category at its own level, and by day. */
  spending: SpendingResponse | undefined;
  /** The month's spending by top-level category (sub-categories rolled up). */
  spendingByCategory: CategoryTotal[] | undefined;
  /** Expenses and refunds in the month left out because they have no base amount yet. */
  unconvertedCount: number;
  isLoading: boolean;
  error: Error | null;
  /** Load again what failed (the error's Retry). */
  retry: () => void;
}

/**
 * A month's budget: categories, the limits in effect and the month's spending (`/api/spending`,
 * UX_PLAN U6), joined by core `budgetMonth` with today's local date.
 */
export function useBudget(month: string, options: { enabled?: boolean } = {}): BudgetData {
  const categories = useCategories();
  const limits = useCategoryLimits(month, options);
  const spending = useSpending(month, options);
  const today = todayLocal();
  const spendingByCategory = useMemo(
    () =>
      categories.data && spending.data
        ? rollUpSpending(spending.data.byCategory, categories.data)
        : undefined,
    [categories.data, spending.data],
  );
  const budget = useMemo(() => {
    if (!categories.data || !limits.data || !spending.data || !spendingByCategory) return undefined;
    return budgetMonth({
      categories: categories.data,
      limits: limits.data.limits,
      spendingByCategory,
      totalSpent: spending.data.total,
      month,
      today,
      currency: spending.data.baseCurrency,
    });
  }, [categories.data, limits.data, spending.data, spendingByCategory, month, today]);
  return {
    budget,
    baseCurrency: spending.data?.baseCurrency ?? limits.data?.baseCurrency,
    spending: spending.data,
    spendingByCategory,
    unconvertedCount: spending.data?.unconvertedCount ?? 0,
    isLoading: categories.isLoading || limits.isLoading || spending.isLoading,
    error: categories.error ?? limits.error ?? spending.error ?? null,
    retry: () => {
      for (const q of [categories, limits, spending]) if (q.error) void q.refetch();
    },
  };
}
