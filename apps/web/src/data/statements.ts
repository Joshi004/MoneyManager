/**
 * Statement import (SPEC §6.8, Phase 11f). The file is read and matched on this device
 * (`lib/statements.ts`, loaded with the page); this module fetches what matching needs and sends
 * what the owner adds. Types only from `@mm/parsers/statements`, which stays out of the main chunk.
 */
import type {
  Category,
  InboxConfirmMany,
  InboxConfirmManyResult,
  InboxResponse,
  MonthListItem,
  StatementImportPost,
  StatementImportResult,
  StatementLine,
  StatementLinesResponse,
  StatementsResponse,
  StatementUndoResult,
  Transaction,
  TransactionUpdate,
} from '@mm/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { AccountWithBalance } from './accounts';
import { request } from './api';
import { keys } from './keys';
import { useInvalidateLedger } from './transactions';

/** The most transactions one GET /api/transactions returns. */
const LEDGER_MAX = 1000;

interface Days {
  from: string;
  to: string;
}
/** The days to load, from the months' states: `ledgerWindow` and `linesWindow` of the parsers. */
export type StatementWindows = (months: readonly MonthListItem[]) => {
  /** Null when every month of the statement is imported: there is nothing to match. */
  ledger: Days | null;
  lines: Days;
};

/** Everything the review compares a statement with, read at one moment. */
export interface StatementReviewData {
  accounts: AccountWithBalance[];
  categories: Category[];
  months: MonthListItem[];
  inbox: InboxResponse;
  ledger: Transaction[];
  lines: StatementLine[];
  /** More transactions in the period than can be loaded: matching would miss some. */
  tooMany: boolean;
}

async function loadReview(
  accountId: string,
  windows: StatementWindows,
): Promise<StatementReviewData> {
  const [accounts, categories, months, inbox] = await Promise.all([
    request<AccountWithBalance[]>('GET', '/accounts'),
    request<Category[]>('GET', '/categories'),
    request<MonthListItem[]>('GET', '/months'),
    request<InboxResponse>('GET', '/inbox'),
  ]);
  const days = windows(months);
  const [ledger, { lines }] = days.ledger
    ? await Promise.all([
        request<Transaction[]>('GET', '/transactions', {
          query: { ...days.ledger, limit: LEDGER_MAX },
        }),
        request<StatementLinesResponse>('GET', '/statements/lines', {
          query: { accountId, ...days.lines },
        }),
      ])
    : [[], { lines: [] }];
  const tooMany = ledger.length >= LEDGER_MAX;
  return { accounts, categories, months, inbox, ledger, lines, tooMany };
}

/**
 * What a statement is compared with. Always from the server, never a cached copy: matching
 * against an old list would offer a payment that is already recorded. Under the transactions
 * key, so any ledger change refreshes it. `refresh` reads it again before anything is sent.
 */
export function useStatementReview(accountId: string, period: Days, windows: StatementWindows) {
  const qc = useQueryClient();
  const options = {
    queryKey: ['transactions', 'statement', accountId, period.from, period.to] as const,
    queryFn: () => loadReview(accountId, windows),
    staleTime: 0,
    gcTime: 0,
    // Offline: say so at once instead of waiting.
    networkMode: 'always' as const,
  };
  const query = useQuery(options);
  return {
    data: query.isFetchedAfterMount ? query.data : undefined,
    error: query.isFetchedAfterMount && !query.data ? query.error : null,
    /** The figures are being read again: what is shown may be about to change. */
    fetching: query.isFetching,
    retry: () => void query.refetch(),
    refresh: async () => {
      await qc.cancelQueries({ queryKey: options.queryKey });
      return qc.fetchQuery(options);
    },
  };
}

/** The last imports, newest first. */
export function useStatementImports() {
  return useQuery({
    queryKey: keys.statements,
    queryFn: () => request<StatementsResponse>('GET', '/statements'),
    select: (r) => r.imports,
  });
}

/**
 * The requests behind Add and its Undo (`addTicked`, `undoAdd` in lib/statements.ts). Plain calls
 * in a fixed order; `settle` then refreshes every list once, instead of after each request.
 */
export function useStatementRequests() {
  const qc = useQueryClient();
  const ledger = useInvalidateLedger();
  return useMemo(
    () => ({
      confirm: (input: InboxConfirmMany) =>
        request<InboxConfirmManyResult>('POST', '/inbox/confirm-many', { body: input }),
      correct: (id: string, patch: TransactionUpdate) =>
        request<Transaction>('PATCH', `/transactions/${id}`, { body: patch }),
      send: (post: StatementImportPost) =>
        request<StatementImportResult>('POST', '/statements/import', { body: post }),
      undoImport: (id: string) =>
        request<StatementUndoResult>('POST', `/statements/${id}/undo`),
      unconfirm: (transactionIds: string[]) =>
        request<{ unconfirmed: number }>('POST', '/inbox/unconfirm', { body: { transactionIds } }),
      transaction: (id: string) => request<Transaction>('GET', `/transactions/${id}`),
      settle: () =>
        Promise.all([
          ledger(),
          qc.invalidateQueries({ queryKey: keys.inbox }),
          qc.invalidateQueries({ queryKey: keys.statements }),
        ]),
    }),
    // `ledger` is a new function on every render, over the same client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc],
  );
}
