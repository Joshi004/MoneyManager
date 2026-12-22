import type {
  MonthAdjustmentInput,
  MonthDetail,
  MonthListItem,
  MonthLockInput,
  MonthPriceFetch,
  MonthPricesInput,
  MonthRatesInput,
  MonthSnapshotsInput,
  MonthReview,
  Transaction,
} from '@mm/core';
import { addMonths, AVERAGE_MONTHS, monthOf, monthReview } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { useBudget } from './budgets';
import { useCategories } from './categories';
import { keys } from './keys';
import { useReport } from './reports';
import { useTransactions } from './transactions';

/** Closes and recent months, newest first (More → Month close). */
export function useMonths() {
  return useQuery({
    queryKey: keys.months,
    queryFn: () => request<MonthListItem[]>('GET', '/months'),
  });
}

/** Whether a date falls in a locked month (SPEC §6.4), from the months list. */
export function useLockedMonths(): (date: string | null | undefined) => boolean {
  const { data } = useMonths();
  return useMemo(() => {
    const locked = new Set((data ?? []).filter((m) => m.status === 'locked').map((m) => m.month));
    return (date) => !!date && locked.has(monthOf(date));
  }, [data]);
}

/**
 * A month's tally: live while open, the stored figures once locked. `fresh`: fetched again on
 * every mount, even when the cached copy is recent (the month-close checklist must not act on
 * a status restored from the cache).
 */
export function useMonth(month: string, options: { enabled?: boolean; fresh?: boolean } = {}) {
  return useQuery({
    queryKey: keys.month(month),
    queryFn: () => request<MonthDetail>('GET', `/months/${month}`),
    enabled: options.enabled ?? true,
    ...(options.fresh ? { refetchOnMount: 'always' as const } : {}),
  });
}

/**
 * The months behind the Net worth page (SPEC §6.6, v0.41): each stored month-end net worth and
 * the figures of its bridge, from the months list (one query, shared with Month close). The
 * mapping into bridges and the history is core's (`bridgeFromHeadlines`, `historySeries`).
 */
export function useNetWorthMonths() {
  return useMonths();
}

/**
 * Month changes can create transactions (gaps), change what's locked and move the next months'
 * openings. The months list (exactly) and every other month's detail are refetched; the month's
 * own detail only when `detail` is set (a mutation that answers with it puts it in the cache
 * instead: each refetch is another live tally on the Worker, UX_PLAN U14 decision 5).
 */
function useInvalidateMonths(month: string) {
  const qc = useQueryClient();
  const own = keys.month(month);
  return (opts: { detail: boolean }) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.months, exact: true }),
      qc.invalidateQueries({
        queryKey: ['months', 'one'],
        predicate: (q) => opts.detail || q.queryKey[2] !== own[2],
      }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
      qc.invalidateQueries({ queryKey: ['spending'] }),
      qc.invalidateQueries({ queryKey: ['reports'] }),
      qc.invalidateQueries({ queryKey: keys.accounts }),
    ]);
}

/**
 * A month's mutations run one at a time, in the order they were made (quick taps on several
 * Matches must not apply out of order).
 */
const monthScope = (month: string) => ({ id: `month:${month}` });

/** Mutations that answer with the month's new state put it straight into the cache. */
function useMonthMutation<Input>(month: string, call: (input: Input) => Promise<MonthDetail>) {
  const qc = useQueryClient();
  const invalidate = useInvalidateMonths(month);
  return useMutation({
    mutationFn: call,
    scope: monthScope(month),
    onSuccess: (detail) => {
      qc.setQueryData(keys.month(month), detail);
      return invalidate({ detail: false });
    },
  });
}

export function useSaveSnapshots(month: string) {
  return useMonthMutation(month, (input: MonthSnapshotsInput) =>
    request<MonthDetail>('PUT', `/months/${month}/snapshots`, { body: input }),
  );
}

export function useSaveMonthRates(month: string) {
  return useMonthMutation(month, (input: MonthRatesInput) =>
    request<MonthDetail>('PUT', `/months/${month}/rates`, { body: input }),
  );
}

/** The owner's month-end prices (Phase 8.7c): they replace fetched ones. */
export function useSaveMonthPrices(month: string) {
  return useMonthMutation(month, (input: MonthPricesInput) =>
    request<MonthDetail>('PUT', `/months/${month}/prices`, { body: input }),
  );
}

/**
 * Fetch the missing month-end prices (Phase 8.7c): stocks, then funds, 20 per request, until
 * each type has none left untried. Returns what was found and the names still without a price.
 */
export function useFetchMonthPrices(month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const total: Omit<MonthPriceFetch, 'remaining'> = { fetched: 0, latest: 0, failed: [] };
      for (const type of ['equity', 'mf'] as const) {
        let skip = 0;
        let result: MonthPriceFetch;
        do {
          result = await request<MonthPriceFetch>('POST', `/months/${month}/prices/fetch`, {
            query: { type, skip },
          });
          total.fetched += result.fetched;
          total.latest += result.latest;
          total.failed.push(...result.failed);
          skip += result.failed.length;
        } while (result.remaining > 0);
      }
      return total;
    },
    scope: monthScope(month),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.month(month) }),
  });
}

export function useLockMonth(month: string) {
  return useMonthMutation(month, (input: MonthLockInput) =>
    request<MonthDetail>('POST', `/months/${month}/lock`, { body: input }),
  );
}

export function useUnlockMonth(month: string) {
  return useMonthMutation(month, (reason: string) =>
    request<MonthDetail>('POST', `/months/${month}/unlock`, { body: { reason } }),
  );
}

/**
 * "Record as unaccounted" (or a value change on an `other` account): the server computes the gap
 * and adds the adjustment, with the reason in its note (SPEC v0.45).
 */
export function useRecordGap(month: string) {
  const invalidate = useInvalidateMonths(month);
  return useMutation({
    mutationFn: (input: MonthAdjustmentInput) =>
      request<Transaction>('POST', `/months/${month}/adjustments`, { body: input }),
    scope: monthScope(month),
    onSuccess: () => invalidate({ detail: true }),
  });
}

/**
 * The review of a locked live month (SPEC §6.4 v0.45, UX_PLAN U14): the monthly report for
 * M−12…M (figures, comparisons, the bridge), M's stored tally, its budget and its transactions,
 * joined by core `monthReview`. Only fetches while `enabled` (a locked live month).
 */
export function useMonthReview(month: string, options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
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
  };
}
