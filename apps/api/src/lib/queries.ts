import type { BalanceTransaction } from '@mm/core';
import { and, eq, isNull } from 'drizzle-orm';
import { transactions } from '../db/schema';
import type { Db } from './db';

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
