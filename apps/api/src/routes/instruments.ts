/**
 * Instruments and their folios (SPEC §6.6). `GET /` lists them for choosing a holding on the
 * transaction form, each folio with what it holds now (calculated from its trades, never stored).
 * Phase 7.7 (v0.13): an instrument's page, adding and editing instruments, archiving, and prices.
 */
import {
  InstrumentCreateSchema,
  InstrumentUpdateSchema,
  MONTH_END_PRICES_SHOWN,
  PriceSetSchema,
  buildPortfolio,
  conflict,
  newId,
  notFound,
  nowIso,
  positionFromTrades,
  validateInstrument,
  validationError,
  type DividendView,
  type InstrumentDetail,
  type InstrumentWithFolios,
  type TradeInput,
  type TradeSource,
} from '@mm/core';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  accounts,
  folios,
  instruments,
  monthPrices,
  prices,
  trades,
  transactions,
} from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { loadPortfolio } from '../lib/portfolio';
import { countedTrade } from '../lib/trades';
import { validate } from '../lib/validator';

export const instrumentsRoute = new Hono<AppEnv>();

instrumentsRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const [instrumentRows, folioRows, tradeRows] = await Promise.all([
    db
      .select({
        id: instruments.id,
        type: instruments.type,
        name: instruments.name,
        symbol: instruments.symbol,
        amfiCode: instruments.amfiCode,
        sector: instruments.sector,
        currency: instruments.currency,
        archivedAt: instruments.archivedAt,
      })
      .from(instruments)
      .where(isNull(instruments.deletedAt))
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
      .where(isNull(folios.deletedAt))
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
      .where(countedTrade),
  ]);
  const byFolio = new Map<string, TradeInput[]>();
  for (const { folioId, ...t } of tradeRows) {
    byFolio.set(folioId, [...(byFolio.get(folioId) ?? []), t]);
  }
  const result: InstrumentWithFolios[] = instrumentRows.map((i) => ({
    ...i,
    folios: folioRows
      .filter((f) => f.instrumentId === i.id)
      .map(({ instrumentId: _, ...f }) => {
        const p = positionFromTrades(byFolio.get(f.id) ?? []);
        return {
          ...f,
          quantity: p.quantity,
          cost: p.cost,
          pendingCost: p.pendingCost,
          pendingBuys: p.pendingBuys,
        };
      }),
  }));
  return c.json(result);
});

async function findInstrument(db: Db, id: string) {
  const row = await db.query.instruments.findFirst({
    where: and(eq(instruments.id, id), isNull(instruments.deletedAt)),
  });
  if (!row) throw notFound('Instrument not found');
  return row;
}

/** 409 when another live instrument has the same NSE symbol (equity) or AMFI code. */
async function assertUnique(
  db: Db,
  draft: { type: 'equity' | 'mf'; symbol: string | null; amfiCode: string | null },
  selfId?: string,
) {
  const notSelf = selfId ? ne(instruments.id, selfId) : undefined;
  if (draft.type === 'equity' && draft.symbol) {
    const other = await db.query.instruments.findFirst({
      where: and(
        eq(instruments.type, 'equity'),
        eq(instruments.symbol, draft.symbol),
        isNull(instruments.deletedAt),
        notSelf,
      ),
    });
    if (other) throw conflict(`${other.name} already has the symbol ${draft.symbol}`, 'symbol');
  }
  if (draft.amfiCode) {
    const other = await db.query.instruments.findFirst({
      where: and(eq(instruments.amfiCode, draft.amfiCode), isNull(instruments.deletedAt), notSelf),
    });
    if (other) throw conflict(`${other.name} already has the code ${draft.amfiCode}`, 'amfiCode');
  }
}

/** An instrument's page: its holding per folio and combined, trades, prices and dividends. */
async function instrumentDetail(db: Db, id: string): Promise<InstrumentDetail> {
  const loaded = await loadPortfolio(db, id);
  const row = loaded.instruments[0];
  const input = loaded.inputs[0];
  if (!row || !input) throw notFound('Instrument not found');
  const [holding] = buildPortfolio([input], row.currency, loaded.options).holdings;

  const [tradeRows, dividendRows, monthPriceRows] = await Promise.all([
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
        notes: trades.notes,
        transactionId: trades.transactionId,
        importBatchId: trades.importBatchId,
        transactionStatus: transactions.status,
        transactionDeleted: transactions.deletedAt,
      })
      .from(trades)
      .innerJoin(folios, eq(folios.id, trades.folioId))
      .leftJoin(transactions, eq(transactions.id, trades.transactionId))
      .where(and(eq(folios.instrumentId, id), isNull(trades.deletedAt)))
      .orderBy(desc(trades.date), desc(trades.id)),
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        amount: transactions.amount,
        currency: transactions.currency,
        accountName: accounts.name,
        status: transactions.status,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          eq(transactions.instrumentId, id),
          eq(transactions.type, 'income'),
          isNull(transactions.deletedAt),
        ),
      )
      .orderBy(desc(transactions.date)),
    // Its stored month-end prices (SPEC v0.42): the latest ones, shown oldest first.
    db
      .select({
        month: monthPrices.month,
        price: monthPrices.price,
        priceDate: monthPrices.priceDate,
        source: monthPrices.source,
      })
      .from(monthPrices)
      .where(and(eq(monthPrices.instrumentId, id), isNull(monthPrices.deletedAt)))
      .orderBy(desc(monthPrices.month))
      .limit(MONTH_END_PRICES_SHOWN),
  ]);

  const source = (t: {
    transactionId: string | null;
    importBatchId: string | null;
  }): TradeSource => (t.transactionId ? 'transaction' : t.importBatchId ? 'imported' : 'manual');
  const dividends: DividendView[] = dividendRows;
  return {
    instrument: {
      id: row.id,
      type: row.type,
      name: row.name,
      symbol: row.symbol,
      amfiCode: row.amfiCode,
      isin: row.isin,
      sector: row.sector,
      currency: row.currency,
      notes: row.notes,
      archivedAt: row.archivedAt,
      imported: row.importBatchId !== null,
    },
    holding: holding!,
    folioNumbers: Object.fromEntries(loaded.folioNumbers),
    price: loaded.prices.get(id) ?? null,
    trades: tradeRows
      // A trade whose transaction was deleted is deleted with it; skip any left behind.
      .filter((t) => !t.transactionId || (t.transactionStatus && !t.transactionDeleted))
      .map(({ importBatchId, transactionDeleted: _, ...t }) => ({
        ...t,
        source: source({ transactionId: t.transactionId, importBatchId }),
        transactionStatus: t.transactionStatus ?? null,
        counted: !t.transactionId || t.transactionStatus === 'confirmed',
      })),
    dividends,
    dividendsTotal: dividends
      .filter((d) => d.status === 'confirmed' && d.currency === row.currency)
      .reduce((sum, d) => sum + d.amount, 0),
    monthEndPrices: monthPriceRows.reverse(),
    monthEnd: loaded.options.monthEnd ?? null,
    periods: loaded.options.periods ?? null,
  };
}

instrumentsRoute.get('/:id', async (c) => {
  const db = getDb(c.env.DB);
  return c.json(await instrumentDetail(db, c.req.param('id')));
});

/** Add an instrument with its first folio (SPEC v0.13). */
instrumentsRoute.post('/', validate('json', InstrumentCreateSchema), async (c) => {
  const { platform, folioNumber, ...input } = c.req.valid('json');
  const draft = {
    ...input,
    symbol: input.type === 'equity' ? (input.symbol ?? null) : null,
    amfiCode: input.type === 'mf' ? (input.amfiCode ?? null) : null,
  };
  validateInstrument(draft);
  const db = getDb(c.env.DB);
  await assertUnique(db, draft);
  const now = nowIso();
  const id = input.id ?? newId();
  const stamps = { createdAt: now, updatedAt: now, deletedAt: null, importBatchId: null };
  await db.batch([
    db.insert(instruments).values({
      ...draft,
      id,
      isin: null,
      archivedAt: null,
      ...stamps,
    }),
    db.insert(folios).values({
      id: newId(),
      instrumentId: id,
      platform,
      folioNumber,
      status: 'active',
      notes: null,
      ...stamps,
    }),
  ]);
  return c.json(await instrumentDetail(db, id), 201);
});

/** Edit an instrument's name, identifier, sector or notes; its type and currency stay. */
instrumentsRoute.patch('/:id', validate('json', InstrumentUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findInstrument(db, c.req.param('id'));
  const merged = {
    type: existing.type,
    name: input.name ?? existing.name,
    symbol: existing.type === 'equity' ? (input.symbol ?? existing.symbol) : null,
    amfiCode: existing.type === 'mf' ? (input.amfiCode ?? existing.amfiCode) : null,
    sector: input.sector !== undefined ? input.sector : existing.sector,
    notes: input.notes !== undefined ? input.notes : existing.notes,
  };
  validateInstrument(merged);
  await assertUnique(db, merged, existing.id);
  const { type: _, ...values } = merged;
  await db
    .update(instruments)
    .set({ ...values, updatedAt: nowIso() })
    .where(eq(instruments.id, existing.id));
  return c.json(await instrumentDetail(db, existing.id));
});

/**
 * Archive (R15: never deleted) only when nothing is held: no units and no pending buys, counted
 * or still pending as transactions (SPEC v0.13).
 */
instrumentsRoute.post('/:id/archive', async (c) => {
  const db = getDb(c.env.DB);
  const existing = await findInstrument(db, c.req.param('id'));
  if (existing.archivedAt) return c.json(await instrumentDetail(db, existing.id));
  const live = await db
    .select({
      id: trades.id,
      date: trades.date,
      kind: trades.kind,
      adjustmentKind: trades.adjustmentKind,
      quantity: trades.quantity,
      price: trades.price,
      amount: trades.amount,
      charges: trades.charges,
      folioId: trades.folioId,
      transactionId: trades.transactionId,
    })
    .from(trades)
    .innerJoin(folios, eq(folios.id, trades.folioId))
    .where(and(eq(folios.instrumentId, existing.id), countedTrade));
  const byFolio = new Map<string, TradeInput[]>();
  for (const t of live) byFolio.set(t.folioId, [...(byFolio.get(t.folioId) ?? []), t]);
  const held = [...byFolio.values()].some((list) => {
    const p = positionFromTrades(list);
    return p.quantity > 0 || p.pendingBuys > 0;
  });
  if (held) throw validationError(`${existing.name} is still held: sell it first`);
  const [waiting] = await db
    .select({ n: sql<number>`count(*)` })
    .from(transactions)
    .where(
      and(
        eq(transactions.instrumentId, existing.id),
        eq(transactions.status, 'pending'),
        isNull(transactions.deletedAt),
      ),
    );
  if ((waiting?.n ?? 0) > 0) {
    throw validationError(
      `${existing.name} has pending transactions: confirm or delete them first`,
    );
  }
  const now = nowIso();
  await db
    .update(instruments)
    .set({ archivedAt: now, updatedAt: now })
    .where(eq(instruments.id, existing.id));
  return c.json(await instrumentDetail(db, existing.id));
});

instrumentsRoute.post('/:id/unarchive', async (c) => {
  const db = getDb(c.env.DB);
  const existing = await findInstrument(db, c.req.param('id'));
  await db
    .update(instruments)
    .set({ archivedAt: null, updatedAt: nowIso() })
    .where(eq(instruments.id, existing.id));
  return c.json(await instrumentDetail(db, existing.id));
});

/** A price entered by the owner: it becomes the current price, whatever its date (SPEC v0.17). */
instrumentsRoute.put('/:id/price', validate('json', PriceSetSchema), async (c) => {
  const { date, price } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findInstrument(db, c.req.param('id'));
  const now = nowIso();
  await db
    .insert(prices)
    .values({
      id: newId(),
      instrumentId: existing.id,
      date,
      price,
      source: 'manual',
      importBatchId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    .onConflictDoUpdate({
      target: prices.instrumentId,
      targetWhere: sql`${prices.deletedAt} IS NULL`,
      set: { date, price, source: 'manual', importBatchId: null, updatedAt: now },
    });
  return c.json(await instrumentDetail(db, existing.id));
});
