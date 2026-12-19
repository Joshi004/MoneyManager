import { VALUE_CHANGE_ID, type BalanceTransaction } from '@mm/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { transactions } from '../db/schema';
import type { Db } from './db';

/**
 * Leaves out "Value change" rows: an `other` account's change of value is neither income nor
 * spending (SPEC §6.9, v0.21). For every query that sums income or spending.
 */
export const notValueChange = sql`(${transactions.categoryId} IS NULL OR ${transactions.categoryId} <> ${VALUE_CHANGE_ID})`;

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
