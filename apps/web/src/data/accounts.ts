import type {
  Account,
  AccountCreate,
  AccountUpdate,
  Transaction,
  UpdateValueInput,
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
