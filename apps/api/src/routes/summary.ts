import { SummaryQuerySchema, balancesFor, monthSummary, type MonthSummaryResponse } from '@mm/core';
import { and, eq, isNull, like } from 'drizzle-orm';
import { Hono } from 'hono';
import { accounts, categories, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { loadBalanceTransactions } from '../lib/queries';
import { validate } from '../lib/validator';

export const summaryRoute = new Hono<AppEnv>();

/** Month totals per currency (by category) and every account's current balance. */
summaryRoute.get('/', validate('query', SummaryQuerySchema), async (c) => {
  const { month } = c.req.valid('query');
  const db = getDb(c.env.DB);

  const [monthTxns, categoryRows, accountRows, balanceTxns] = await Promise.all([
    db
      .select({
        type: transactions.type,
        status: transactions.status,
        date: transactions.date,
        currency: transactions.currency,
        amount: transactions.amount,
        categoryId: transactions.categoryId,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(
        and(
          like(transactions.date, `${month}-%`),
          eq(transactions.status, 'confirmed'),
          isNull(transactions.deletedAt),
        ),
      ),
    db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories),
    db.select().from(accounts).where(isNull(accounts.deletedAt)),
    loadBalanceTransactions(db),
  ]);

  const balances = balancesFor(accountRows, balanceTxns);
  const body: MonthSummaryResponse = {
    month,
    totals: monthSummary(monthTxns, categoryRows, month),
    balances: accountRows.map((a) => ({
      accountId: a.id,
      currency: a.currency,
      balance: balances.get(a.id) ?? a.openingBalance,
    })),
  };
  return c.json(body);
});
