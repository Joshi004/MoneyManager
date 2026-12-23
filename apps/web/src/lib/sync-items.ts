/** The sync sheet's list: one item per transaction, from the outbox's operations (Phase 13d). */
import {
  isGone,
  isHandledElsewhere,
  isUnreadable,
  needsAttention,
  type OutboxOp,
  type RawMessage,
  type Transaction,
} from '@mm/core';

export interface SyncItem {
  /** The transaction's id; an ignore's first message's. */
  id: string;
  /** How it will look, or what a delete removes; null when this version can't read it. */
  row: Transaction | null;
  /** What happens once it is sent. */
  kind: OutboxOp['kind'];
  /** The operation the server refused. */
  refused: OutboxOp | null;
  /** The operation that Discard drops, with those after it. */
  discard: OutboxOp;
  canEdit: boolean;
  /** A refused one can be sent again as it is. */
  canRetry: boolean;
  /** Dropping it loses nothing typed (a delete, an ignore), so it is "Keep" and isn't asked. */
  keeps: boolean;
  /** The messages an ignore is about. */
  messageIds: string[];
  /** Edited here, deleted on another device: it can only be added again. */
  gone: boolean;
}

/** Oldest first. Several operations on one transaction (an entry sent, then edited) are one item. */
export function syncItems(entries: readonly OutboxOp[]): SyncItem[] {
  const byId = new Map<string, OutboxOp[]>();
  for (const op of entries) byId.set(op.entityId, [...(byId.get(op.entityId) ?? []), op]);
  return [...byId].map(([id, ops]) => {
    const first = ops[0]!;
    const last = ops.at(-1)!;
    const isDelete = last.kind === 'delete';
    const isIgnore = first.kind === 'ignore';
    const gone = ops.some(isGone);
    const stuck = gone || ops.some(isUnreadable) || ops.some(isHandledElsewhere);
    return {
      id,
      row: last.row ?? last.before,
      kind: isDelete ? 'delete' : first.kind,
      refused: ops.find(needsAttention) ?? null,
      // Keeping a transaction only drops its delete, not the entry before it.
      discard: isDelete ? last : first,
      canEdit: !isDelete && !stuck && last.row !== null,
      canRetry: !stuck && (isIgnore || last.row !== null || last.before !== null),
      keeps: isDelete || (isIgnore && !stuck),
      messageIds: isIgnore ? first.messageIds : [],
      gone,
    };
  });
}

/** Which messages an ignore is about: "VM-HDFCBK · Get 50% off…", and how many more. */
export function messageText(messages: readonly Pick<RawMessage, 'sender' | 'body'>[]): string {
  const [first, ...more] = messages;
  if (!first) return 'A message';
  const body = first.body.replace(/\s+/g, ' ').trim();
  return [
    first.sender,
    body.length > 90 ? `${body.slice(0, 89).trimEnd()}…` : body,
    more.length > 0 ? `and ${more.length} more` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The question Discard asks; `name` is "₹420 · Groceries". */
export function discardQuestion({ discard: op, gone }: SyncItem, name: string) {
  const confirm = op.kind === 'confirm';
  const adds = op.kind === 'create' || confirm;
  return {
    title: `Discard ${name}?`,
    description: isUnreadable(op)
      ? 'It was made by another version of the app and was never sent.'
      : gone
        ? 'It was deleted on another device and stays deleted.'
        : isHandledElsewhere(op)
          ? 'Its message was confirmed or ignored on another device. That stays as it is.'
          : !adds
            ? 'Only your change is dropped. The transaction stays as it was.'
            : op.state === 'rejected' || op.attempts === 0
              ? `It was never recorded.${confirm ? ' Its message goes back to the Inbox.' : ''}`
              : `If the server already has it, it is deleted there too${confirm ? ', and its message stays out of the Inbox' : ''}.`,
  };
}
