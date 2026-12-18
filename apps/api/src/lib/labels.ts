/**
 * Labels on transactions (SPEC §6.2): reading them with transactions, and replacing a
 * transaction's set. Queries avoid long `IN (…)` lists: D1 allows at most 100 bound parameters.
 */
import { newId, nowIso, validationError, type LabelRef } from '@mm/core';
import { and, eq, getTableColumns, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { labels, transactionLabels, transactions, type TransactionRow } from '../db/schema';
import type { Db } from './db';

/** `transactions.id`, table-qualified: Drizzle omits the table name in single-table selects. */
const txnId = sql.raw('"transactions"."id"');

/**
 * A transaction's live labels as a JSON array of `{ id, name }`, sorted by name. A correlated
 * subquery, so a list of up to 1,000 transactions needs no bound parameters for its labels.
 */
const labelsJson = sql<string>`(
  SELECT json_group_array(json(x.item)) FROM (
    SELECT json_object('id', l.id, 'name', l.name) AS item
    FROM ${transactionLabels} tl JOIN ${labels} l ON l.id = tl.label_id
    WHERE tl.transaction_id = ${txnId}
      AND tl.deleted_at IS NULL AND l.deleted_at IS NULL
    ORDER BY lower(l.name)
  ) x
)`;

/** Columns of a transaction plus its labels (decode with `withLabels`). */
export const transactionWithLabels = { ...getTableColumns(transactions), labelsJson };

export type TransactionWithLabels = TransactionRow & { labels: LabelRef[] };

export function withLabels(row: TransactionRow & { labelsJson: string | null }) {
  const { labelsJson: json, ...rest } = row;
  return { ...rest, labels: json ? (JSON.parse(json) as LabelRef[]) : [] };
}

/** Transactions that carry a label (for `GET /api/transactions?label=`). */
export function hasLabel(labelId: string): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${transactionLabels} tl
    WHERE tl.transaction_id = ${txnId} AND tl.label_id = ${labelId}
      AND tl.deleted_at IS NULL
  )`;
}

/** One transaction with its labels, or undefined. */
export async function loadTransaction(
  db: Db,
  id: string,
): Promise<TransactionWithLabels | undefined> {
  const [row] = await db
    .select(transactionWithLabels)
    .from(transactions)
    .where(and(eq(transactions.id, id), isNull(transactions.deletedAt)));
  return row ? withLabels(row) : undefined;
}

/**
 * Replace a transaction's labels with `labelIds` (at most 20, so the `IN` lists stay small).
 * Links are soft-deleted (R15); attaching a label again clears `deleted_at` on its old link.
 * No month-lock check here: callers decide (labels may change in locked months, SPEC v0.9).
 */
export async function setTransactionLabels(
  db: Db,
  transactionId: string,
  labelIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(labelIds)];
  if (ids.length > 0) {
    const found = await db
      .select({ id: labels.id })
      .from(labels)
      .where(and(inArray(labels.id, ids), isNull(labels.deletedAt)));
    if (found.length !== ids.length) throw validationError('Unknown label', 'labelIds');
  }
  const now = nowIso();
  const detach = db
    .update(transactionLabels)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(transactionLabels.transactionId, transactionId),
        isNull(transactionLabels.deletedAt),
        ids.length > 0 ? notInArray(transactionLabels.labelId, ids) : undefined,
      ),
    );
  const attach = ids.map((labelId) =>
    db
      .insert(transactionLabels)
      .values({ id: newId(), transactionId, labelId, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [transactionLabels.transactionId, transactionLabels.labelId],
        set: { deletedAt: null, updatedAt: now },
      }),
  );
  await db.batch([detach, ...attach]);
}
