import {
  addMonths,
  balanceTrend,
  currentMonth,
  overlayAccounts,
  monthsBetween,
  withNewOwed,
  type Account,
  type AccountBalanceAt,
  type AccountCreate,
  type AccountUpdate,
  type ReportQuery,
  type ReportResponse,
  type ResetBalanceInput,
  type ResetBalanceResult,
  type ResetBalanceUndo,
  type TrendPoint,
} from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { keys } from './keys';
import { cachedBase, withData } from './offline';
import { useOutboxOps } from './outbox';

export type AccountWithBalance = Account & {
  balance: number;
  /** The balance in the base currency at the latest stored rate; null when there's no rate. */
  baseBalance?: number | null;
  /** The date of that rate (null for base-currency accounts). */
  rateDate?: string | null;
};

/**
 * Balances include the entries that wait on this device (SPEC §7.4, v0.53), and the Owed balances
 * that those will create are there like any other.
 */
export function useAccounts() {
  const qc = useQueryClient();
  const ops = useOutboxOps();
  const query = useQuery({
    queryKey: keys.accounts,
    queryFn: () => request<AccountWithBalance[]>('GET', '/accounts'),
  });
  const waiting = ops.length > 0;
  const accounts = waiting ? query.data : undefined;
  const at = waiting ? query.dataUpdatedAt : 0;
  const base = waiting ? cachedBase(qc) : '';
  const data = useMemo(
    () => accounts && overlayAccounts(withNewOwed(accounts, ops, at), ops, at, base),
    [accounts, ops, at, base],
  );
  return withData(query, data);
}

function useInvalidateAccounts() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.accounts }),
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
 * The app's balance at the end of a date, with what Reset balance needs (SPEC §6.1, v0.54). Always
 * from the server and never kept: what it shows is saved against (`expectedLedger`). Under the
 * accounts key, so every ledger change refreshes it.
 */
export function useAccountBalance(accountId: string, date: string, enabled = true) {
  return useQuery({
    queryKey: [...keys.accounts, 'balance', accountId, date],
    queryFn: () =>
      request<AccountBalanceAt>('GET', `/accounts/${accountId}/balance`, { query: { date } }),
    enabled,
    staleTime: 0,
    gcTime: 0,
    // Offline: say so at once instead of waiting.
    networkMode: 'always',
  });
}

function useInvalidateBalance() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAccounts();
  return () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['transactions'] })]);
}

/**
 * Reset balance, "Update value" on an `other` account (SPEC §6.1, v0.54): sets the balance on a
 * date, with a reason; the API corrects the starting balance and records the rest as one
 * adjustment.
 */
export function useResetBalance() {
  const invalidate = useInvalidateBalance();
  return useMutation({
    mutationFn: ({ id, ...input }: ResetBalanceInput & { id: string }) =>
      request<ResetBalanceResult>('POST', `/accounts/${id}/value`, { body: input }),
    onSuccess: invalidate,
  });
}

/** Undo a reset with what it answered; refused when either part changed since. */
export function useUndoResetBalance() {
  const invalidate = useInvalidateBalance();
  return useMutation({
    mutationFn: ({ id, ...input }: ResetBalanceUndo & { id: string }) =>
      request<void>('POST', `/accounts/${id}/value/undo`, { body: input }),
    onSuccess: invalidate,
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
