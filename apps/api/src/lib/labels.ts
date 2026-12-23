/**
 * Labels on transactions (SPEC §6.2): reading them with transactions, and replacing a
 * transaction's set. Queries avoid long `IN (…)` lists: D1 allows at most 100 bound parameters.
 */
import { newId, nowIso, validationError, type LabelRef } from '@mm/core';
import type { BatchItem } from 'drizzle-orm/batch';
import { and, eq, getTableColumns, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import { labels, trades, transactionLabels, transactions, type TransactionRow } from '../db/schema';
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

/** An investment's or redemption's live trade as JSON (SPEC §6.6, v0.12); null for others. */
const tradeJson = sql<string | null>`(
  SELECT json_object('folioId', tr.folio_id, 'quantity', tr.quantity, 'charges', tr.charges)
  FROM ${trades} tr
  WHERE tr.transaction_id = ${txnId} AND tr.deleted_at IS NULL
  LIMIT 1
)`;

/** Columns of a transaction plus its labels and trade (decode with `withLabels`). */
export const transactionWithLabels = { ...getTableColumns(transactions), labelsJson, tradeJson };

interface TradeFields {
  folioId: string | null;
  quantity: number | null;
  charges: number | null;
}

export type TransactionWithLabels = TransactionRow & TradeFields & { labels: LabelRef[] };

export function withLabels(
  row: TransactionRow & { labelsJson: string | null; tradeJson: string | null },
): TransactionWithLabels {
  const { labelsJson: json, tradeJson: trade, ...rest } = row;
  const fields: TradeFields = trade
    ? (JSON.parse(trade) as TradeFields)
    : { folioId: null, quantity: null, charges: null };
  return { ...rest, ...fields, labels: json ? (JSON.parse(json) as LabelRef[]) : [] };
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
 * The stored row for an id the client chose, deleted or not: a create sent again answers with it
 * and writes nothing (SPEC v0.53). Undefined when the id is new, or when none was given.
 */
export async function recordedTransaction(
  db: Db,
  id: string | undefined,
): Promise<TransactionWithLabels | undefined> {
  if (!id) return undefined;
  const [row] = await db
    .select(transactionWithLabels)
    .from(transactions)
    .where(eq(transactions.id, id));
  return row ? withLabels(row) : undefined;
}

/**
 * The statements that replace a transaction's labels with `labelIds` (at most 20, so the `IN`
 * lists stay small), for the batch that writes the transaction, after its insert. The labels are
 * checked first: an unknown one throws before anything is written. `known` are the live labels'
 * ids when a batch has loaded them already.
 * Links are soft-deleted (R15); attaching a label again clears `deleted_at` on its old link.
 * No month-lock check here: callers decide (labels may change in locked months, SPEC v0.9).
 */
export async function labelStatements(
  db: Db,
  transactionId: string,
  labelIds: readonly string[],
  now: string,
  known?: ReadonlySet<string>,
): Promise<[BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]> {
  const ids = [...new Set(labelIds)];
  if (known) {
    if (ids.some((id) => !known.has(id))) throw validationError('Unknown label', 'labelIds');
  } else if (ids.length > 0) {
    const found = await db
      .select({ id: labels.id })
      .from(labels)
      .where(and(inArray(labels.id, ids), isNull(labels.deletedAt)));
    if (found.length !== ids.length) throw validationError('Unknown label', 'labelIds');
  }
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
  return [detach, ...attach];
}

/** Replace a transaction's labels on their own (`PUT …/labels`). */
export async function setTransactionLabels(
  db: Db,
  transactionId: string,
  labelIds: readonly string[],
): Promise<void> {
  await db.batch(await labelStatements(db, transactionId, labelIds, nowIso()));
}
