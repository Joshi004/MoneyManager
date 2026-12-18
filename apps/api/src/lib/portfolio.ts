/**
 * Loading the portfolio (SPEC §6.6, Phase 7.7): instruments, folios, counted trades, the latest
 * price of each instrument and the dividends linked to it. The figures come from packages/core
 * (`buildPortfolio`); this only reads rows.
 */
import type {
  FolioStatus,
  InstrumentInput,
  InstrumentType,
  PriceSource,
  PriceView,
  TradeInput,
} from '@mm/core';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { folios, instruments, prices, trades, transactions } from '../db/schema';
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
  inputs: InstrumentInput[];
  prices: Map<string, PriceView>;
  folioNumbers: Map<string, string | null>;
}

/** The latest live price of each instrument (one query; prices are unique per instrument and day). */
async function latestPrices(db: Db, ids?: readonly string[]): Promise<Map<string, PriceView>> {
  const rows = await db
    .select({
      instrumentId: prices.instrumentId,
      date: prices.date,
      price: prices.price,
      source: prices.source,
    })
    .from(prices)
    .where(
      and(
        isNull(prices.deletedAt),
        ids ? inArray(prices.instrumentId, [...ids]) : undefined,
        // Table-qualified: Drizzle omits the table name in single-table selects.
        sql`${sql.raw('"prices"."date"')} = (
          SELECT max(q.date) FROM prices q
          WHERE q.instrument_id = ${sql.raw('"prices"."instrument_id"')} AND q.deleted_at IS NULL
        )`,
      ),
    );
  return new Map(
    rows.map((r) => [
      r.instrumentId,
      { date: r.date, price: r.price, source: r.source as PriceSource },
    ]),
  );
}

/** Instruments (archived included), their folios and counted trades, and latest prices. */
export async function loadPortfolio(db: Db, instrumentId?: string): Promise<LoadedPortfolio> {
  const one = instrumentId ? [instrumentId] : undefined;
  const [instrumentRows, folioRows, tradeRows, priceMap] = await Promise.all([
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
  return {
    instruments: instrumentRows,
    inputs,
    prices: priceMap,
    folioNumbers: new Map(folioRows.map((f) => [f.id, f.folioNumber])),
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
