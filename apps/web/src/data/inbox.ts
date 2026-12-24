/**
 * The Inbox (SPEC §6.7, Phase 9b). The API stores messages and decisions; this module reads them
 * and builds the items in the browser with `@mm/parsers` (R19: no parsing in the Worker).
 */
import {
  newId,
  newOp,
  overlayMessages,
  type InboxConfirmMany,
  type InboxConfirmManyResult,
  type InboxMessageIn,
  type InboxPostResult,
  type InboxResponse,
  type MessageEventIn,
  type RawMessage,
  type Transaction,
  type TransactionCreate,
} from '@mm/core';
import type * as ParsersModule from '@mm/parsers';
import type { InboxView } from '@mm/parsers';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAccounts } from './accounts';
import { request } from './api';
import { useCategories } from './categories';
import { useInstruments } from './instruments';
import { keys } from './keys';
import { withData } from './offline';
import { saveOp, useOutboxOps } from './outbox';
import { newEntry, stamp, useInvalidateLedger } from './transactions';

/** The Inbox, without the messages that a waiting Confirm or Ignore on this device decided. */
export function useInbox(): UseQueryResult<InboxResponse> {
  const ops = useOutboxOps();
  const query = useQuery({
    queryKey: keys.inbox,
    queryFn: () => request<InboxResponse>('GET', '/inbox'),
  });
  const { data, dataUpdatedAt } = query;
  const shown = useMemo(() => {
    const messages = data && overlayMessages(data.messages, ops, dataUpdatedAt);
    return messages === data?.messages ? data : { ...data!, messages: messages! };
  }, [data, dataUpdatedAt, ops]);
  return withData(query, shown);
}

/** The messages of a waiting entry (the sync sheet), as far as this device still has them. */
export function useMessages(): (ids: readonly string[]) => RawMessage[] {
  const all = useInbox().data?.messages;
  return (ids) => all?.filter((m) => ids.includes(m.id)) ?? [];
}

// The parsers load on demand, after the first screen (UX_PLAN U4.9): they're a large part of
// the bundle and only the Inbox and its badge need them. A module store rather than a query,
// so the persisted query cache never tries to save a module.
type Parsers = typeof ParsersModule;
let parsers: Parsers | null = null;
let parsersLoading: Promise<Parsers> | null = null;
const parserListeners = new Set<() => void>();

export function loadParsers(): Promise<Parsers> {
  parsersLoading ??= import('@mm/parsers').then((m) => {
    parsers = m;
    for (const l of parserListeners) l();
    return m;
  });
  return parsersLoading;
}

function useParsers(): Parsers | null {
  const loaded = useSyncExternalStore(
    (listener) => {
      parserListeners.add(listener);
      return () => parserListeners.delete(listener);
    },
    () => parsers,
  );
  useEffect(() => {
    void loadParsers();
  }, []);
  return loaded;
}

/** The inbox as items, rebuilt whenever messages, accounts, categories or folios change. */
export function useInboxItems(): {
  view: InboxView | undefined;
  /** The newest message received, for "All caught up" (v0.38). */
  latest: InboxResponse['latest'];
  isLoading: boolean;
  error: unknown;
  /** Load again what failed (the error's Retry). */
  retry: () => void;
} {
  const inbox = useInbox();
  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const p = useParsers();
  const view = useMemo(() => {
    if (!p || !inbox.data || !accounts.data || !categories.data) return undefined;
    return p.buildInbox({
      messages: inbox.data.messages,
      accounts: accounts.data,
      categories: categories.data,
      payeeCategories: inbox.data.payeeCategories,
      folios: (instruments.data ?? []).flatMap((i) =>
        i.archivedAt
          ? []
          : i.folios.map((f) => ({ id: f.id, folioNumber: f.folioNumber, name: i.name })),
      ),
    });
  }, [p, inbox.data, accounts.data, categories.data, instruments.data]);
  return {
    view,
    latest: inbox.data?.latest ?? null,
    isLoading: !p || inbox.isLoading || accounts.isLoading || categories.isLoading,
    error: inbox.error ?? accounts.error ?? categories.error,
    retry: () => {
      for (const q of [inbox, accounts, categories]) if (q.error) void q.refetch();
    },
  };
}

/** How many items and other messages wait: the tab's badge. */
export function useInboxCount(): number {
  const { view } = useInboxItems();
  if (!view) return 0;
  return view.items.filter((i) => i.messageIds.length > 0).length + view.others.length;
}

function useInvalidateInbox() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.inbox });
}

export function usePasteMessages() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (messages: InboxMessageIn[]) =>
      request<InboxPostResult>('POST', '/inbox', { body: { messages } }),
    onSuccess: invalidate,
  });
}

/**
 * Confirm through the outbox (Phase 13e): `queued` in the result means it waits on this device.
 * Each Confirm is a new transaction id: after Undo the server would answer the old one with the
 * deleted transaction.
 */
export function useConfirmInbox() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      messageIds: string[];
      transaction: TransactionCreate;
      /** For the decision log (U2). */
      event?: MessageEventIn;
    }) => {
      const id = newId();
      const { input: entry, row, check } = newEntry(qc, {
        ...input.transaction,
        id,
        source: 'sms',
      });
      const { messageIds } = input;
      const { source } = input.transaction;
      const body = { ...input, transaction: { ...entry, source } };
      return saveOp(
        newOp({ ...stamp(), kind: 'confirm', entityId: id, body, row, messageIds }),
        check,
      );
    },
  });
}

/** Confirm all ready (v0.38): up to 25 items, all or nothing. */
export function useConfirmManyInbox() {
  const invalidate = useInvalidateInbox();
  const ledger = useInvalidateLedger();
  return useMutation({
    mutationFn: (input: InboxConfirmMany) =>
      request<InboxConfirmManyResult>('POST', '/inbox/confirm-many', { body: input }),
    onSuccess: () => Promise.all([invalidate(), ledger()]),
  });
}

/**
 * Undo of Confirm (v0.38): deletes exactly these transactions and returns their messages to the
 * Inbox. The server refuses one edited since, or in a locked month.
 */
export function useUnconfirmInbox() {
  const invalidate = useInvalidateInbox();
  const ledger = useInvalidateLedger();
  return useMutation({
    mutationFn: (transactionIds: string[]) =>
      request<{ unconfirmed: number }>('POST', '/inbox/unconfirm', { body: { transactionIds } }),
    onSuccess: () => Promise.all([invalidate(), ledger()]),
  });
}

export function useMergeInbox() {
  const invalidate = useInvalidateInbox();
  const ledger = useInvalidateLedger();
  return useMutation({
    mutationFn: (input: {
      messageIds: string[];
      transactionId: string;
      occurredAt?: string | null;
      utcOffset?: number | null;
      latitude?: number | null;
      longitude?: number | null;
      event?: MessageEventIn;
    }) => request<Transaction>('POST', '/inbox/merge', { body: input }),
    onSuccess: () => Promise.all([invalidate(), ledger()]),
  });
}

/** Ignore through the outbox, as Confirm. */
export function useIgnoreInbox() {
  return useMutation({
    mutationFn: (input: { messageIds: string[]; event?: MessageEventIn }) => {
      const { messageIds } = input;
      const entityId = messageIds[0]!;
      return saveOp(newOp({ ...stamp(), kind: 'ignore', entityId, body: input, messageIds }));
    },
  });
}

export function useRestoreInbox() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (input: { messageIds: string[]; event?: MessageEventIn }) =>
      request<{ restored: number }>('POST', '/inbox/restore', { body: input }),
    onSuccess: invalidate,
  });
}
