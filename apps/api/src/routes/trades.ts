/**
 * Trades entered without a transaction (SPEC §6.6 "Portfolio screen", v0.13): an opening
 * position, a split or bonus, a correction (a demerger one, v0.18), or a holding set to a
 * quantity and cost (stored as the correction that gets there, v0.14, Phase 8.6). Buys and sells are investments and redemptions
 * instead; imported trades are read-only. Every change keeps later sells covered and leaves the
 * booked profit of months locked in the app unchanged.
 */
import {
  ManualTradeSchema,
  conflict,
  manualTradeRow,
  newId,
  notFound,
  nowIso,
  validationError,
  type ManualTradeInput,
  type TradeInput,
} from '@mm/core';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { folios, instruments, trades, type TradeRow } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { assertFolioChange, folioTrades } from '../lib/trades';
import { validate } from '../lib/validator';

export const tradesRoute = new Hono<AppEnv>();

async function folioWithInstrument(db: Db, folioId: string) {
  const [row] = await db
    .select({
      folioId: folios.id,
      type: instruments.type,
      currency: instruments.currency,
      name: instruments.name,
      archivedAt: instruments.archivedAt,
    })
    .from(folios)
    .innerJoin(instruments, eq(instruments.id, folios.instrumentId))
    .where(and(eq(folios.id, folioId), isNull(folios.deletedAt), isNull(instruments.deletedAt)));
  if (!row) throw validationError('Holding not found', 'folioId');
  return row;
}

/** A trade that can be changed here: live, not from a transaction, not imported. */
async function findManualTrade(db: Db, id: string): Promise<TradeRow> {
  const row = await db.query.trades.findFirst({
    where: and(eq(trades.id, id), isNull(trades.deletedAt)),
  });
  if (!row) throw notFound('Trade not found');
  if (row.transactionId) {
    throw conflict('This trade belongs to an investment or redemption: change it there');
  }
  if (row.importBatchId) {
    throw conflict(
      'This trade came from the portfolio import: add a correction or set the holding instead',
    );
  }
  return row;
}

/** The row to store and the folio's trades before and after it. */
async function plan(db: Db, input: ManualTradeInput, id: string, replacing?: string) {
  const instrument = await folioWithInstrument(db, input.folioId);
  if (instrument.archivedAt) throw validationError(`${instrument.name} is archived`, 'folioId');
  const before = await folioTrades(db, input.folioId);
  const others = before.filter((t) => t.id !== replacing);
  const row = manualTradeRow(input, others, instrument);
  const next: TradeInput = { id, date: input.date, charges: null, ...row };
  await assertFolioChange(db, input.folioId, before, [...others, next]);
  return row;
}

tradesRoute.post('/', validate('json', ManualTradeSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const id = newId();
  const row = await plan(db, input, id);
  const now = nowIso();
  await db.insert(trades).values({
    ...row,
    id,
    folioId: input.folioId,
    date: input.date,
    charges: null,
    transactionId: null,
    importBatchId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });
  return c.json({ id }, 201);
});

/** Replace a trade entered here (the whole entry is sent again; its holding stays the same). */
tradesRoute.patch('/:id', validate('json', ManualTradeSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findManualTrade(db, c.req.param('id'));
  if (input.folioId !== existing.folioId) {
    throw validationError(
      "A trade can't move to another holding: delete it and add it there",
      'folioId',
    );
  }
  const row = await plan(db, input, existing.id, existing.id);
  await db
    .update(trades)
    .set({ ...row, date: input.date, updatedAt: nowIso() })
    .where(eq(trades.id, existing.id));
  return c.json({ id: existing.id });
});

/** Soft delete (R15). */
tradesRoute.delete('/:id', async (c) => {
  const db = getDb(c.env.DB);
  const existing = await findManualTrade(db, c.req.param('id'));
  const before = await folioTrades(db, existing.folioId);
  await assertFolioChange(
    db,
    existing.folioId,
    before,
    before.filter((t) => t.id !== existing.id),
  );
  const now = nowIso();
  await db.update(trades).set({ deletedAt: now, updatedAt: now }).where(eq(trades.id, existing.id));
  return c.body(null, 204);
});
