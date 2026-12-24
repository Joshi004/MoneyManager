import { VALUE_CHANGE_ID, type BalanceTransaction } from '@mm/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { transactions } from '../db/schema';
import type { Db } from './db';

/**
 * Leaves out "Value change" rows: an `other` account's change of value is neither income nor
 * spending (SPEC §6.9, v0.21). For every query that sums income or spending.
 */
export const notValueChange = sql`(${transactions.categoryId} IS NULL OR ${transactions.categoryId} <> ${VALUE_CHANGE_ID})`;

/** A payment's live linked entry `p` (SPEC §6.2 *Owed*), found by its partial index. */
const linked = sql`FROM ${transactions} p
  WHERE p.part_of_id = ${sql.raw('"transactions"."id"')}
    AND p.part_of_id IS NOT NULL AND p.deleted_at IS NULL`;

/** The payment has a linked entry: on a transfer, it was entered as an income with a part. */
export const withLinked = sql`EXISTS (SELECT 1 ${linked})`;

/** The linked entry's category: the one an income with a part was entered with. */
export const linkedCategory = sql<string | null>`(SELECT p.category_id ${linked})`;

/**
 * The minimal columns of every confirmed, non-deleted transaction, for balance calculation
 * in packages/core (R16). Fine for a single user's volume; revisit if history grows large.
 */
export async function loadBalanceTransactions(db: Db): Promise<BalanceTransaction[]> {
  return db
    .select({
      type: transactions.type,
      status: transactions.status,
      date: transactions.date,
      accountId: transactions.accountId,
      counterAccountId: transactions.counterAccountId,
      amount: transactions.amount,
      counterAmount: transactions.counterAmount,
      deletedAt: transactions.deletedAt,
    })
    .from(transactions)
    .where(and(eq(transactions.status, 'confirmed'), isNull(transactions.deletedAt)));
}
