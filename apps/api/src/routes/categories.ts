import {
  CategoryCreateSchema,
  CategoryUpdateSchema,
  conflict,
  newId,
  notFound,
  nowIso,
  validateCategoryCreate,
  validateCategoryUpdate,
  validationError,
} from '@mm/core';
import { and, eq, isNull, max, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { categories } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { validate } from '../lib/validator';

export const categoriesRoute = new Hono<AppEnv>();

async function findCategory(db: Db, id: string) {
  const row = await db.query.categories.findFirst({
    where: and(eq(categories.id, id), isNull(categories.deletedAt)),
  });
  if (!row) throw notFound('Category not found');
  return row;
}

/** Reject a name already used by an active sibling (same parent), case-insensitively. */
async function assertUniqueName(
  db: Db,
  name: string,
  parentId: string | null,
  kind: string,
  exceptId?: string,
) {
  const clash = await db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        isNull(categories.deletedAt),
        isNull(categories.archivedAt),
        sql`lower(${categories.name}) = lower(${name})`,
        parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId),
        parentId ? undefined : sql`${categories.kind} IN (${kind}, 'both')`,
        exceptId ? ne(categories.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (clash.length > 0) throw conflict(`A category called "${name}" already exists`, 'name');
}

/** Every category, including archived ones (the UI hides archived ones from pickers). */
categoriesRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const rows = await db
    .select()
    .from(categories)
    .where(isNull(categories.deletedAt))
    .orderBy(categories.isSystem, categories.kind, categories.sortOrder, categories.name);
  return c.json(rows);
});

categoriesRoute.post('/', validate('json', CategoryCreateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const parentId = input.parentId ?? null;
  const parent = parentId
    ? await db.query.categories.findFirst({ where: eq(categories.id, parentId) })
    : undefined;
  const kind = validateCategoryCreate(input, parent);
  await assertUniqueName(db, input.name, parentId, kind);

  const [last] = await db
    .select({ value: max(categories.sortOrder) })
    .from(categories)
    .where(
      and(
        parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId),
        eq(categories.isSystem, false),
      ),
    );
  const now = nowIso();
  const [row] = await db
    .insert(categories)
    .values({
      id: input.id ?? newId(),
      name: input.name,
      parentId,
      kind,
      isSystem: false,
      archivedAt: null,
      sortOrder: (last?.value ?? -1) + 1,
      icon: input.icon ?? null,
      color: input.color ?? null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    .returning();
  return c.json(row!, 201);
});

/**
 * Rename, restyle (icon, colour; null goes back to the suggestion), archive / unarchive or reorder.
 * Archiving a parent archives its sub-categories too.
 */
categoriesRoute.patch('/:id', validate('json', CategoryUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const category = await findCategory(db, c.req.param('id'));
  validateCategoryUpdate(category, input);

  if (input.name !== undefined && input.name.toLowerCase() !== category.name.toLowerCase()) {
    await assertUniqueName(db, input.name, category.parentId, category.kind, category.id);
  }
  const now = nowIso();
  let archivedAt = category.archivedAt;
  if (input.archived === true && !archivedAt) archivedAt = now;
  if (input.archived === false && archivedAt) {
    if (category.parentId) {
      const parent = await findCategory(db, category.parentId);
      if (parent.archivedAt) throw validationError(`Unarchive ${parent.name} first`, 'archived');
    }
    archivedAt = null;
  }

  const [row] = await db
    .update(categories)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      archivedAt,
      updatedAt: now,
    })
    .where(eq(categories.id, category.id))
    .returning();

  if (input.archived === true && category.parentId === null) {
    await db
      .update(categories)
      .set({ archivedAt: now, updatedAt: now })
      .where(and(eq(categories.parentId, category.id), isNull(categories.archivedAt)));
  }
  return c.json(row!);
});
