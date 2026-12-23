/**
 * The Inbox (SPEC §6.7, Phase 9b). The API stores messages and decisions; this module reads them
 * and builds the items in the browser with `@mm/parsers` (R19: no parsing in the Worker).
 */
import type {
  InboxConfirmMany,
  InboxConfirmManyResult,
  InboxMessageIn,
  InboxPostResult,
  InboxResponse,
  MessageEventIn,
  Transaction,
  TransactionCreate,
} from '@mm/core';
import type * as ParsersModule from '@mm/parsers';
import type { InboxView } from '@mm/parsers';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAccounts } from './accounts';
import { request } from './api';
import { useCategories } from './categories';
import { useInstruments } from './instruments';
import { keys } from './keys';
import { useInvalidateLedger } from './transactions';

export function useInbox() {
  return useQuery({
    queryKey: keys.inbox,
    queryFn: () => request<InboxResponse>('GET', '/inbox'),
  });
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

export function useConfirmInbox() {
  const invalidate = useInvalidateInbox();
  const ledger = useInvalidateLedger();
  return useMutation({
    mutationFn: (input: {
      messageIds: string[];
      transaction: TransactionCreate;
      /** For the decision log (U2). */
      event?: MessageEventIn;
    }) =>
      request<Transaction>('POST', '/inbox/confirm', { body: input }),
    onSuccess: () => Promise.all([invalidate(), ledger()]),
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

export function useIgnoreInbox() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (input: { messageIds: string[]; event?: MessageEventIn }) =>
      request<{ ignored: number }>('POST', '/inbox/ignore', { body: input }),
    onSuccess: invalidate,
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
