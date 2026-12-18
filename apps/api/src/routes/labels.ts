/** Labels for trips and events (SPEC §6.2). Labels never change totals. */
import { LabelCreateSchema, conflict, newId, notFound, nowIso } from '@mm/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { labels } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { validate } from '../lib/validator';

export const labelsRoute = new Hono<AppEnv>();

const live = isNull(labels.deletedAt);

labelsRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select()
    .from(labels)
    .where(live)
    .orderBy(sql`lower(${labels.name})`);
  return c.json(rows);
});

labelsRoute.post('/', validate('json', LabelCreateSchema), async (c) => {
  const { id, name } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const [existing] = await db
    .select({ id: labels.id })
    .from(labels)
    .where(and(live, sql`lower(${labels.name}) = lower(${name})`));
  if (existing) throw conflict(`A label named “${name}” already exists`, 'name');
  const now = nowIso();
  const [row] = await db
    .insert(labels)
    .values({ id: id ?? newId(), name, createdAt: now, updatedAt: now })
    .returning();
  return c.json(row!, 201);
});

/** Soft delete (R15): the label disappears from every transaction; the links stay stored. */
labelsRoute.delete('/:id', async (c) => {
  const db = getDb(c.env.DB);
  const now = nowIso();
  const [row] = await db
    .update(labels)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(labels.id, c.req.param('id')), live))
    .returning({ id: labels.id });
  if (!row) throw notFound('Label not found');
  return c.body(null, 204);
});
