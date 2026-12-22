import {
  addMonths,
  balanceTrend,
  currentMonth,
  monthsBetween,
  type Account,
  type AccountCreate,
  type AccountUpdate,
  type ReportQuery,
  type ReportResponse,
  type Transaction,
  type TrendPoint,
  type UpdateValueInput,
} from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

export type AccountWithBalance = Account & {
  balance: number;
  /** The balance in the base currency at the latest stored rate; null when there's no rate. */
  baseBalance?: number | null;
  /** The date of that rate (null for base-currency accounts). */
  rateDate?: string | null;
};

export function useAccounts() {
  return useQuery({
    queryKey: keys.accounts,
    queryFn: () => request<AccountWithBalance[]>('GET', '/accounts'),
  });
}

function useInvalidateAccounts() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.accounts }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
      qc.invalidateQueries({ queryKey: ['spending'] }),
      qc.invalidateQueries({ queryKey: ['reports'] }),
      qc.invalidateQueries({ queryKey: ['months'] }),
    ]);
}

export function useCreateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: (input: AccountCreate) =>
      request<AccountWithBalance>('POST', '/accounts', { body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateAccount() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, ...input }: AccountUpdate & { id: string }) =>
      request<Account>('PATCH', `/accounts/${id}`, { body: input }),
    onSuccess: invalidate,
  });
}

export function useSetAccountClosed() {
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, closed, closedOn }: { id: string; closed: boolean; closedOn?: string }) =>
      closed
        ? request<Account>('POST', `/accounts/${id}/close`, { body: closedOn ? { closedOn } : {} })
        : request<Account>('POST', `/accounts/${id}/reopen`),
    onSuccess: invalidate,
  });
}

/**
 * Update value (SPEC §6.1, v0.21): sets an account's balance on a date, with a reason; the API
 * records the difference as one adjustment ("Unaccounted", or "Value change" on `other` accounts).
 */
export function useUpdateValue() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAccounts();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateValueInput & { id: string }) =>
      request<Transaction>('POST', `/accounts/${id}/value`, { body: input }),
    onSuccess: () =>
      Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['transactions'] })]),
  });
}

/** How many months the account page's trend shows, the current one included. */
export const TREND_MONTHS = 12;

export interface AccountTrend {
  currency: string;
  points: TrendPoint[];
}

/**
 * An account's balance at each month-end of the last 12 months, the current month at today's
 * balance (SPEC §6.1, v0.40): the closed figure when the month has one, else the ledger's. From
 * `GET /api/reports?accountId=`, under the `['reports']` key, so every ledger change refreshes it.
 * `null` for an account whose balance is hidden.
 */
export function useAccountTrend(accountId: string, enabled = true) {
  const to = currentMonth();
  const query: ReportQuery = { from: addMonths(to, -(TREND_MONTHS - 1)), to, accountId };
  return useQuery({
    queryKey: keys.report(query),
    queryFn: () => request<ReportResponse>('GET', '/reports', { query: { ...query } }),
    enabled: enabled && accountId !== '',
    select: (r): AccountTrend | null =>
      r.balance
        ? {
            currency: r.balance.currency,
            points: balanceTrend(r.balance, monthsBetween(query.from!, to), to),
          }
        : null,
  });
}
