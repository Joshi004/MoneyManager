/**
 * Reports in the Worker (SPEC §6.9, Phase 6): a few grouped queries in one D1 batch, the
 * currency view's month-end rates, then packages/core reports.ts does the figures (R16). The
 * queries return one row per month and key, never per transaction, so the CPU stays low (R19).
 */
import {
  UNACCOUNTED_ID,
  VALUE_CHANGE_ID,
  addMonths,
  balancesFor,
  buildReport,
  combinedMap,
  crossRate,
  currentMonth,
  lastDayOfMonth,
  monthEndBalances,
  monthEndQuotes,
  monthsBetween,
  nowIso,
  newId,
  reportSourceFrom,
  type ReportBalance,
  type ReportCloseRow,
  type ReportLabelRow,
  type ReportMerchantRow,
  type ReportQuery,
  type ReportResponse,
  type ReportSpendRow,
  type ReportTotalsRow,
} from '@mm/core';
import { and, eq, isNull, or } from 'drizzle-orm';
import { accounts, reportRates, transactions } from '../db/schema';
import type { Db } from './db';
import { currentCross, currentRates } from './fx';
import { fetchRateSeries, type FxSourceEnv } from './fx-sources';

/**
 * The transactions a report reads: confirmed, not deleted, spending or income (not transfers,
 * investments or redemptions, and not an `other` account's value change, v0.21), in the date range,
 * with their base amount (a base-currency row saved before Phase 3 counts at its own amount).
 * A linked entry (SPEC §6.2 *Owed*) counts for the account of its payment, the one that paid or was
 * paid, not for the Owed balance it is on (v0.64).
 * ?1 base currency, ?2 first date, ?3 last date.
 */
const TXNS = `t AS (
  SELECT t.id, t.type, t.category_id, t.merchant, substr(t.date, 1, 7) AS month, t.part_of_id,
    CASE WHEN t.part_of_id IS NULL THEN t.account_id ELSE (
      SELECT CASE p.type WHEN 'transfer' THEN p.counter_account_id ELSE p.account_id END
      FROM transactions p WHERE p.id = t.part_of_id) END AS account_id,
    COALESCE(t.base_amount, CASE WHEN t.currency = ?1 THEN t.amount END) AS b
  FROM transactions t
  WHERE t.status = 'confirmed' AND t.deleted_at IS NULL
    AND t.type IN ('expense', 'refund', 'income')
    AND (t.category_id IS NULL OR t.category_id <> '${VALUE_CHANGE_ID}')
    AND t.date >= ?2 AND t.date <= ?3
)`;

/** The filtered spending rows: ?5 account, ?6 category (and its sub-categories), ?7 label. */
const FILTERED = `${TXNS}, f AS (
  SELECT t.*, CASE t.type WHEN 'expense' THEN t.b ELSE -t.b END AS signed FROM t
  WHERE t.type IN ('expense', 'refund')
    AND (?5 IS NULL OR t.account_id = ?5)
    AND (?6 IS NULL OR t.category_id IN (SELECT id FROM categories WHERE id = ?6 OR parent_id = ?6))
    AND (?7 IS NULL OR EXISTS (
      SELECT 1 FROM transaction_labels tl
      WHERE tl.transaction_id = t.id AND tl.label_id = ?7 AND tl.deleted_at IS NULL))
)`;

const TOTALS_SQL = `WITH ${TXNS}
SELECT month,
  COALESCE(SUM(CASE WHEN type = 'income' THEN b END), 0) AS income,
  COALESCE(SUM(CASE type WHEN 'expense' THEN b WHEN 'refund' THEN -b END), 0) AS spending,
  COALESCE(SUM(CASE WHEN category_id = ?4 THEN
    CASE type WHEN 'expense' THEN b ELSE -b END END), 0) AS unaccountedNet,
  SUM(CASE WHEN b IS NULL THEN 1 ELSE 0 END) AS unconverted
FROM t GROUP BY month`;

const CATEGORY_SQL = `WITH ${FILTERED}
SELECT f.month AS month,
  CASE WHEN ?6 IS NULL THEN COALESCE(c.parent_id, c.id) ELSE f.category_id END AS key,
  COALESCE(SUM(f.signed), 0) AS spending
FROM f LEFT JOIN categories c ON c.id = f.category_id
GROUP BY 1, 2`;

/** `count` is of payments: a linked entry is part of one. */
const MERCHANT_SQL = `WITH ${FILTERED}
SELECT month, NULLIF(lower(trim(merchant)), '') AS key, MIN(trim(merchant)) AS name,
  COALESCE(SUM(signed), 0) AS spending, COUNT(*) - COUNT(part_of_id) AS count
FROM f GROUP BY 1, 2`;

const LABEL_SQL = `WITH ${FILTERED}
SELECT f.month AS month, l.id AS key, MIN(l.name) AS name, COALESCE(SUM(f.signed), 0) AS spending
FROM f
JOIN transaction_labels tl ON tl.transaction_id = f.id AND tl.deleted_at IS NULL
JOIN labels l ON l.id = tl.label_id AND l.deleted_at IS NULL
GROUP BY 1, 2`;

/** Stored with the tally of the first live month after imported ones (SPEC v0.59). */
const START_CORRECTED_SQL = `json_extract(figures_json, '$.totals.startCorrected')`;

const CLOSES_SQL = `SELECT month, kind, status, combined_into AS combinedInto, total_cash AS totalCash,
  income, counted_expense AS countedExpense, net_invested AS netInvested, invested,
  unaccounted_spend AS unaccountedSpend, asset_value AS assetValue, fx_effect AS fxEffect,
  market_gain AS marketGain, ${START_CORRECTED_SQL} AS startCorrected, notes
FROM month_closes WHERE deleted_at IS NULL`;

const FIRST_MONTH_SQL = `SELECT MIN(m) AS first FROM (
  SELECT MIN(month) AS m FROM month_closes WHERE deleted_at IS NULL
  UNION ALL
  SELECT MIN(substr(date, 1, 7)) FROM transactions WHERE deleted_at IS NULL AND status = 'confirmed'
)`;

async function rows<T>(stmt: D1PreparedStatement): Promise<T[]> {
  return (await stmt.all<T>()).results;
}

/** The report for a query (SPEC §6.9). */
export async function report(
  d1: D1Database,
  db: Db,
  env: FxSourceEnv,
  query: ReportQuery,
  baseCurrency: string,
): Promise<ReportResponse> {
  const now = currentMonth();
  const [closesRes, categoriesRes, firstRes] = await d1.batch([
    d1.prepare(CLOSES_SQL),
    d1.prepare('SELECT id, name FROM categories'),
    d1.prepare(FIRST_MONTH_SQL),
  ]);
  const closes = closesRes!.results as unknown as ReportCloseRow[];
  const categories = categoriesRes!.results as unknown as { id: string; name: string }[];
  const first = (firstRes!.results[0] as { first: string | null } | undefined)?.first ?? null;

  const to = query.to ?? now;
  let from = query.from ?? (first && first <= to ? first : to);
  if (!query.from && monthsBetween(from, to).length > 240) from = addMonths(to, -239);
  const sourceFrom = reportSourceFrom(from, to, combinedMap(closes));
  const dates = [`${sourceFrom}-01`, lastDayOfMonth(to)] as const;
  const filters = [query.accountId ?? null, query.categoryId ?? null, query.labelId ?? null];
  const filteredParams = [baseCurrency, ...dates, UNACCOUNTED_ID, ...filters];

  const [totalsRes, categoryRes, merchantRes, labelRes] = await d1.batch([
    d1.prepare(TOTALS_SQL).bind(baseCurrency, ...dates, UNACCOUNTED_ID),
    d1.prepare(CATEGORY_SQL).bind(...filteredParams),
    d1.prepare(MERCHANT_SQL).bind(...filteredParams),
    d1.prepare(LABEL_SQL).bind(...filteredParams),
  ]);

  const currency = query.currency ?? baseCurrency;
  const months = monthsBetween(from, to);
  const [balance, rates] = await Promise.all([
    // Stats' comparison request leaves the balance out (U13): it reads every transaction of the account.
    query.accountId && query.withBalance !== 'false'
      ? accountBalance(d1, db, query.accountId, from, to)
      : null,
    currency === baseCurrency
      ? {}
      : monthRatesFor(d1, db, env, currency, baseCurrency, months, now),
  ]);

  return buildReport({
    from,
    to,
    currentMonth: now,
    baseCurrency,
    currency,
    rates,
    closes,
    totals: totalsRes!.results as unknown as ReportTotalsRow[],
    categorySpend: categoryRes!.results as unknown as ReportSpendRow[],
    merchantSpend: merchantRes!.results as unknown as ReportMerchantRow[],
    labelSpend: labelRes!.results as unknown as ReportLabelRow[],
    categories,
    filtered: filters.some((f) => f !== null),
    balance,
    firstMonth: first,
  });
}

/**
 * An account's month-end balances from its snapshots and from its ledger (v0.40), and today's
 * balance (SPEC §6.9). None for an account whose balance is hidden ("Imported expenses").
 */
async function accountBalance(
  d1: D1Database,
  db: Db,
  accountId: string,
  from: string,
  to: string,
): Promise<ReportBalance | null> {
  const account = await db.query.accounts.findFirst({
    where: and(eq(accounts.id, accountId), isNull(accounts.deletedAt)),
  });
  if (!account || account.hideBalance) return null;
  const [points, txns] = await Promise.all([
    rows<{ month: string; balance: number }>(
      d1
        .prepare(
          `SELECT month, balance FROM account_snapshots
           WHERE account_id = ?1 AND deleted_at IS NULL AND month >= ?2 AND month <= ?3
           ORDER BY month`,
        )
        .bind(accountId, from, to),
    ),
    db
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
      .where(
        and(
          eq(transactions.status, 'confirmed'),
          isNull(transactions.deletedAt),
          or(eq(transactions.accountId, accountId), eq(transactions.counterAccountId, accountId)),
        ),
      ),
  ]);
  const today = balancesFor([account], txns).get(account.id) ?? account.openingBalance;
  // The ledger's month-ends (v0.40): one more pass over the rows already loaded.
  const ledger = monthEndBalances(account, txns, monthsBetween(from, to)).flatMap((m) =>
    m.balance === null ? [] : [{ month: m.month, balance: m.balance }],
  );
  return { accountId, name: account.name, currency: account.currency, points, ledger, today };
}

/**
 * "1 `currency` = x base" for each month (SPEC §6.9): the month close's rate, else a stored report
 * rate, else — for the ended months still missing — **one** time-series request whose month-end
 * rates are stored in report_rates. The current (and any later) month uses the latest rate.
 */
async function monthRatesFor(
  d1: D1Database,
  db: Db,
  env: FxSourceEnv,
  currency: string,
  base: string,
  months: readonly string[],
  now: string,
): Promise<Record<string, number>> {
  const [closeRates, stored] = await Promise.all([
    rows<{ month: string; rate: number }>(
      d1
        .prepare(
          'SELECT month, closing_rate AS rate FROM month_rates WHERE currency = ?1 AND deleted_at IS NULL',
        )
        .bind(currency),
    ),
    rows<{ month: string; rate: number }>(
      d1.prepare('SELECT month, rate FROM report_rates WHERE currency = ?1').bind(currency),
    ),
  ]);
  const rates: Record<string, number> = {};
  for (const r of stored) rates[r.month] = r.rate;
  for (const r of closeRates) rates[r.month] = r.rate; // the close's own rate wins

  const missing = months.filter((m) => m < now && rates[m] === undefined);
  if (missing.length > 0) {
    try {
      const quotes = await fetchRateSeries(missing[0]!, missing.at(-1)!, [currency, base], env);
      const ends = monthEndQuotes(quotes, missing);
      const timestamp = nowIso();
      const inserts = [];
      for (const month of missing) {
        const picked = ends.get(month)!;
        const table = Object.fromEntries([...picked].map(([c, q]) => [c, q.rateScaled]));
        const rate = crossRate(currency, base, table);
        const used = [currency, base].filter((c) => c !== 'USD').map((c) => picked.get(c));
        if (rate === null || used.some((q) => q === undefined)) continue;
        rates[month] = rate;
        const rateDate = used.map((q) => q!.date).sort()[0] ?? lastDayOfMonth(month);
        const source = used.some((q) => q!.source === 'fixture')
          ? 'fixture'
          : used.some((q) => q!.source === 'peg')
            ? 'peg'
            : 'frankfurter';
        inserts.push(
          db
            .insert(reportRates)
            .values({
              id: newId(),
              month,
              currency,
              rate,
              rateDate,
              source,
              createdAt: timestamp,
              updatedAt: timestamp,
            })
            .onConflictDoNothing(),
        );
      }
      for (let i = 0; i < inserts.length; i += 50) {
        const chunk = inserts.slice(i, i + 50);
        await db.batch(chunk as [(typeof chunk)[number], ...typeof chunk]);
      }
    } catch (e) {
      console.warn(`Report rates for ${currency}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (months.some((m) => m >= now)) {
    const latest = currentCross(await currentRates(db, env, base, [currency]), currency, base);
    if (latest) for (const m of months) if (m >= now) rates[m] = latest.rate;
  }
  return rates;
}
