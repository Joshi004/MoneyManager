/**
 * The outbox (SPEC §7.4, v0.53; Phase 13c; DESIGN §12): every entry is written to IndexedDB
 * before it is sent, and stays there until the server's answer is on the device. The rules
 * (folding, order, backoff, overlay) are core's (`outbox.ts`); here are the storage, the
 * requests, the runner and its triggers.
 *
 * - `saveOp` is the one way to save an entry, online too. Online it is sent at once ("direct"):
 *   a refusal goes to the form and the entry isn't kept, as without an outbox.
 * - `flushOutbox` sends what waits, in order, one tab at a time (Web Locks).
 * - The hooks lay `useOutboxOps()` over the cached answers.
 */
import {
  addAgain,
  classifyAnswer,
  discardOp,
  dropSent,
  endsRun,
  foldOp,
  followOwed,
  isGone,
  isHandledElsewhere,
  needsAttention,
  neverAttempted,
  newId,
  nextDueAt,
  nextOp,
  nowIso,
  possibleDuplicates,
  readOps,
  retryOp,
  settleOp,
  startAttempt,
  type Account,
  type OutboxAnswer,
  type OutboxOp,
} from '@mm/core';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { createStore, get, update } from 'idb-keyval';
import { useMemo, useSyncExternalStore } from 'react';
import { ApiError, OFFLINE_MESSAGE, request } from './api';
import { keys } from './keys';
import { heldWindow, ledgerFetchedAt, warmOffline } from './offline';
import { isSessionExpired } from './session';

/** Its own database, so clearing or replacing the query cache never touches an unsent entry. */
const store = createStore('money-manager-outbox', 'ops');
const KEY = 'ops';
/** A save waits this long for the server before it is left to the runner. */
const SEND_TIMEOUT_MS = 10_000;
const WARM_DELAY_MS = 3_000;
/** An app that stayed open this long is treated as opened again: the window is refreshed. */
const RESUME_MS = 12 * 60 * 60_000;

const NONE: OutboxOp[] = [];
/** The operations as stored. */
let ops = NONE;
/** Those the screens know of. */
let shown = NONE;
/**
 * Being sent straight from a form, or sent and already refetched: not shown, so saving online
 * looks the same as without an outbox.
 */
const direct = new Set<string>();
let sending = false;
let client: QueryClient | undefined;
let channel: BroadcastChannel | undefined;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let warmTimer: ReturnType<typeof setTimeout> | undefined;
/** The last change of the ledger this tab knows of. */
let changedAt = 0;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const isUnsent = (op: OutboxOp) => op.state !== 'sent';
const adds = (op: OutboxOp) => op.kind === 'create' || op.kind === 'confirm';
const isVisible = () => document.visibilityState !== 'hidden';
/** Whether a request can be answered now. */
const canSend = () => navigator.onLine !== false && !isSessionExpired();

// ---------- Storage ----------

/** Returns whether what the screens see changed. */
function publish(next: OutboxOp[]): boolean {
  ops = next;
  schedule();
  const visible = next.filter((op) => !direct.has(op.opId));
  if (visible.length === shown.length && visible.every((op, i) => op === shown[i])) return false;
  shown = visible.length > 0 ? visible : NONE;
  notify();
  return true;
}

/** Read and write in one IndexedDB transaction, so two tabs can't overwrite each other. */
async function change(edit: (current: OutboxOp[]) => OutboxOp[]): Promise<void> {
  let next = ops;
  await update<unknown>(KEY, (stored) => (next = edit(readOps(stored))), store);
  if (publish(next)) channel?.postMessage(null);
}

/** For the outcome of a request: when it can't be stored, this tab still knows it. */
const changeOrRemember = (edit: (current: OutboxOp[]) => OutboxOp[]) =>
  change(edit).catch(() => void publish(edit(ops)));

async function reload(): Promise<void> {
  publish(readOps(await get(KEY, store)));
}

/** Show a direct operation again: it waits, or the refetch after it failed. */
function reveal(opIds: readonly string[]): void {
  opIds.forEach((id) => direct.delete(id));
  if (publish(ops)) channel?.postMessage(null);
}

let asked = false;
/** Unsent entries can't be rebuilt from the server: ask the browser not to evict them. */
function askToKeep(): void {
  if (asked) return;
  asked = true;
  void navigator.storage?.persist?.().catch(() => {});
}

// ---------- Requests ----------

const LEDGER_KEYS = [
  ['transactions'],
  ['spending'],
  ['reports'],
  keys.accounts,
  // An open month's tally is computed from its transactions.
  ['months'],
  // An investment or redemption moves a holding.
  keys.instruments,
  keys.portfolio,
] as const;

/** Any transaction change can move balances, summaries and lists. */
export function invalidateLedger(qc: QueryClient): Promise<unknown> {
  return Promise.all(LEDGER_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/** Statement reviews live under the transactions key but always load themselves. */
const isLedger = ({ queryKey: [area, kind] }: { queryKey: QueryKey }) =>
  kind !== 'statement' && (area === 'inbox' || LEDGER_KEYS.some(([key]) => key === area));

/** What some operations change: the ledger (not an ignore), and the Inbox for its messages. */
const keysOf = (list: readonly OutboxOp[]): QueryKey[] => [
  ...(list.some((op) => op.kind !== 'ignore') ? LEDGER_KEYS : []),
  ...(list.some((op) => op.messageIds.length > 0) ? [keys.inbox] : []),
];

/** An answer still on its way may be from before the entry: don't let it look newer. */
function cancelStale({ kind }: OutboxOp): void {
  const filter = kind === 'ignore' ? { queryKey: keys.inbox } : { predicate: isLedger };
  void client?.cancelQueries(filter);
}

async function refetchAfter(done: readonly OutboxOp[]): Promise<void> {
  await Promise.all(keysOf(done).map((queryKey) => client?.invalidateQueries({ queryKey })));
}

function requestFor({ kind, entityId, body }: OutboxOp): Promise<unknown> {
  const options = { body, timeoutMs: SEND_TIMEOUT_MS };
  switch (kind) {
    case 'create':
      return request('POST', '/transactions', options);
    case 'update':
      return request('PATCH', `/transactions/${entityId}`, options);
    case 'delete':
      return request('DELETE', `/transactions/${entityId}`, { timeoutMs: SEND_TIMEOUT_MS });
    case 'confirm':
      return request('POST', '/inbox/confirm', options);
    case 'ignore':
      return request('POST', '/inbox/ignore', options);
  }
}

async function send(op: OutboxOp): Promise<{ answer: OutboxAnswer; error?: unknown }> {
  try {
    await requestFor(op);
    cancelStale(op);
    return { answer: { status: 200 } };
  } catch (error) {
    const answer = error instanceof ApiError ? error : { status: 0 };
    if (classifyAnswer(op.kind, answer) === 'sent') cancelStale(op);
    return { answer, error };
  }
}

/** Save the answer with the operation as it is stored now. */
const settle = (op: OutboxOp, answer: OutboxAnswer) =>
  changeOrRemember((current) =>
    current.map((o) => (o.opId === op.opId ? settleOp(o, answer, Date.now()) : o)),
  );

// ---------- Saving ----------

export interface SaveResult {
  /** The transaction's id (for `ignore`, the first message's). */
  id: string;
  /** Saved on this device only: sent when connected. False once the server has it. */
  queued: boolean;
}

const NOT_STORED = "This device couldn't store the entry";

/**
 * Save an operation (see `newOp`): stored first, then sent at once when nothing stands in the
 * way, else by the runner. `check` runs when it can't be sent at once and throws what the form
 * should show. Throws the server's refusal of a direct send, as a plain request would.
 */
export async function saveOp(op: OutboxOp, check?: () => void): Promise<SaveResult> {
  const id = op.entityId;
  const own = (list: readonly OutboxOp[]) => list.filter((o) => o.entityId === id && isUnsent(o));
  const online = canSend();
  if (!online) check?.();

  let started: OutboxOp | undefined;
  let isNew = true;
  let left = 0;
  try {
    await change((current) => {
      isNew = own(current).length === 0;
      const next = foldOp(current, op);
      const [first, ...later] = own(next);
      left = first ? 1 : 0;
      if (!online || !first || later.length > 0 || !neverAttempted(first)) return next;
      const attempt = (started = startAttempt(first, Date.now()));
      if (isNew) direct.add(attempt.opId);
      return next.map((o) => (o === first ? attempt : o));
    });
  } catch {
    return sendUnstored(op);
  }
  askToKeep();
  // An entry that was never sent, deleted again: nothing is left to send.
  if (left === 0) return { id, queued: false };
  if (!started) {
    void flushOutbox({ force: true });
    return { id, queued: true };
  }

  const { answer, error } = await send(started);
  const { opId, kind } = started;
  const outcome = classifyAnswer(kind, answer);
  if (outcome === 'rejected' && isNew) {
    // The form keeps the entry and shows why.
    await changeOrRemember((current) => current.filter((o) => o.opId !== opId));
    // Its messages were handled on another device: the Inbox on screen is out of date.
    if (answer.field === 'messageIds') void refetchAfter([started]);
    throw error;
  }
  if (outcome !== 'sent') direct.delete(opId);
  await settle(started, answer);
  if (outcome === 'rejected') throw error;
  if (outcome !== 'sent') return { id, queued: true };
  await refetchAfter([started]);
  // The ledger didn't change, so nothing else comes to drop it.
  if (kind === 'ignore') void dropContained();
  const acked = ops.find((o) => o.opId === opId)?.ackedAt ?? 0;
  // The refetch failed (the connection went): the entry shows from here until one succeeds.
  if (client && !refetchedSince(client, [started], acked)) reveal([opId]);
  return { id, queued: false };
}

/** IndexedDB failed: only the server can take the entry now, else it stays in the form. */
async function sendUnstored(op: OutboxOp): Promise<SaveResult> {
  if (!canSend()) throw new ApiError(0, 'OFFLINE', NOT_STORED);
  const { answer, error } = await send(op);
  const outcome = classifyAnswer(op.kind, answer);
  if (outcome === 'rejected' || outcome === 'login') throw error;
  if (outcome === 'unknown') {
    throw new ApiError(answer.status, 'NETWORK', `${NOT_STORED}, and the server didn't answer`);
  }
  await refetchAfter([op]);
  return { id: op.entityId, queued: false };
}

/** Whether every answer on screen that these operations change is newer than `at`. */
const refetchedSince = (qc: QueryClient, done: readonly OutboxOp[], at: number) =>
  keysOf(done).every((queryKey) =>
    qc
      .getQueryCache()
      .findAll({ queryKey, type: 'active' })
      .every((q) => q.state.data === undefined || q.state.dataUpdatedAt > at),
  );

// ---------- The runner ----------

/** After a run that sent something, once the ledger is refetched. */
export interface OutboxSynced {
  /** How many entries were sent. */
  count: number;
  /** Ids of new entries that another transaction may already record. */
  duplicates: string[];
}
const syncedListeners = new Set<(result: OutboxSynced) => void>();

/** Call `listener` after each run that sent something. Returns how to stop. */
export function onOutboxSynced(listener: (result: OutboxSynced) => void): () => void {
  syncedListeners.add(listener);
  return () => void syncedListeners.delete(listener);
}

function setSending(value: boolean) {
  sending = value;
  notify();
}

/**
 * Send what is due, oldest first; `force` ignores the backoff. Adds to `sent` what the server has,
 * and to `stale` the confirms whose messages another device handled.
 */
async function run(force: boolean, sent: OutboxOp[], stale: OutboxOp[]): Promise<void> {
  const tried = new Set<string>();
  while (canSend()) {
    let started: OutboxOp | undefined;
    const pick = (list: readonly OutboxOp[]) => nextOp(list, Date.now(), { force, tried });
    if (!pick(ops)) return;
    // The attempt is stored before the request: if it can't be, nothing is sent.
    await change((current) => {
      const next = pick(current);
      if (!next) return current;
      const attempt = (started = startAttempt(next, Date.now()));
      return current.map((o) => (o === next ? attempt : o));
    });
    if (!started) return;
    tried.add(started.opId);
    const { answer } = await send(started);
    await settle(started, answer);
    if (classifyAnswer(started.kind, answer) === 'sent') sent.push(started);
    else if (isHandledElsewhere(settleOp(started, answer, 0))) stale.push(started);
    if (endsRun(answer)) return;
  }
}

/** Send what waits. One runner per device: a second call or tab returns at once. */
export async function flushOutbox({ force = false } = {}): Promise<void> {
  if (!canSend() || !nextOp(ops, Date.now(), { force })) return schedule();
  const sent: OutboxOp[] = [];
  const stale: OutboxOp[] = [];
  const guarded = async (free: boolean) => {
    if (!free) return;
    setSending(true);
    try {
      await run(force, sent, stale);
    } catch {
      // IndexedDB failed: what waits stays as it is.
    } finally {
      setSending(false);
    }
  };
  if (navigator.locks) {
    await navigator.locks.request('mm-outbox', { ifAvailable: true }, (lock) =>
      guarded(lock !== null),
    );
  } else await guarded(!sending);
  schedule();
  if (sent.length > 0) await afterRun(sent, stale);
  else if (stale.length > 0) await refetchAfter(stale);
}

async function afterRun(sent: readonly OutboxOp[], stale: readonly OutboxOp[]): Promise<void> {
  // The server answers again: also load what failed on screen while it didn't.
  void client?.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
  await refetchAfter([...sent, ...stale]);
  await warm();
  const ids = new Set(sent.map((op) => op.entityId));
  const others = (client && heldWindow(client)?.data.rows)?.filter((t) => !ids.has(t.id)) ?? [];
  const duplicates = sent
    .filter((op) => adds(op) && op.row && possibleDuplicates(op.row, others).length > 0)
    .map((op) => op.entityId);
  syncedListeners.forEach((listener) => listener({ count: ids.size, duplicates }));
}

/** Look again when the next operation is due; nothing runs in the background or offline. */
function schedule(): void {
  clearTimeout(flushTimer);
  const due = nextDueAt(ops);
  if (!client || due === null || !canSend() || !isVisible()) return;
  const wait = Math.min(Math.max(due - Date.now(), 1_000), 300_000);
  flushTimer = setTimeout(() => void flushOutbox(), wait);
}

// ---------- What the owner does with a waiting or rejected entry ----------

async function changeAndSend(edit: (current: OutboxOp[]) => OutboxOp[]): Promise<void> {
  await change(edit);
  await flushOutbox({ force: true });
}

/** Send a rejected operation again (e.g. after unlocking its month). */
export const retryEntry = (opId: string) =>
  changeAndSend((current) => current.map((op) => (op.opId === opId ? retryOp(op) : op)));

/** Drop an operation; an entry the server may already have is deleted there too. */
export const discardEntry = (opId: string) =>
  changeAndSend((current) => discardOp(current, opId, { opId: newId(), createdAt: nowIso() }));

/**
 * Undo of a confirm or ignore, by its `SaveResult.id`: true when it never left this device, so it
 * is only dropped; false when the server has it and must take it back. One whose answer was lost
 * is sent again first, to know which; without an answer this throws and the entry stays.
 */
export async function withdrawEntry(id: string): Promise<boolean> {
  const own = (list: readonly OutboxOp[]) => list.find((op) => op.entityId === id && isUnsent(op));
  const onlyHere = (op: OutboxOp | undefined): op is OutboxOp =>
    op !== undefined && op.messageIds.length > 0 && (neverAttempted(op) || op.state === 'rejected');
  if (own(ops) && !onlyHere(own(ops))) await flushOutbox({ force: true });
  let dropped = false;
  await change((current) => {
    const op = own(current);
    dropped = onlyHere(op);
    return onlyHere(op)
      ? discardOp(current, op.opId, { opId: newId(), createdAt: nowIso() })
      : current;
  });
  if (!dropped && own(ops)?.messageIds.length) throw new ApiError(0, 'OFFLINE', OFFLINE_MESSAGE);
  return dropped;
}

/** Record an edited transaction that was deleted on another device again, as a new one. */
export const addAsNew = (opId: string) =>
  changeAndSend((current) =>
    current.map((op) => {
      const { row } = op;
      if (op.opId !== opId || !isGone(op) || !row) return op;
      const ids = { opId: newId(), id: newId(), partId: newId(), createdAt: nowIso() };
      return addAgain({ ...op, row }, ids);
    }),
  );

// ---------- The offline copy, and starting ----------

/** Refresh the offline copy, then drop the sent operations it contains. */
async function warm(): Promise<void> {
  clearTimeout(warmTimer);
  if (!client || !canSend() || !isVisible()) return;
  const ledger = ops.filter((op) => op.kind !== 'ignore');
  await warmOffline(client, Math.max(changedAt, ...ledger.map((op) => op.ackedAt ?? 0)));
  await dropContained();
}

/**
 * Drop the sent operations that the data on this device contains. What still waits for a new Owed
 * balance uses the one the server had under that name.
 */
async function dropContained(): Promise<void> {
  if (!client) return;
  const fetchedAt = ledgerFetchedAt(client);
  const inboxAt = client.getQueryState(keys.inbox)?.dataUpdatedAt ?? 0;
  const accounts = client.getQueryData<Account[]>(keys.accounts) ?? [];
  const edit = (current: OutboxOp[]) =>
    followOwed(dropSent(current, fetchedAt, inboxAt), accounts);
  const next = edit(ops);
  if (next.length === ops.length && next.every((op, i) => op === ops[i])) return;
  // If it can't be stored now, the next time does it.
  await change(edit).catch(() => {});
}

function warmSoon(): void {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => void warm(), WARM_DELAY_MS);
}

/** The connection or the app came back. */
async function wake(): Promise<void> {
  await reload().catch(() => {});
  await flushOutbox({ force: true });
  const at = client ? (heldWindow(client)?.dataUpdatedAt ?? 0) : 0;
  const hasSent = ops.some((op) => !isUnsent(op));
  if (hasSent || at <= changedAt || Date.now() - at > RESUME_MS) warmSoon();
}

/** Another tab changed the outbox. */
async function onOtherTab(): Promise<void> {
  const before = ops;
  await reload().catch(() => {});
  const known = new Set(before.filter((op) => !isUnsent(op)).map((op) => op.opId));
  const sent = ops.filter((op) => !isUnsent(op) && !known.has(op.opId));
  // What it sent is new here too; a hidden tab fetches it when it is shown.
  const refetchType = isVisible() ? 'active' : 'none';
  for (const queryKey of keysOf(sent)) void client?.invalidateQueries({ queryKey, refetchType });
}

/** Read the outbox and start the runner. Call once, before the first render. */
export function startOutbox(qc: QueryClient): void {
  client = qc;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('mm-outbox');
    channel.onmessage = () => void onOtherTab();
  }
  window.addEventListener('online', () => void wake());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void wake();
  });
  window.addEventListener('offline', () =>
    // The cached answers not refetched yet lack what was just sent.
    reveal(ops.filter((op) => !isUnsent(op)).map((op) => op.opId)),
  );
  document.addEventListener('visibilitychange', () => {
    if (isVisible()) void wake();
  });
  void reload()
    .catch(() => {})
    .then(() => flushOutbox({ force: true }));
}

/**
 * Keep the offline copy current: now, and after each change of the ledger, whoever made it.
 * Call once the cache is restored and marked stale.
 */
export function keepOfflineCopy(qc: QueryClient): void {
  qc.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'invalidate') return;
    if (event.query.queryKey[0] !== 'transactions') return;
    changedAt = Date.now();
    // A copy being fetched right now may be from before the change.
    void qc.cancelQueries({ type: 'inactive', predicate: isLedger });
    warmSoon();
  });
  warmSoon();
}

// ---------- Hooks ----------

/** The operations outside React (a mutation's `before`). */
export const currentOps = (): readonly OutboxOp[] => ops;

/** Every operation to lay over the cached answers, just sent ones included. */
export function useOutboxOps(): OutboxOp[] {
  return useSyncExternalStore(subscribe, () => shown);
}

export interface OutboxStatus {
  /** Not on the server yet, oldest first: waiting and rejected. */
  entries: OutboxOp[];
  /** How many transactions and messages they are about. */
  count: number;
  /** Rejected, or refused by server errors again and again. */
  attention: OutboxOp[];
  /** The runner is sending now. */
  sending: boolean;
}

/** What waits on this device, for the banner and the sync sheet. */
export function useOutboxStatus(): OutboxStatus {
  const all = useOutboxOps();
  const isSending = useSyncExternalStore(subscribe, () => sending);
  return useMemo(() => {
    const entries = all.filter(isUnsent);
    return {
      entries,
      count: new Set(entries.map((op) => op.entityId)).size,
      attention: entries.filter(needsAttention),
      sending: isSending,
    };
  }, [all, isSending]);
}

/** Whether a transaction waits on this device ("Waiting to sync") or was refused ("Not recorded"). */
export function useEntryState(id: string): 'waiting' | 'rejected' | null {
  return useSyncExternalStore(subscribe, () => {
    const own = shown.filter((op) => op.entityId === id && isUnsent(op));
    if (own.length === 0) return null;
    return own.some((op) => op.state === 'rejected') ? 'rejected' : 'waiting';
  });
}
