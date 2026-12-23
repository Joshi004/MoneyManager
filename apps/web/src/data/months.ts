import type {
  MonthAdjustmentInput,
  MonthDetail,
  MonthListItem,
  MonthLockInput,
  MonthMoveGapInput,
  MonthMoveGapUndo,
  MonthPriceFetch,
  MonthPricesInput,
  MonthRatesInput,
  MonthSnapshotsPut,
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
  return useMonthMutation(month, (input: MonthSnapshotsPut) =>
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
 * Move a gap that a later entry already covers to this month (SPEC v0.58): recorded here, and
 * taken out of that entry. Undo answers with the two ids.
 */
export function useMoveGap(month: string) {
  const invalidate = useInvalidateMonths(month);
  return useMutation({
    mutationFn: (input: MonthMoveGapInput) =>
      request<Transaction>('POST', `/months/${month}/adjustments/move`, { body: input }),
    scope: monthScope(month),
    // Also after a refusal: the entry or the gap has changed since.
    onSettled: () => invalidate({ detail: true }),
  });
}

export function useUndoMoveGap(month: string) {
  const invalidate = useInvalidateMonths(month);
  return useMutation({
    mutationFn: (input: MonthMoveGapUndo) =>
      request<void>('POST', `/months/${month}/adjustments/move/undo`, { body: input }),
    scope: monthScope(month),
    onSettled: () => invalidate({ detail: true }),
  });
}
