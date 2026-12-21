/**
 * The Inbox (SPEC §6.7, Phase 9b). The API stores messages and decisions; this module reads them
 * and builds the items in the browser with `@mm/parsers` (R19: no parsing in the Worker).
 */
import type {
  InboxMessageIn,
  InboxPostResult,
  InboxResponse,
  MessageEventIn,
  Transaction,
  TransactionCreate,
} from '@mm/core';
import { buildInbox, type InboxView } from '@mm/parsers';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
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

/** The inbox as items, rebuilt whenever messages, accounts, categories or folios change. */
export function useInboxItems(): { view: InboxView | undefined; isLoading: boolean; error: unknown } {
  const inbox = useInbox();
  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const view = useMemo(() => {
    if (!inbox.data || !accounts.data || !categories.data) return undefined;
    return buildInbox({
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
  }, [inbox.data, accounts.data, categories.data, instruments.data]);
  return {
    view,
    isLoading: inbox.isLoading || accounts.isLoading || categories.isLoading,
    error: inbox.error ?? accounts.error ?? categories.error,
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
