/**
 * What the device can answer and check without a connection (SPEC §7.4, v0.53; Phase 13c): the
 * offline window (the transactions of this month and the two before it), a transaction found in
 * any cached list, the row an entry will become, and the checks of an entry saved offline.
 * Everything is read from the query cache; the operations laid over it are in outbox.ts.
 */
import {
  addMonths,
  buildRow,
  conflict,
  currentMonth,
  DEFAULT_SETTINGS,
  foreignSide,
  monthLabel,
  monthOf,
  newOwedAccount,
  nowIso,
  overlayTransactions,
  selectTransactions,
  validatePart,
  validateTransaction,
  validationError,
  withMovedStart,
  withNewOwed,
  type Category,
  type FxRateResponse,
  type InstrumentWithFolios,
  type Label,
  type MonthListItem,
  type OutboxOp,
  type Settings,
  type Transaction,
  type TransactionCreate,
  type TransactionQuery,
  type TransactionUpdate,
} from '@mm/core';
import {
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import type { AccountWithBalance } from './accounts';
import { ApiError, request } from './api';
import { fxRateQuery } from './fx';
import { keys } from './keys';

// ---------- The offline window ----------

/** What GET /api/transactions returns at most. */
const WINDOW_LIMIT = 1000;
/** Data this new isn't fetched again for offline use. */
const FRESH_MS = 5 * 60_000;

export interface OfflineWindow {
  /** The first day it holds in full. */
  from: string;
  rows: Transaction[];
}
type Held = { data: OfflineWindow; dataUpdatedAt: number };

const windowStart = () => `${addMonths(currentMonth(), -2)}-01`;
const isWindow = (key: QueryKey) => key[0] === 'transactions' && key[1] === 'window';

/** The rows as a window: when the answer was cut, it starts after its oldest day. */
export function asWindow(from: string, rows: Transaction[], limit = WINDOW_LIMIT): OfflineWindow {
  const oldest = rows.length >= limit ? rows.at(-1) : undefined;
  if (!oldest) return { from, rows };
  const next = new Date(Date.parse(`${oldest.date}T00:00:00Z`) + 86_400_000);
  return { from: next.toISOString().slice(0, 10), rows };
}

/** The newest window on the device: last month's until this month's is fetched. */
export function heldWindow(qc: QueryClient): Held | undefined {
  let newest: Held | undefined;
  for (const { queryKey, state } of qc.getQueryCache().findAll({ queryKey: ['transactions'] })) {
    if (!isWindow(queryKey) || !state.data) continue;
    if (!newest || state.dataUpdatedAt > newest.dataUpdatedAt) newest = state as Held;
  }
  return newest;
}

/** The window while `enabled` (without the server); otherwise nothing subscribes to it. */
export function useHeldWindow(enabled: boolean): Held | undefined {
  const qc = useQueryClient();
  return useSyncExternalStore(
    useCallback(
      (listener) => (enabled ? qc.getQueryCache().subscribe(listener) : () => {}),
      [qc, enabled],
    ),
    () => (enabled ? heldWindow(qc) : undefined),
  );
}

/**
 * A list as the API would answer it, from the window and the waiting operations; undefined when
 * the window may not hold all of it. A list without a start is complete once it reaches its limit;
 * with `partly`, it is answered with what there is ("the last 50", for the Add form's defaults).
 */
export function listFromWindow(
  { data, dataUpdatedAt }: Held,
  query: TransactionQuery,
  ops: readonly OutboxOp[],
  categories: readonly Category[],
  partly = false,
): Transaction[] | undefined {
  const all = overlayTransactions(data.rows, ops, dataUpdatedAt, {}, categories);
  const rows = selectTransactions(all, query, categories);
  const month = query.month ? `${query.month}-01` : '';
  const start = query.from && query.from > month ? query.from : month;
  if (start >= data.from || (partly && !start)) return rows;
  const last = query.limit && rows.length >= query.limit ? rows.at(-1) : undefined;
  return last && last.date >= data.from ? rows : undefined;
}

/**
 * Every transaction dated `from` to `to`, from the newest cached answer that holds them all: the
 * window, or a list of dates without another filter that wasn't cut at its limit.
 */
export function heldRange(
  qc: QueryClient,
  from: string,
  to: string,
): { rows: Transaction[]; at: number } | undefined {
  let found: { rows: Transaction[]; at: number } | undefined;
  for (const { queryKey, state } of qc.getQueryCache().findAll({ queryKey: ['transactions'] })) {
    if (!state.data || (found && state.dataUpdatedAt <= found.at)) continue;
    let rows: Transaction[];
    if (isWindow(queryKey)) {
      const window = state.data as OfflineWindow;
      if (window.from > from) continue;
      rows = window.rows;
    } else if (queryKey[1] === 'list') {
      const { from: start, to: end, limit, ...others } = queryKey[2] as TransactionQuery;
      rows = state.data as Transaction[];
      const filtered = Object.values(others).some((v) => v !== undefined);
      if (filtered || !start || start > from || (end && end < to)) continue;
      if (limit && rows.length >= limit) continue;
    } else continue;
    found = { rows: rows.filter((t) => t.date >= from && t.date <= to), at: state.dataUpdatedAt };
  }
  return found;
}

/** A transaction from the newest cached answer that holds it. */
export function cachedTransaction(
  qc: QueryClient,
  id: string,
): { row: Transaction; at: number } | undefined {
  let found: { row: Transaction; at: number } | undefined;
  for (const { queryKey, state } of qc.getQueryCache().findAll({ queryKey: ['transactions'] })) {
    if (!state.data || (found && state.dataUpdatedAt <= found.at)) continue;
    const [, kind] = queryKey;
    const rows =
      kind === 'window'
        ? (state.data as OfflineWindow).rows
        : kind === 'one'
          ? [state.data as Transaction]
          : kind === 'list'
            ? (state.data as Transaction[])
            : [];
    const row = rows.find((t) => t.id === id);
    if (row) found = { row, at: state.dataUpdatedAt };
  }
  return found;
}

/**
 * Fetch what offline use needs: the window, what the shell and the first screens show, and the
 * rates of the accounts' currencies, which value a foreign entry. Data under 5 minutes old and
 * newer than `changedAt` (the last change of the ledger) is left alone; a rate for an hour.
 */
export async function warmOffline(qc: QueryClient, changedAt: number): Promise<void> {
  const month = currentMonth();
  const from = windowStart();
  const window = keys.offlineWindow(from);
  const loads: [QueryKey, () => Promise<unknown>][] = [
    [
      window,
      async () =>
        asWindow(
          from,
          await request<Transaction[]>('GET', '/transactions', {
            query: { from, limit: WINDOW_LIMIT },
          }),
        ),
    ],
    [keys.accounts, () => request('GET', '/accounts')],
    [keys.labels, () => request('GET', '/labels')],
    [keys.months, () => request('GET', '/months')],
    [keys.settings, () => request('GET', '/settings')],
    [keys.spending(month), () => request('GET', '/spending', { query: { month } })],
    [keys.categoryLimits(month), () => request('GET', '/category-limits', { query: { month } })],
  ];
  await Promise.all(
    loads.map(([queryKey, queryFn]) => {
      const at = qc.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
      if (at > changedAt && Date.now() - at < FRESH_MS) return undefined;
      return qc.prefetchQuery({ queryKey, queryFn, staleTime: 0 });
    }),
  );
  const base = cachedBase(qc);
  const foreign = new Set(
    (cached<AccountWithBalance[]>(qc, keys.accounts) ?? [])
      .filter((a) => a.status === 'active' && a.currency !== base)
      .map((a) => a.currency),
  );
  await Promise.all([...foreign].map((from) => qc.prefetchQuery(fxRateQuery(from, base))));
  // Last month's window, once this month's is here.
  if (qc.getQueryData(window)) {
    qc.removeQueries({ predicate: (q) => isWindow(q.queryKey) && q.queryKey[2] !== from });
  }
}

const LEDGER = new Set(['transactions', 'spending', 'accounts']);

/** The age of the oldest answer an entry shows in: on screen, or kept for offline use. */
export function ledgerFetchedAt(qc: QueryClient): number {
  const kept = [
    keys.offlineWindow(windowStart()),
    keys.accounts,
    keys.spending(currentMonth()),
  ].map((key) => qc.getQueryState(key)?.dataUpdatedAt ?? 0);
  const active = qc
    .getQueryCache()
    .findAll({ type: 'active', predicate: (q) => LEDGER.has(String(q.queryKey[0])) })
    .map((q) => q.state.dataUpdatedAt)
    .filter((at) => at > 0);
  return Math.min(...kept, ...active);
}

// ---------- A hook's answer ----------

/** `query` with the waiting entries in its data; `query` itself when nothing changed it. */
export function withData<T>(query: UseQueryResult<T>, data: T | undefined): UseQueryResult<T> {
  if (data === undefined || data === query.data) return query;
  return { ...query, data } as UseQueryResult<T>;
}

/**
 * Nothing loaded, and the last try didn't reach the server although the device says it is online
 * (a weak signal, a Wi-Fi without internet) or the login has expired: this device's copy is the
 * best answer. It stays while the query tries again.
 */
export function outOfReach(query: UseQueryResult<unknown>): boolean {
  if (query.data !== undefined && !query.isPlaceholderData) return false;
  const { error } = query;
  return error
    ? error instanceof ApiError && (error.status === 0 || error.code === 'SESSION_EXPIRED')
    : query.errorUpdatedAt > 0;
}

/** An answer made on the device, while `query` is switched off or can't reach the server. */
export function answered<T>(query: UseQueryResult<T>, data: T, at: number): UseQueryResult<T> {
  return {
    ...query,
    data,
    dataUpdatedAt: at,
    status: 'success',
    error: null,
    isSuccess: true,
    isError: false,
    isPending: false,
    isLoading: false,
    isInitialLoading: false,
    isLoadingError: false,
    isRefetchError: false,
    isPlaceholderData: false,
  } as UseQueryResult<T>;
}

// ---------- An entry's row and its checks ----------

const cached = <T>(qc: QueryClient, key: QueryKey) => qc.getQueryData<T>(key);
export const cachedCategories = (qc: QueryClient) =>
  cached<Category[]>(qc, keys.categories) ?? NO_CATEGORIES;
const NO_CATEGORIES: Category[] = [];
export const cachedBase = (qc: QueryClient) =>
  (cached<Settings>(qc, keys.settings) ?? DEFAULT_SETTINGS).baseCurrency;

/** The cached accounts, with the Owed balances that waiting operations will create. */
export function knownAccounts(qc: QueryClient, ops: readonly OutboxOp[]): AccountWithBalance[] {
  const at = qc.getQueryState(keys.accounts)?.dataUpdatedAt ?? 0;
  return withNewOwed(cached<AccountWithBalance[]>(qc, keys.accounts) ?? [], ops, at);
}

/** What an entry's row and its checks look up: the known accounts and the balance it creates. */
export function entryAccounts(
  known: AccountWithBalance[],
  { newOwed, date }: Pick<TransactionUpdate, 'newOwed' | 'date'>,
  before: Transaction | null,
): AccountWithBalance[] {
  if (!newOwed || known.some((a) => a.id === newOwed.id)) return known;
  const now = nowIso();
  return [...known, newOwedAccount(newOwed, date ?? before?.date ?? now, now)];
}

/**
 * The row an entry or edit will become, from what is cached. A foreign one is valued at the
 * cached rate for display; the server picks its own when the entry arrives. For a `confirm`,
 * pass `source: 'sms'`. Throws when an account isn't cached.
 */
export function entryRow(
  qc: QueryClient,
  input: TransactionUpdate & Pick<TransactionCreate, 'id' | 'source'>,
  before: Transaction | null,
  accounts = entryAccounts(knownAccounts(qc, []), input, before),
): Transaction {
  return buildRow(input, before, {
    now: nowIso(),
    baseCurrency: cachedBase(qc),
    accounts,
    labels: cached<Label[]>(qc, keys.labels) ?? [],
    folios: (cached<InstrumentWithFolios[]>(qc, keys.instruments) ?? []).flatMap((i) =>
      i.folios.map((f) => ({ id: f.id, instrumentId: i.id })),
    ),
    rate: (from, to) => {
      const rate = cached<FxRateResponse>(qc, keys.fxRate(from, to));
      return rate?.fresh ? rate.rateScaled : null;
    },
  });
}

/**
 * The server's checks that the cache can answer, for an entry that can't be sent now: locked
 * months, and the rules of `validateTransaction` and `validatePart`, in the server's words. `row` is
 * null for a delete.
 */
export function checkEntry(
  qc: QueryClient,
  row: Transaction | null,
  before: Transaction | null,
  accounts = knownAccounts(qc, []),
): void {
  const months = cached<MonthListItem[]>(qc, keys.months) ?? [];
  for (const t of [before, row]) {
    const month = t && monthOf(t.date);
    if (months.some((m) => m.month === month && m.status === 'locked')) {
      throw conflict(`${monthLabel(month!)} is locked. Unlock it to change its transactions.`);
    }
  }
  if (!row) return;
  // An Owed balance that began at 0 can begin earlier.
  const accountOf = (id: string | null | undefined) => {
    const account = accounts.find((a) => a.id === id);
    return account && withMovedStart(account, row.date);
  };
  const instruments = cached<InstrumentWithFolios[]>(qc, keys.instruments) ?? [];
  const counterAccount = accountOf(row.counterAccountId);
  const instrument = instruments.find((i) => i.id === row.instrumentId);
  const folio = instrument?.folios.find((f) => f.id === row.folioId);
  validateTransaction(row, {
    account: accountOf(row.accountId),
    counterAccount,
    category: cachedCategories(qc).find((c) => c.id === row.categoryId),
    instrument: instrument && { ...instrument, deletedAt: null },
    folio: folio && { ...folio, instrumentId: row.instrumentId!, deletedAt: null },
    previous: before ?? undefined,
  });
  const { part } = row;
  if (part) validatePart(row, part, accountOf(part.accountId), before?.part?.accountId);
  const base = cachedBase(qc);
  const foreign = foreignSide(row.currency, counterAccount?.currency, base);
  if (foreign && row.baseRate === null) {
    throw validationError(`Enter how much 1 ${foreign} is in ${base}`, 'baseRate');
  }
}
