/**
 * The Inbox's screen (UX_PLAN U8): drafts as rows, day groups, Ignore reasons. Free of
 * `@mm/parsers` on purpose: the Add/Edit form (main chunk) uses some of it, and the parsers load
 * only with the Inbox (U4.9).
 */
import type {
  IgnoreReason,
  InboxChannel,
  InboxDraft,
  MessageEventIn,
  Transaction,
  TransactionCreate,
} from '@mm/core';
import type { RowTxn } from '@/components/transaction-row';
import { eventTime } from './dates';

/** The draft as the transaction Confirm creates, with the owner's picks. */
export function draftToCreate(d: InboxDraft): TransactionCreate {
  return {
    type: d.type,
    date: d.date,
    accountId: d.accountId!,
    counterAccountId: d.type === 'transfer' ? d.counterAccountId : null,
    amount: d.amount!,
    originalAmount: d.originalAmount,
    originalCurrency: d.originalCurrency,
    categoryId: ['expense', 'income', 'refund'].includes(d.type) ? d.categoryId : null,
    merchant: d.type === 'transfer' ? null : d.merchant,
    note: d.note,
    refNo: d.refNo,
    occurredAt: d.occurredAt,
    utcOffset: d.utcOffset,
    latitude: d.latitude,
    longitude: d.longitude,
    folioId: d.folioId,
    quantity: d.quantity,
  };
}

/**
 * The draft as the ledger row it will become (U8.1): the same fields `draftToCreate` saves, in
 * the account's currency. Only a foreign amount known: the row shows it, marked "est.".
 */
export function rowFromDraft(
  d: InboxDraft,
  accounts: readonly { id: string; currency: string }[],
): RowTxn {
  const account = accounts.find((a) => a.id === d.accountId);
  const isTransfer = d.type === 'transfer';
  return {
    type: d.type,
    date: d.date,
    accountId: d.accountId ?? '',
    counterAccountId: isTransfer ? d.counterAccountId : null,
    currency: account?.currency ?? d.currency,
    amount: d.amount,
    counterAmount: null,
    categoryId: ['expense', 'income', 'refund'].includes(d.type) ? d.categoryId : null,
    merchant: isTransfer ? null : d.merchant,
    note: d.note,
    occurredAt: d.occurredAt,
    utcOffset: d.utcOffset,
    originalAmount: d.originalAmount,
    originalCurrency: d.originalCurrency,
    amountIsEstimate: d.amount === null && d.originalAmount !== null,
    instrumentId: null,
    folioId: d.folioId,
    quantity: d.quantity,
    labels: [],
    source: 'sms',
  };
}

/** Items by their draft's date, in the order given (the Inbox's is newest first). */
export function groupByDay<T extends { draft: { date: string } }>(
  items: readonly T[],
): { date: string; items: T[] }[] {
  const groups: { date: string; items: T[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last?.date === item.draft.date) last.items.push(item);
    else {
      const same = groups.find((g) => g.date === item.draft.date);
      if (same) same.items.push(item);
      else groups.push({ date: item.draft.date, items: [item] });
    }
  }
  return groups;
}

/** The Ignore menu (U8.4, U2's `ignore_reason`). */
export const IGNORE_REASON_LABEL: Record<IgnoreReason, string> = {
  not_transaction: 'Not a transaction',
  duplicate: 'Duplicate',
  not_mine: 'Not mine',
  other: 'Other',
};

/** An Ignore's event: the item's proposal, with the reason the owner chose (or none). */
export function ignoreEvent(
  event: MessageEventIn,
  reason: IgnoreReason | null = null,
): MessageEventIn {
  return { ...event, ignoreReason: reason };
}

/** Undo of an Ignore: the same messages and grouping, proposing nothing. */
export function undoEvent(event: MessageEventIn): MessageEventIn {
  return { ...event, proposal: null, editorOpened: false, ignoreReason: null };
}

/** How a message reached the Inbox ("Last message 13:05 · iPhone Shortcut"). */
export const CHANNEL_LABEL: Record<InboxChannel, string> = {
  paste: 'Pasted',
  shortcut: 'iPhone Shortcut',
  mac: 'Mac sweep',
};

/** The one field a card can fix in place (U8.2), else null: the form is needed. */
export type QuickFix = 'category' | 'account' | 'counterAccount';

export function quickFixFor(missing: readonly string[]): QuickFix | null {
  if (missing.length !== 1) return null;
  const [only] = missing;
  return only === 'category' || only === 'account' || only === 'counterAccount' ? only : null;
}

/** What merging adds to the existing transaction: only gaps are filled (POST /inbox/merge). */
export function mergeAdds(
  draft: InboxDraft,
  target: Pick<Transaction, 'occurredAt' | 'latitude'>,
): string {
  const time =
    target.occurredAt === null && draft.occurredAt
      ? eventTime(draft.occurredAt, draft.utcOffset)
      : null;
  const place = target.latitude === null && draft.latitude !== null && draft.longitude !== null;
  if (time && place) return `Adds the time (${time}) and where it happened.`;
  if (time) return `Adds the time (${time}).`;
  if (place) return 'Adds where it happened.';
  return 'Links the message to it; nothing on it changes.';
}

/**
 * The Mac's selected item (U8.7), as an index into the list shown: the item in `?item=`, else
 * the one now at the position last selected (the next one, once the selected item was confirmed
 * or ignored), else the first; -1 for an empty list.
 */
export function selectedIndex(
  keys: readonly string[],
  wanted: string | null,
  lastIndex: number,
): number {
  if (keys.length === 0) return -1;
  const found = wanted === null ? -1 : keys.indexOf(wanted);
  if (found >= 0) return found;
  return Math.min(Math.max(lastIndex, 0), keys.length - 1);
}

/** The key `step` places from `key` (j/k), stopping at the ends. */
export function stepKey(keys: readonly string[], key: string | null, step: 1 | -1): string | null {
  if (keys.length === 0) return null;
  const at = key === null ? -1 : keys.indexOf(key);
  if (at < 0) return keys[0]!;
  return keys[Math.min(Math.max(at + step, 0), keys.length - 1)]!;
}

/** The item to select once `key` leaves the list (confirmed, ignored): the next, else the previous. */
export function keyAfter(keys: readonly string[], key: string): string | null {
  const at = keys.indexOf(key);
  if (at < 0) return null;
  return keys[at + 1] ?? keys[at - 1] ?? null;
}
