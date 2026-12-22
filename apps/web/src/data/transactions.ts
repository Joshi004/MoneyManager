import type {
  Transaction,
  TransactionCreate,
  TransactionDetail,
  TransactionQuery,
  TransactionUpdate,
} from '@mm/core';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

export function useTransactions(filters: TransactionQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.transactions(filters),
    queryFn: () => request<Transaction[]>('GET', '/transactions', { query: filters }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

export function useTransaction(id: string | undefined) {
  return useQuery({
    queryKey: keys.transaction(id ?? ''),
    // With the messages it came from (U2); a cache from before U2 may lack them.
    queryFn: () => request<TransactionDetail>('GET', `/transactions/${id}`),
    enabled: Boolean(id),
  });
}

/** Any transaction change can move balances, summaries and lists. */
export function useInvalidateLedger() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['transactions'] }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
      qc.invalidateQueries({ queryKey: ['spending'] }),
      qc.invalidateQueries({ queryKey: ['reports'] }),
      qc.invalidateQueries({ queryKey: keys.accounts }),
      // An open month's tally is computed from its transactions.
      qc.invalidateQueries({ queryKey: ['months'] }),
      // An investment or redemption moves a holding.
      qc.invalidateQueries({ queryKey: keys.instruments }),
      qc.invalidateQueries({ queryKey: keys.portfolio }),
    ]);
}

export function useCreateTransaction() {
  const invalidate = useInvalidateLedger();
  return useMutation({
    mutationFn: (input: TransactionCreate) =>
      request<Transaction>('POST', '/transactions', { body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateLedger();
  return useMutation({
    mutationFn: ({ id, ...input }: TransactionUpdate & { id: string }) =>
      request<Transaction>('PATCH', `/transactions/${id}`, { body: input }),
    onSuccess: invalidate,
  });
}

/** Replace a transaction's labels; allowed in locked months (labels never change totals). */
export function useSetTransactionLabels() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, labelIds }: { id: string; labelIds: string[] }) =>
      request<Transaction>('PUT', `/transactions/${id}/labels`, { body: { labelIds } }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['transactions'] }),
        qc.invalidateQueries({ queryKey: ['reports'] }),
      ]),
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateLedger();
  return useMutation({
    mutationFn: (id: string) => request<void>('DELETE', `/transactions/${id}`),
    onSuccess: invalidate,
  });
}
