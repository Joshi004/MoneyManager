import type {
  MonthDetail,
  MonthListItem,
  MonthLockInput,
  MonthPriceFetch,
  MonthPricesInput,
  MonthRatesInput,
  MonthSnapshotsInput,
  Transaction,
} from '@mm/core';
import { monthOf } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { keys } from './keys';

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

/** A month's tally: live while open, the stored figures once locked. */
export function useMonth(month: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.month(month),
    queryFn: () => request<MonthDetail>('GET', `/months/${month}`),
    enabled: options.enabled ?? true,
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

/** Month changes can create transactions (gaps) and change what's locked. */
function useInvalidateMonths() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['months'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
      qc.invalidateQueries({ queryKey: ['spending'] }),
      qc.invalidateQueries({ queryKey: ['reports'] }),
      qc.invalidateQueries({ queryKey: keys.accounts }),
    ]);
}

/** Mutations that answer with the month's new state put it straight into the cache. */
function useMonthMutation<Input>(month: string, call: (input: Input) => Promise<MonthDetail>) {
  const qc = useQueryClient();
  const invalidate = useInvalidateMonths();
  return useMutation({
    mutationFn: call,
    onSuccess: (detail) => {
      qc.setQueryData(keys.month(month), detail);
      return invalidate();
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

/** "Record gap as Unaccounted": the server computes the gap and adds the adjustment. */
export function useRecordGap(month: string) {
  const invalidate = useInvalidateMonths();
  return useMutation({
    mutationFn: (accountId: string) =>
      request<Transaction>('POST', `/months/${month}/adjustments`, { body: { accountId } }),
    onSuccess: invalidate,
  });
}
