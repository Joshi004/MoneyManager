/**
 * Folios (SPEC §6.6, v0.13): where an instrument is held. Add one, rename it, give it a folio
 * number, mark it active or inactive (inactive: still held and counted, no new money goes in).
 */
import {
  FolioCreateSchema,
  FolioUpdateSchema,
  conflict,
  newId,
  notFound,
  nowIso,
  validationError,
} from '@mm/core';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { folios, instruments } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { validate } from '../lib/validator';

export const foliosRoute = new Hono<AppEnv>();

/** 409 when the instrument already has a live folio with this platform (case ignored). */
async function assertPlatformFree(db: Db, instrumentId: string, platform: string, selfId?: string) {
  const other = await db.query.folios.findFirst({
    where: and(
      eq(folios.instrumentId, instrumentId),
      sql`lower(${folios.platform}) = lower(${platform})`,
      isNull(folios.deletedAt),
      selfId ? ne(folios.id, selfId) : undefined,
    ),
  });
  if (other) throw conflict(`There is already a ${other.platform} folio`, 'platform');
}

foliosRoute.post('/', validate('json', FolioCreateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const instrument = await db.query.instruments.findFirst({
    where: and(eq(instruments.id, input.instrumentId), isNull(instruments.deletedAt)),
  });
  if (!instrument) throw notFound('Instrument not found');
  if (instrument.archivedAt) throw validationError(`${instrument.name} is archived`);
  await assertPlatformFree(db, instrument.id, input.platform);
  const now = nowIso();
  const [row] = await db
    .insert(folios)
    .values({
      ...input,
      id: input.id ?? newId(),
      notes: null,
      importBatchId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    .returning();
  return c.json(row!, 201);
});

foliosRoute.patch('/:id', validate('json', FolioUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await db.query.folios.findFirst({
    where: and(eq(folios.id, c.req.param('id')), isNull(folios.deletedAt)),
  });
  if (!existing) throw notFound('Folio not found');
  if (input.platform !== undefined) {
    await assertPlatformFree(db, existing.instrumentId, input.platform, existing.id);
  }
  const [row] = await db
    .update(folios)
    .set({ ...input, updatedAt: nowIso() })
    .where(eq(folios.id, existing.id))
    .returning();
  return c.json(row!);
});
