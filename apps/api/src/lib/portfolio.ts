/**
 * Loading the portfolio (SPEC §6.6, Phase 7.7): instruments, folios, counted trades, the latest
 * price of each instrument and the dividends linked to it; from v0.42 also the reference
 * month-end's prices, the fallback month-end prices and the periods for realized P&L. The figures
 * come from packages/core (`buildPortfolio`); this only reads rows.
 */
import {
  addMonths,
  financialYear,
  indiaToday,
  monthEndFallback,
  monthOf,
  priceAtMonthEnd,
  referenceMonthEnd,
  yearToDate,
  type FolioStatus,
  type InstrumentInput,
  type InstrumentType,
  type PortfolioOptions,
  type PriceFallback,
  type PriceSource,
  type PriceView,
  type TradeInput,
} from '@mm/core';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { folios, instruments, monthPrices, prices, trades, transactions } from '../db/schema';
import type { Db } from './db';
import { countedTrade } from './trades';

export interface InstrumentRowView {
  id: string;
  type: InstrumentType;
  name: string;
  symbol: string | null;
  amfiCode: string | null;
  isin: string | null;
  sector: string | null;
  currency: string;
  notes: string | null;
  archivedAt: string | null;
  importBatchId: string | null;
}

export interface LoadedPortfolio {
  instruments: InstrumentRowView[];
  /** With each instrument's `monthEndPrice` and, without a current price, its `fallback`. */
  inputs: InstrumentInput[];
  prices: Map<string, PriceView>;
  folioNumbers: Map<string, string | null>;
  /** For `buildPortfolio`: the reference month-end and the periods (India's today). */
  options: PortfolioOptions;
}

/** Each instrument's current price (one live row per instrument, SPEC v0.17). */
export async function latestPrices(
  db: Db,
  ids?: readonly string[],
): Promise<Map<string, PriceView>> {
  const rows = await db
    .select({
      instrumentId: prices.instrumentId,
      date: prices.date,
      price: prices.price,
      source: prices.source,
    })
    .from(prices)
    .where(and(isNull(prices.deletedAt), ids ? inArray(prices.instrumentId, [...ids]) : undefined));
  return new Map(
    rows.map((r) => [
      r.instrumentId,
      { date: r.date, price: r.price, source: r.source as PriceSource },
    ]),
  );
}

/**
 * The latest stored month-end price of each instrument in `ids` (SPEC v0.42): the estimate for a
 * held instrument without a current price. Called only when there is such an instrument.
 */
export async function fallbackPrices(
  db: Db,
  ids: readonly string[],
): Promise<Map<string, PriceFallback>> {
  const out = new Map<string, PriceFallback>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({
      instrumentId: monthPrices.instrumentId,
      month: monthPrices.month,
      price: monthPrices.price,
      priceDate: monthPrices.priceDate,
    })
    .from(monthPrices)
    .where(and(isNull(monthPrices.deletedAt), inArray(monthPrices.instrumentId, [...ids])))
    .orderBy(desc(monthPrices.month));
  for (const r of rows) if (!out.has(r.instrumentId)) out.set(r.instrumentId, monthEndFallback(r));
  return out;
}

/**
 * The stored month-end prices of the last two months before India's current one (one small
 * indexed read): enough to pick the reference month-end (`referenceMonthEnd`).
 */
async function recentMonthPrices(db: Db, today: string): Promise<Map<string, Map<string, number>>> {
  const last = addMonths(monthOf(today), -1);
  const rows = await db
    .select({
      month: monthPrices.month,
      instrumentId: monthPrices.instrumentId,
      price: monthPrices.price,
    })
    .from(monthPrices)
    .where(
      and(isNull(monthPrices.deletedAt), inArray(monthPrices.month, [last, addMonths(last, -1)])),
    );
  const byMonth = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const m = byMonth.get(r.month) ?? new Map<string, number>();
    m.set(r.instrumentId, r.price);
    byMonth.set(r.month, m);
  }
  return byMonth;
}

/** Instruments (archived included), their folios and counted trades, and latest prices. */
export async function loadPortfolio(
  db: Db,
  instrumentId?: string,
  now: Date = new Date(),
): Promise<LoadedPortfolio> {
  const one = instrumentId ? [instrumentId] : undefined;
  const today = indiaToday(now);
  const [instrumentRows, folioRows, tradeRows, priceMap, recent] = await Promise.all([
    db
      .select({
        id: instruments.id,
        type: instruments.type,
        name: instruments.name,
        symbol: instruments.symbol,
        amfiCode: instruments.amfiCode,
        isin: instruments.isin,
        sector: instruments.sector,
        currency: instruments.currency,
        notes: instruments.notes,
        archivedAt: instruments.archivedAt,
        importBatchId: instruments.importBatchId,
      })
      .from(instruments)
      .where(and(isNull(instruments.deletedAt), one ? eq(instruments.id, one[0]!) : undefined))
      .orderBy(sql`lower(${instruments.name})`),
    db
      .select({
        id: folios.id,
        instrumentId: folios.instrumentId,
        platform: folios.platform,
        folioNumber: folios.folioNumber,
        status: folios.status,
      })
      .from(folios)
      .where(and(isNull(folios.deletedAt), one ? eq(folios.instrumentId, one[0]!) : undefined))
      .orderBy(sql`lower(${folios.platform})`),
    db
      .select({
        id: trades.id,
        folioId: trades.folioId,
        date: trades.date,
        kind: trades.kind,
        adjustmentKind: trades.adjustmentKind,
        quantity: trades.quantity,
        price: trades.price,
        amount: trades.amount,
        charges: trades.charges,
      })
      .from(trades)
      .innerJoin(folios, eq(folios.id, trades.folioId))
      .where(and(countedTrade, one ? eq(folios.instrumentId, one[0]!) : undefined)),
    latestPrices(db, one),
    // All instruments' rows, even for one instrument: the reference month is the portfolio's.
    recentMonthPrices(db, today),
  ]);

  const byFolio = new Map<string, TradeInput[]>();
  for (const { folioId, ...t } of tradeRows) {
    const list = byFolio.get(folioId) ?? [];
    list.push(t);
    byFolio.set(folioId, list);
  }
  const inputs: InstrumentInput[] = instrumentRows.map((i) => ({
    instrumentId: i.id,
    type: i.type,
    name: i.name,
    sector: i.sector,
    currency: i.currency,
    price: priceMap.get(i.id)?.price ?? null,
    folios: folioRows
      .filter((f) => f.instrumentId === i.id)
      .map((f) => ({
        folioId: f.id,
        platform: f.platform,
        status: f.status as FolioStatus,
        trades: byFolio.get(f.id) ?? [],
      })),
  }));
  const monthEnd = referenceMonthEnd(today, (m) => (recent.get(m)?.size ?? 0) > 0);
  const stored = monthEnd ? recent.get(monthEnd.month) : undefined;
  // Only instruments without a current price need a fallback (usually none: no extra read).
  const fallbacks = await fallbackPrices(
    db,
    inputs.filter((i) => i.price === null).map((i) => i.instrumentId),
  );
  for (const i of inputs) {
    i.monthEndPrice = monthEnd
      ? priceAtMonthEnd(stored?.get(i.instrumentId), priceMap.get(i.instrumentId), monthEnd.date)
      : null;
    i.fallback = fallbacks.get(i.instrumentId) ?? null;
  }
  return {
    instruments: instrumentRows,
    inputs,
    prices: priceMap,
    folioNumbers: new Map(folioRows.map((f) => [f.id, f.folioNumber])),
    options: { monthEnd, periods: { fy: financialYear(today), ytd: yearToDate(today) } },
  };
}

/**
 * Confirmed dividends per instrument, in `currency` (rows in another currency count at their
 * stored base amount when `currency` is the base currency, otherwise not at all).
 */
export async function dividendTotals(
  db: Db,
  currency: string,
  baseCurrency: string,
): Promise<Map<string, number>> {
  const amount =
    currency === baseCurrency
      ? sql<number>`sum(CASE WHEN ${transactions.currency} = ${currency} THEN ${transactions.amount} ELSE coalesce(${transactions.baseAmount}, 0) END)`
      : sql<number>`sum(CASE WHEN ${transactions.currency} = ${currency} THEN ${transactions.amount} ELSE 0 END)`;
  const rows = await db
    .select({ instrumentId: transactions.instrumentId, total: amount })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, 'income'),
        eq(transactions.status, 'confirmed'),
        isNull(transactions.deletedAt),
        isNotNull(transactions.instrumentId),
      ),
    )
    .groupBy(transactions.instrumentId);
  return new Map(rows.map((r) => [r.instrumentId!, Number(r.total ?? 0)]));
}
