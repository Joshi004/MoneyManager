import {
  SummaryQuerySchema,
  balancesFor,
  baseMonthSummary,
  monthSummary,
  type MonthSummaryResponse,
} from '@mm/core';
import { and, eq, isNull, like } from 'drizzle-orm';
import { Hono } from 'hono';
import { accounts, categories, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { baseBalance, loadRates } from '../lib/fx';
import { readSettings } from '../lib/settings';
import { loadBalanceTransactions, notValueChange } from '../lib/queries';
import { validate } from '../lib/validator';

export const summaryRoute = new Hono<AppEnv>();

/**
 * Month totals in the base currency and per currency (by category), and every account's current
 * balance with its base-currency equivalent at the latest rates.
 */
summaryRoute.get('/', validate('query', SummaryQuerySchema), async (c) => {
  const { month } = c.req.valid('query');
  const db = getDb(c.env.DB);

  const [monthTxns, categoryRows, accountRows, balanceTxns, latest, settings] = await Promise.all([
    db
      .select({
        type: transactions.type,
        status: transactions.status,
        date: transactions.date,
        currency: transactions.currency,
        amount: transactions.amount,
        baseAmount: transactions.baseAmount,
        categoryId: transactions.categoryId,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(
        and(
          like(transactions.date, `${month}-%`),
          eq(transactions.status, 'confirmed'),
          isNull(transactions.deletedAt),
          notValueChange,
        ),
      ),
    db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories),
    db.select().from(accounts).where(isNull(accounts.deletedAt)),
    loadBalanceTransactions(db),
    loadRates(db),
    readSettings(db),
  ]);

  const base = settings.baseCurrency;
  const balances = balancesFor(accountRows, balanceTxns);
  const { totals: baseTotals, unconvertedCount } = baseMonthSummary(
    monthTxns,
    categoryRows,
    month,
    base,
  );
  const body: MonthSummaryResponse = {
    month,
    baseCurrency: base,
    base: baseTotals,
    unconvertedCount,
    totals: monthSummary(monthTxns, categoryRows, month),
    balances: accountRows.map((a) => {
      const balance = balances.get(a.id) ?? a.openingBalance;
      return {
        accountId: a.id,
        currency: a.currency,
        balance,
        ...baseBalance(balance, a.currency, base, latest),
      };
    }),
  };
  return c.json(body);
});
