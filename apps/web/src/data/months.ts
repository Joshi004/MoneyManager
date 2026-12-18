import type {
  MonthDetail,
  MonthListItem,
  MonthLockInput,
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
export function useMonth(month: string) {
  return useQuery({
    queryKey: keys.month(month),
    queryFn: () => request<MonthDetail>('GET', `/months/${month}`),
  });
}

/** Month changes can create transactions (gaps) and change what's locked. */
function useInvalidateMonths() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['months'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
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
