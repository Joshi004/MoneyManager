import { SpendingQuerySchema, type SpendingResponse } from '@mm/core';
import { and, eq, inArray, isNull, like, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { notValueChange } from '../lib/queries';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const spendingRoute = new Hono<AppEnv>();

/**
 * The month's spending in the base currency (UX_PLAN U6, SPEC §6.12): expenses − refunds by
 * category (each at its own level) and by day, from one SQL aggregate. No account balances, so it
 * stays well inside the Workers CPU limit (R19). The same rules as core's base-currency month
 * totals (`baseMonthSummary`, used by the tally): confirmed, not deleted, "Value change" left
 * out; a row's stored base amount, or its own amount when it is in the base currency; other rows
 * without a base amount are counted in `unconvertedCount` instead.
 */
spendingRoute.get('/', validate('query', SpendingQuerySchema), async (c) => {
  const { month } = c.req.valid('query');
  const db = getDb(c.env.DB);
  const { baseCurrency } = await readSettings(db);

  const inBase = sql`COALESCE(${transactions.baseAmount}, CASE WHEN ${transactions.currency} = ${baseCurrency} THEN ${transactions.amount} END)`;
  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      date: transactions.date,
      amount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'expense' THEN ${inBase} ELSE -(${inBase}) END), 0)`,
      unconverted: sql<number>`SUM(CASE WHEN ${inBase} IS NULL THEN 1 ELSE 0 END)`,
    })
    .from(transactions)
    .where(
      and(
        like(transactions.date, `${month}-%`),
        eq(transactions.status, 'confirmed'),
        isNull(transactions.deletedAt),
        inArray(transactions.type, ['expense', 'refund']),
        notValueChange,
      ),
    )
    .groupBy(transactions.categoryId, transactions.date);

  const byCategory = new Map<string | null, number>();
  const daily = new Map<string, number>();
  let total = 0;
  let unconvertedCount = 0;
  for (const r of rows) {
    const amount = Number(r.amount);
    unconvertedCount += Number(r.unconverted);
    if (amount === 0) continue;
    total += amount;
    byCategory.set(r.categoryId, (byCategory.get(r.categoryId) ?? 0) + amount);
    daily.set(r.date, (daily.get(r.date) ?? 0) + amount);
  }

  const body: SpendingResponse = {
    month,
    baseCurrency,
    total,
    byCategory: [...byCategory]
      .filter(([, amount]) => amount !== 0)
      .map(([categoryId, amount]) => ({ categoryId, amount })),
    daily: [...daily]
      .filter(([, amount]) => amount !== 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, amount]) => ({ date, amount })),
    unconvertedCount,
  };
  return c.json(body);
});
