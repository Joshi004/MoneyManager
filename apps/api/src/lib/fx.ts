/**
 * Exchange rates in the Worker (SPEC §6.3, v0.5): one current rate per currency, and the rate
 * each transaction stores for itself. The maths is in packages/core fx.ts.
 */
import {
  USD_RATE,
  baseAmounts,
  convert,
  crossRate,
  foreignSide,
  isRateFresh,
  newId,
  nowIso,
  validationError,
  type FxQuote,
} from '@mm/core';
import { and, isNotNull, isNull, sql } from 'drizzle-orm';
import { accounts, fxRates, transactions } from '../db/schema';
import type { Db } from './db';
import { fetchLatestRates, todayUtc, type FetchedRates, type FxSourceEnv } from './fx-sources';

/** A current rate: units of `currency` per 1 USD × 10¹⁰, as published on `rateDate`. */
export interface CurrentRate {
  currency: string;
  rateScaled: number;
  rateDate: string;
}

export type CurrentRates = Map<string, CurrentRate>;

/** All current rates (one row per currency). */
export async function loadRates(db: Db): Promise<CurrentRates> {
  const rows = await db
    .select({
      currency: fxRates.currency,
      rateScaled: fxRates.rateScaled,
      rateDate: fxRates.rateDate,
    })
    .from(fxRates);
  return new Map(rows.map((r) => [r.currency, r]));
}

/** Update the current rate per currency in place. A rate never moves back to an older date. */
export async function saveQuotes(db: Db, quotes: readonly FxQuote[]): Promise<void> {
  if (quotes.length === 0) return;
  const now = nowIso();
  const statements = quotes.map((q) =>
    db
      .insert(fxRates)
      .values({
        id: newId(),
        currency: q.currency,
        rateScaled: q.rateScaled,
        rateDate: q.date,
        source: q.source,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: fxRates.currency,
        set: { rateScaled: q.rateScaled, rateDate: q.date, source: q.source, updatedAt: now },
        setWhere: sql`excluded.rate_date >= ${fxRates.rateDate}`,
      }),
  );
  await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
}

/** Currencies to keep rates for: the base, every account's, and every original currency used. */
export async function trackedCurrencies(db: Db, base: string): Promise<string[]> {
  const [accountRows, originalRows] = await Promise.all([
    db.selectDistinct({ c: accounts.currency }).from(accounts).where(isNull(accounts.deletedAt)),
    db
      .selectDistinct({ c: transactions.originalCurrency })
      .from(transactions)
      .where(and(isNotNull(transactions.originalCurrency), isNull(transactions.deletedAt))),
  ]);
  const all = new Set([base, ...accountRows.map((r) => r.c), ...originalRows.map((r) => r.c!)]);
  all.delete('USD');
  return [...all].sort();
}

/**
 * Fetch the latest rates for the tracked currencies (plus `extra`) and save them.
 * Throws if every source fails.
 */
export async function refreshRates(
  db: Db,
  env: FxSourceEnv,
  base: string,
  extra: readonly string[] = [],
): Promise<FetchedRates> {
  const wanted = [...new Set([...(await trackedCurrencies(db, base)), ...extra])];
  const fetched = await fetchLatestRates(wanted, env);
  await saveQuotes(db, fetched.quotes);
  return fetched;
}

const isFresh = (r: CurrentRate | undefined, today: string) =>
  r !== undefined && isRateFresh(r.rateDate, today);

/**
 * Current rates for the currencies, fetching the latest once if any is missing or older than
 * 7 days. A failed fetch is logged, not thrown: the caller decides what a missing rate means.
 */
export async function currentRates(
  db: Db,
  env: FxSourceEnv,
  base: string,
  currencies: readonly string[],
): Promise<CurrentRates> {
  const today = todayUtc();
  let rates = await loadRates(db);
  const needed = currencies.filter((c) => c !== 'USD' && !isFresh(rates.get(c), today));
  if (needed.length > 0) {
    try {
      await refreshRates(db, env, base, needed);
      rates = await loadRates(db);
    } catch (e) {
      console.warn(`Exchange rates: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return rates;
}

/** Per-USD rates as a table for core `convert`; with `today`, only rates at most 7 days old. */
export function rateTable(rates: CurrentRates, today?: string): Record<string, number> {
  const table: Record<string, number> = {};
  for (const r of rates.values()) {
    if (today === undefined || isRateFresh(r.rateDate, today)) table[r.currency] = r.rateScaled;
  }
  return table;
}

/** "1 from = x to" from the current rates, with the older rate's date and whether both are fresh. */
export function currentCross(
  rates: CurrentRates,
  from: string,
  to: string,
  today: string = todayUtc(),
): { rate: number; rateDate: string | null; fresh: boolean } | null {
  if (from === to) return { rate: USD_RATE, rateDate: null, fresh: true };
  const rate = crossRate(from, to, rateTable(rates));
  if (rate === null) return null;
  const dates = [from, to]
    .filter((c) => c !== 'USD')
    .map((c) => rates.get(c)!.rateDate)
    .sort();
  return {
    rate,
    rateDate: dates[0] ?? null,
    fresh: dates.every((d) => isRateFresh(d, today)),
  };
}

export interface BaseInput {
  currency: string;
  amount: number;
  /** The destination account's currency, for transfers. */
  counterCurrency?: string | null | undefined;
  counterAmount: number | null;
}

/**
 * The rate and base amounts to store for a transaction (SPEC v0.5): the rate the owner gave,
 * else the one already stored on it (edits), else the current rate if at most 7 days old.
 * Without any, the owner has to enter it (VALIDATION_ERROR on `baseRate`).
 */
export async function resolveBase(
  db: Db,
  env: FxSourceEnv,
  base: string,
  t: BaseInput,
  rate: { given?: number | null | undefined; stored?: number | null | undefined },
): Promise<{
  baseRate: number | null;
  baseAmount: number | null;
  counterBaseAmount: number | null;
}> {
  const foreign = foreignSide(t.currency, t.counterCurrency, base);
  if (!foreign) return { baseRate: null, ...baseAmounts(t, base, null) };

  let baseRate = rate.given ?? rate.stored ?? null;
  // A transfer between two foreign currencies also needs the other side's current rate.
  const bothForeign =
    t.counterCurrency != null &&
    t.currency !== base &&
    t.counterCurrency !== base &&
    t.counterCurrency !== t.currency;
  let perUsd: Record<string, number> = {};
  if (baseRate === null || bothForeign) {
    const needed = [foreign, base, ...(bothForeign ? [t.counterCurrency!] : [])];
    const rates = await currentRates(db, env, base, needed);
    const today = todayUtc();
    if (baseRate === null) {
      const cross = currentCross(rates, foreign, base, today);
      if (cross?.fresh) baseRate = cross.rate;
    }
    perUsd = rateTable(rates, today);
  }
  if (baseRate === null) {
    throw validationError(
      `No recent exchange rate: enter how much 1 ${foreign} is in ${base}`,
      'baseRate',
    );
  }
  return { baseRate, ...baseAmounts(t, base, baseRate, perUsd) };
}

/** An account balance in the base currency at the current rates (any age), with the rate's date. */
export function baseBalance(
  balance: number,
  currency: string,
  base: string,
  rates: CurrentRates,
): { baseBalance: number | null; rateDate: string | null } {
  if (currency === base) return { baseBalance: balance, rateDate: null };
  const converted = convert(balance, currency, base, rateTable(rates));
  if (converted === null) return { baseBalance: null, rateDate: null };
  return {
    baseBalance: converted,
    rateDate: currentCross(rates, currency, base)?.rateDate ?? null,
  };
}
