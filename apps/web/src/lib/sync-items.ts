/** The sync sheet's list: one item per transaction, from the outbox's operations (Phase 13d). */
import { isGone, isUnreadable, needsAttention, type OutboxOp, type Transaction } from '@mm/core';

export interface SyncItem {
  /** The transaction's id. */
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
    const gone = ops.some(isGone);
    return {
      id,
      row: last.row ?? last.before,
      kind: isDelete ? 'delete' : first.kind,
      refused: ops.find(needsAttention) ?? null,
      // Keeping a transaction only drops its delete, not the entry before it.
      discard: isDelete ? last : first,
      canEdit: !isDelete && !gone && last.row !== null && !ops.some(isUnreadable),
      gone,
    };
  });
}

/** The question Discard asks; `name` is "₹420 · Groceries". */
export function discardQuestion({ discard: op, gone }: SyncItem, name: string) {
  const adds = op.kind === 'create' || op.kind === 'confirm';
  return {
    title: `Discard ${name}?`,
    description: isUnreadable(op)
      ? 'It was made by another version of the app and was never sent.'
      : gone
        ? 'It was deleted on another device and stays deleted.'
        : !adds
          ? 'Only your change is dropped. The transaction stays as it was.'
          : op.state === 'rejected' || op.attempts === 0
            ? 'It was never recorded.'
            : 'If the server already has it, it is deleted there too.',
  };
}
