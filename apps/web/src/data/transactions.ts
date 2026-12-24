import {
  changedInput,
  closestFirst,
  DomainError,
  duplicateWindow,
  ERROR_STATUS,
  isHandledElsewhere,
  newId,
  newOp,
  nowIso,
  overlayTransaction,
  overlayTransactions,
  possibleDuplicates,
  withOwed,
  type DuplicateDraft,
  type OutboxOp,
  type Transaction,
  type TransactionCreate,
  type TransactionDetail,
  type TransactionQuery,
  type TransactionUpdate,
} from '@mm/core';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import type { AccountWithBalance } from './accounts';
import { ApiError, OFFLINE_MESSAGE, request } from './api';
import { keys } from './keys';
import {
  answered,
  cachedCategories,
  cachedTransaction,
  checkEntry,
  entryAccounts,
  entryRow,
  heldRange,
  knownAccounts,
  listFromWindow,
  outOfReach,
  useHeldWindow,
  withData,
} from './offline';
import { currentOps, invalidateLedger, saveOp, useOutboxOps, type SaveResult } from './outbox';
import { useOnline } from './sync-status';

/**
 * A list, with the entries that wait on this device in it (SPEC §7.4, v0.53). Offline, dates the
 * offline window covers are answered from it when it is newer than the cached list. Online, but with
 * the server out of reach, a list this device never loaded is answered the same way.
 */
export function useTransactions(
  filters: TransactionQuery,
  options: { enabled?: boolean } = {},
): UseQueryResult<Transaction[]> {
  const qc = useQueryClient();
  const ops = useOutboxOps();
  const waiting = ops.length > 0;
  const enabled = options.enabled ?? true;
  const online = useOnline();
  const window = useHeldWindow(enabled && !online);
  const categories = waiting || window ? cachedCategories(qc) : undefined;
  // Callers pass a new object each time: a stable key keeps the result's identity.
  const filterKey = JSON.stringify(filters);

  const local = useMemo(() => {
    if (!window || !categories) return undefined;
    const query = JSON.parse(filterKey) as TransactionQuery;
    const cachedAt = qc.getQueryState(keys.transactions(query))?.dataUpdatedAt ?? 0;
    if (cachedAt >= window.dataUpdatedAt) return undefined;
    return listFromWindow(window, query, ops, categories);
  }, [qc, window, categories, filterKey, ops]);

  const query = useQuery({
    queryKey: keys.transactions(filters),
    queryFn: () => request<Transaction[]>('GET', '/transactions', { query: filters }),
    // The previous list stays while this one loads, with its own waiting entries.
    placeholderData: categories
      ? (rows, from) =>
          rows &&
          from &&
          overlayTransactions(rows, ops, from.state.dataUpdatedAt, from.queryKey[2], categories)
      : keepPreviousData,
    enabled: enabled && !local,
  });

  const rows = waiting && !local && !query.isPlaceholderData ? query.data : undefined;
  const at = waiting ? query.dataUpdatedAt : 0;
  const data = useMemo(
    () =>
      rows &&
      categories &&
      overlayTransactions(rows, ops, at, JSON.parse(filterKey) as TransactionQuery, categories),
    [rows, ops, at, filterKey, categories],
  );
  // A list this device never loaded, offline or out of reach: what the window has of it, or at
  // least its own entries. The query goes on trying, so the banner says that the rest loads later.
  const lost = enabled && online && outOfReach(query);
  const lostWindow = useHeldWindow(lost) ?? window;
  const known = lost ? cachedCategories(qc) : online ? undefined : categories;
  const copy = useMemo(() => {
    if (!known) return undefined;
    const query = JSON.parse(filterKey) as TransactionQuery;
    const held = lostWindow && listFromWindow(lostWindow, query, ops, known, true);
    if (held) return { rows: held, at: lostWindow.dataUpdatedAt };
    const own = overlayTransactions([], ops, 0, query, known);
    return own.length > 0 ? { rows: own, at: 0 } : undefined;
  }, [known, lostWindow, ops, filterKey]);
  if (local && window) return answered(query, local, window.dataUpdatedAt);
  if (copy && enabled && (lost || query.data === undefined))
    return answered(query, copy.rows, copy.at);
  return withData(query, data);
}

/**
 * One transaction as it will be once this device's entries are sent. A new one is answered here
 * without asking the server; one deleted here is a 404. Offline, or with the server out of reach,
 * one never opened is taken from the lists on the device (without its messages).
 */
export function useTransaction(id: string | undefined): UseQueryResult<TransactionDetail> {
  const qc = useQueryClient();
  const ops = useOutboxOps();
  const online = useOnline();
  const own = ops.filter((op) => op.entityId === id);
  const isNew = own.some((op) => adds(op) && op.state !== 'sent' && !isHandledElsewhere(op));
  const offline =
    id && !online && !isNew && !qc.getQueryData(keys.transaction(id))
      ? cachedTransaction(qc, id)
      : undefined;
  const query = useQuery({
    queryKey: keys.transaction(id ?? ''),
    // With the messages it came from (U2); a cache from before U2 may lack them.
    queryFn: () => request<TransactionDetail>('GET', `/transactions/${id}`),
    enabled: Boolean(id) && !isNew && !offline,
  });
  const lost = id && online && !isNew && outOfReach(query) ? cachedTransaction(qc, id) : undefined;
  const held = offline ?? lost;

  // Just sent, and not loaded here yet: wait for the server's row, as for any other. Showing ours
  // first would start an open form again when the server's arrives.
  const isLoading =
    online && !held && query.data === undefined && own.every((op) => op.state === 'sent');
  const checks = !isLoading && (own.length > 0 || held !== undefined);
  const base = checks ? (query.data ?? held?.row) : undefined;
  const at = !checks ? 0 : held ? held.at : query.dataUpdatedAt;
  const row = useMemo(
    () => (checks && id ? overlayTransaction(id, base, ops, at) : undefined),
    [checks, id, base, ops, at],
  );
  if (row === undefined) return query;
  if (row === null) {
    return {
      ...answered(query, undefined, at),
      status: 'error',
      error: new ApiError(404, 'NOT_FOUND', 'Transaction not found'),
      isError: true,
      isLoadingError: true,
      isSuccess: false,
    } as UseQueryResult<TransactionDetail>;
  }
  const detail = row as TransactionDetail;
  return query.data ? withData(query, detail) : answered(query, detail, at);
}

/** How long Confirm waits for the server's list before this device's copy decides. */
const CHECK_TIMEOUT_MS = 4_000;

/**
 * The transactions of these dates as they are now: the server's when it answers in time, else the
 * newest this device has; with this device's waiting entries either way. The server's answer also
 * goes to the screens that show the same dates.
 */
export async function currentTransactions(
  qc: QueryClient,
  { from, to }: { from: string; to: string },
): Promise<Transaction[]> {
  const filters = { from, to, limit: 1000 };
  let held: ReturnType<typeof heldRange>;
  if (navigator.onLine) {
    try {
      const rows = await request<Transaction[]>('GET', '/transactions', {
        query: filters,
        timeoutMs: CHECK_TIMEOUT_MS,
      });
      qc.setQueryData(keys.transactions(filters), rows);
      held = { rows, at: Date.now() };
    } catch {
      // Out of reach: what is stored decides (SPEC §6.7, v0.62).
    }
  }
  held ??= heldRange(qc, from, to) ?? { rows: [], at: 0 };
  return overlayTransactions(held.rows, currentOps(), held.at, filters, cachedCategories(qc));
}

/**
 * What each draft may already be in the ledger as it is now, the closest date first (SPEC §6.7,
 * v0.62): asked before the Inbox confirms. `messageDate` is the message's own date when the owner
 * changed it: its reference number may be recorded there.
 */
export function useFindDuplicates() {
  const qc = useQueryClient();
  return async (
    drafts: readonly DuplicateDraft[],
    messageDate?: string,
  ): Promise<Transaction[][]> => {
    const [first, ...rest] = [...drafts.map((d) => d.date), ...(messageDate ? [messageDate] : [])];
    if (first === undefined) return [];
    const rows = await currentTransactions(qc, duplicateWindow(first, ...rest));
    const found = drafts.map((d) => closestFirst(d.date, possibleDuplicates(d, rows)));
    // The list on screen may be older: load it again, so it shows them too.
    if (found.some((f) => f.length > 0)) {
      void qc.invalidateQueries({ queryKey: ['transactions', 'list'] });
    }
    return found;
  };
}

const adds = (op: OutboxOp) => op.kind === 'create' || op.kind === 'confirm';

/** Any transaction change can move balances, summaries and lists. */
export function useInvalidateLedger() {
  const qc = useQueryClient();
  return () => invalidateLedger(qc);
}

// ---------- Saving: through the outbox, online too ----------

/** The offline checks throw as the server's refusal would, so forms show them the same way. */
function refuse(check: () => void): void {
  try {
    check();
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    throw new ApiError(ERROR_STATUS[err.code], err.code, err.message, err.field);
  }
}

/** The row an entry becomes; null when its accounts aren't cached (the server still decides). */
function rowOrNull(build: () => Transaction): Transaction | null {
  try {
    return build();
  } catch {
    return null;
  }
}

/** The transaction as the screens show it. */
function shownTransaction(qc: QueryClient, id: string): Transaction | null {
  const held = cachedTransaction(qc, id);
  return overlayTransaction(id, held?.row, currentOps(), held?.at ?? 0) ?? null;
}

/**
 * The transaction as the server has it: null for an entry it never took. A locked month refuses to
 * change what is recorded there, not an entry that only this device knows.
 */
function recordedTransaction(id: string, shown: Transaction | null): Transaction | null {
  const op = currentOps().find((o) => o.entityId === id && o.state !== 'sent');
  if (!op) return shown;
  return adds(op) ? null : (op.before ?? shown);
}

export const stamp = () => ({ opId: newId(), createdAt: nowIso() });

/**
 * An entry or edit as it is sent, with the ids it needs and the Owed balance it creates (core
 * `withOwed`), and the accounts its row and checks look up.
 */
function owedEntry<T extends TransactionUpdate>(
  qc: QueryClient,
  input: T,
  before: Transaction | null,
): { input: T; accounts: AccountWithBalance[] } {
  const ops = currentOps();
  const sent = withOwed(input, knownAccounts(qc, []), ops);
  if (sent.part) sent.part = { ...sent.part, id: before?.part?.id ?? sent.part.id ?? newId() };
  return { input: sent, accounts: entryAccounts(knownAccounts(qc, ops), sent, before) };
}

/** What a new entry sends and becomes, and what is checked when it can't be sent at once. */
export function newEntry<T extends TransactionCreate>(qc: QueryClient, given: T) {
  const { input, accounts } = owedEntry(qc, given, null);
  const build = () => entryRow(qc, input, null, accounts);
  return {
    input,
    row: rowOrNull(build),
    check: () => refuse(() => checkEntry(qc, build(), null, accounts)),
  };
}

/** An entry this device couldn't store, whose answer never came: saved again, it keeps its id. */
let unanswered: { input: string; id: string } | undefined;

async function createEntry(qc: QueryClient, input: TransactionCreate): Promise<SaveResult> {
  const text = JSON.stringify(input);
  const id = input.id ?? (unanswered?.input === text ? unanswered.id : newId());
  const { input: body, row, check } = newEntry(qc, { ...input, id });
  try {
    return await saveOp(
      newOp({ ...stamp(), kind: 'create', entityId: id, body, row }),
      check,
    );
  } catch (err) {
    const refused = err instanceof ApiError && err.status >= 400 && err.status < 500;
    unanswered = refused ? undefined : { input: text, id };
    throw err;
  }
}

async function updateEntry(
  qc: QueryClient,
  { id, ...given }: TransactionUpdate & { id: string },
): Promise<SaveResult> {
  const before = shownTransaction(qc, id);
  const { input, accounts } = owedEntry(qc, given, before);
  // Only what changed is sent, so another device's edit of other fields stands.
  const body = before ? changedInput(input, before) : input;
  const row = before && rowOrNull(() => entryRow(qc, input, before, accounts));
  // Saving a refused entry unchanged sends it again.
  const refused = currentOps().some((op) => op.entityId === id && op.state === 'rejected');
  if (Object.keys(body).length === 0 && !refused) {
    // Nothing to send. A locked month still says so, as the server does.
    refuse(() => checkEntry(qc, null, recordedTransaction(id, before)));
    return { id, queued: false };
  }
  return saveOp(newOp({ ...stamp(), kind: 'update', entityId: id, body, row, before }), () => {
    if (!before) throw new ApiError(0, 'OFFLINE', OFFLINE_MESSAGE);
    refuse(() =>
      checkEntry(
        qc,
        entryRow(qc, input, before, accounts),
        recordedTransaction(id, before),
        accounts,
      ),
    );
  });
}

async function deleteEntry(qc: QueryClient, id: string): Promise<SaveResult> {
  const before = shownTransaction(qc, id);
  return saveOp(newOp({ ...stamp(), kind: 'delete', entityId: id, before }), () => {
    if (!before) throw new ApiError(0, 'OFFLINE', OFFLINE_MESSAGE);
    refuse(() => checkEntry(qc, null, recordedTransaction(id, before)));
  });
}

/** `queued` in the result: saved on this device, sent when connected. */
export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: TransactionCreate) => createEntry(qc, input) });
}

export function useUpdateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TransactionUpdate & { id: string }) => updateEntry(qc, input),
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
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => deleteEntry(qc, id) });
}
