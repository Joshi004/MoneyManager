/**
 * Month-end prices (SPEC §6.4, v0.17/v0.21; PLAN 8.7c): the instruments held at a month's end,
 * their stored month-end prices (current prices for a month that hasn't ended), and fetching the
 * missing ones for an ended month in batches, in their own requests (R19).
 */
import {
  YAHOO_BATCH_SIZE,
  combinePositions,
  lastDayOfMonth,
  monthEndWindow,
  monthHoldingValue,
  newId,
  nowIso,
  pickMonthEnd,
  positionFromTrades,
  yahooSymbol,
  type DatedPrice,
  type InstrumentType,
  type MonthHolding,
  type MonthPriceFetch,
  type MonthPriceSource,
  type TradeInput,
} from '@mm/core';
import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { folios, instruments, monthPrices, trades } from '../db/schema';
import type { Db } from './db';
import { fallbackPrices, latestPrices } from './portfolio';
import { fetchMfapiRange, fetchYahooChart, type PriceSourceEnv } from './price-sources';
import { countedTrade } from './trades';

interface HeldRow {
  instrumentId: string;
  name: string;
  type: InstrumentType;
  symbol: string | null;
  amfiCode: string | null;
  quantity: number;
  pendingCost: number;
}

/**
 * What was held at the month's end, per instrument in the base currency: units (sells
 * subtracted, adjustments signed) and pending fund buys at cost, from the counted trades up to
 * the month's last day. One grouped query: no trade-by-trade work in the Worker.
 */
export async function heldAtMonthEnd(db: Db, month: string, base: string): Promise<HeldRow[]> {
  const rows = await db
    .select({
      instrumentId: instruments.id,
      name: instruments.name,
      type: instruments.type,
      symbol: instruments.symbol,
      amfiCode: instruments.amfiCode,
      quantity: sql<number>`COALESCE(SUM(CASE WHEN ${trades.kind} = 'sell' THEN -${trades.quantity} ELSE ${trades.quantity} END), 0)`,
      pendingCost: sql<number>`COALESCE(SUM(CASE WHEN ${trades.quantity} IS NULL THEN ${trades.amount} ELSE 0 END), 0)`,
    })
    .from(trades)
    .innerJoin(folios, eq(folios.id, trades.folioId))
    .innerJoin(instruments, eq(instruments.id, folios.instrumentId))
    .where(
      and(
        countedTrade,
        lte(trades.date, lastDayOfMonth(month)),
        eq(instruments.currency, base),
        isNull(instruments.deletedAt),
      ),
    )
    .groupBy(instruments.id)
    .orderBy(instruments.type, sql`lower(${instruments.name})`);
  return rows.filter((r) => r.quantity > 0 || r.pendingCost > 0);
}

interface StoredPrice {
  price: number;
  priceDate: string | null;
  source: MonthPriceSource;
}

async function storedMonthPrices(db: Db, month: string): Promise<Map<string, StoredPrice>> {
  const rows = await db
    .select({
      instrumentId: monthPrices.instrumentId,
      price: monthPrices.price,
      priceDate: monthPrices.priceDate,
      source: monthPrices.source,
    })
    .from(monthPrices)
    .where(and(eq(monthPrices.month, month), isNull(monthPrices.deletedAt)));
  return new Map(rows.map(({ instrumentId, ...p }) => [instrumentId, p]));
}

/**
 * The cost of what each instrument in `ids` held at the end of `date` (average-cost method, per
 * folio), for the draft's at-cost estimate. Only instruments without any price come here.
 */
async function heldCost(
  db: Db,
  ids: readonly string[],
  date: string,
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      id: trades.id,
      instrumentId: folios.instrumentId,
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
    .where(and(countedTrade, inArray(folios.instrumentId, [...ids]), lte(trades.date, date)));
  const byFolio = new Map<string, { instrumentId: string; trades: TradeInput[] }>();
  for (const { instrumentId, folioId, ...t } of rows) {
    const f = byFolio.get(folioId) ?? { instrumentId, trades: [] };
    f.trades.push(t);
    byFolio.set(folioId, f);
  }
  const cost = new Map<string, number>();
  for (const id of ids) {
    const positions = [...byFolio.values()]
      .filter((f) => f.instrumentId === id)
      .map((f) => positionFromTrades(f.trades));
    cost.set(id, combinePositions(positions).cost);
  }
  return cost;
}

/**
 * The month's holdings with their prices: the stored month-end prices for an ended month, the
 * current prices for one that hasn't ended (a draft). In the draft, a held instrument without a
 * current price counts at the Investments page's estimate (SPEC v0.42): its latest stored
 * month-end price, else its cost, so the draft agrees with today's net worth.
 */
export async function monthHoldings(
  db: Db,
  month: string,
  base: string,
  ended: boolean,
): Promise<MonthHolding[]> {
  const held = await heldAtMonthEnd(db, month, base);
  if (held.length === 0) return [];
  const priceOf = new Map<string, StoredPrice>();
  let costs = new Map<string, number>();
  if (ended) {
    for (const [id, p] of await storedMonthPrices(db, month)) priceOf.set(id, p);
  } else {
    const current = await latestPrices(
      db,
      held.map((h) => h.instrumentId),
    );
    for (const [id, p] of current) {
      priceOf.set(id, { price: p.price, priceDate: p.date, source: 'current' });
    }
    const missing = held
      .filter((h) => h.quantity > 0 && !current.has(h.instrumentId))
      .map((h) => h.instrumentId);
    if (missing.length > 0) {
      const fallbacks = await fallbackPrices(db, missing);
      for (const [id, f] of fallbacks) {
        priceOf.set(id, { price: f.price, priceDate: f.date, source: 'month_end' });
      }
      const rest = missing.filter((id) => !fallbacks.has(id));
      if (rest.length > 0) costs = await heldCost(db, rest, lastDayOfMonth(month));
    }
  }
  return held.map((h) => {
    const cost = costs.get(h.instrumentId);
    if (cost !== undefined) {
      return {
        instrumentId: h.instrumentId,
        name: h.name,
        type: h.type,
        quantity: h.quantity,
        pendingCost: h.pendingCost,
        price: null,
        priceDate: null,
        source: 'cost' as const,
        value: cost + h.pendingCost,
      };
    }
    const p = priceOf.get(h.instrumentId);
    const row = {
      instrumentId: h.instrumentId,
      name: h.name,
      type: h.type,
      quantity: h.quantity,
      pendingCost: h.pendingCost,
      price: p?.price ?? null,
      priceDate: p?.priceDate ?? null,
      source: p?.source ?? null,
    };
    return { ...row, value: monthHoldingValue(row, base) };
  });
}

/**
 * Fetch the missing month-end prices of one type for an ended month, at most 20 per call (each
 * stock is one Yahoo request: the Workers free plan allows 50 subrequests). What the source can't
 * give for the month's last 10 days falls back to the current price (`latest`), else stays
 * missing. Never replaces a stored price.
 */
export async function fetchMonthPrices(
  db: Db,
  env: PriceSourceEnv,
  month: string,
  base: string,
  type: InstrumentType,
  skip = 0,
): Promise<MonthPriceFetch> {
  const [held, stored] = await Promise.all([
    heldAtMonthEnd(db, month, base),
    storedMonthPrices(db, month),
  ]);
  const missing = held.filter(
    (h) => h.type === type && h.quantity > 0 && !stored.has(h.instrumentId),
  );
  // Those the earlier calls couldn't price come first in the list (same order): skip them.
  const batch = missing.slice(skip, skip + YAHOO_BATCH_SIZE);
  const window = monthEndWindow(month);
  const found = await Promise.all(
    batch.map(async (h): Promise<DatedPrice | null> => {
      try {
        if (type === 'equity') {
          if (!h.symbol) return null;
          const closes = await fetchYahooChart(yahooSymbol(h.symbol), window, env);
          return closes ? pickMonthEnd(closes, window) : null;
        }
        if (!h.amfiCode) return null;
        return pickMonthEnd(await fetchMfapiRange(h.amfiCode, window, env), window);
      } catch (e) {
        console.warn(
          `Month-end price for ${h.name}: ${e instanceof Error ? e.message : String(e)}`,
        );
        return null;
      }
    }),
  );
  const current = found.some((p) => p === null)
    ? await latestPrices(
        db,
        batch.map((h) => h.instrumentId),
      )
    : new Map();

  const now = nowIso();
  const result: MonthPriceFetch = {
    fetched: 0,
    latest: 0,
    failed: [],
    remaining: Math.max(0, missing.length - skip - batch.length),
  };
  const values: (typeof monthPrices.$inferInsert)[] = [];
  batch.forEach((h, i) => {
    const p = found[i];
    const fallback = p ? null : current.get(h.instrumentId);
    if (p) result.fetched += 1;
    else if (fallback) result.latest += 1;
    else return void result.failed.push(h.name);
    values.push({
      id: newId(),
      month,
      instrumentId: h.instrumentId,
      price: p ? p.price : fallback!.price,
      priceDate: p ? p.date : fallback!.date,
      source: p ? 'fetched' : 'latest',
      createdAt: now,
      updatedAt: now,
    });
  });
  if (values.length > 0) {
    await db
      .insert(monthPrices)
      .values(values)
      .onConflictDoNothing({
        target: [monthPrices.month, monthPrices.instrumentId],
      });
  }
  return result;
}

/** The owner's month-end prices: replace whatever is stored (`owner`). */
export async function saveMonthPrices(
  db: Db,
  month: string,
  entries: readonly { instrumentId: string; price: number }[],
): Promise<void> {
  const now = nowIso();
  for (const e of entries) {
    await db
      .insert(monthPrices)
      .values({
        id: newId(),
        month,
        instrumentId: e.instrumentId,
        price: e.price,
        priceDate: null,
        source: 'owner',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [monthPrices.month, monthPrices.instrumentId],
        set: { price: e.price, priceDate: null, source: 'owner', updatedAt: now, deletedAt: null },
      });
  }
}
