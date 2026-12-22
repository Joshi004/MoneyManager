import {
  CategoryCreateSchema,
  CategoryOrderSchema,
  CategoryUpdateSchema,
  conflict,
  newId,
  notFound,
  nowIso,
  validateCategoryCreate,
  validateCategoryOrder,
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

/** A category's siblings: the same parent; at the top level, the same kind (or both). */
function siblingsOf(parentId: string | null, kind: string) {
  return and(
    isNull(categories.deletedAt),
    parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId),
    parentId ? undefined : sql`${categories.kind} IN (${kind}, 'both')`,
  );
}

const listCategories = (db: Db) =>
  db
    .select()
    .from(categories)
    .where(isNull(categories.deletedAt))
    .orderBy(categories.isSystem, categories.kind, categories.sortOrder, categories.name);

/** Every category, including archived ones (the UI hides archived ones from pickers). */
categoriesRoute.get('/', async (c) => c.json(await listCategories(getDb(c.env.DB))));

/**
 * A new order for one group of siblings (SPEC §6.2, v0.48): `ids` must be exactly the group's
 * active, non-system categories (else 409); positions are written in one batch, all or nothing.
 * Answers with every category, as `GET /`.
 */
categoriesRoute.put('/order', validate('json', CategoryOrderSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  if (input.parentId) {
    const parent = await findCategory(db, input.parentId);
    if (parent.parentId !== null) throw validationError('Not a top-level category', 'parentId');
  }
  const siblings = await db
    .select()
    .from(categories)
    .where(siblingsOf(input.parentId, input.kind ?? 'expense'));
  validateCategoryOrder(input.ids, siblings);
  const now = nowIso();
  const [first, ...rest] = input.ids.map((id, i) =>
    db.update(categories).set({ sortOrder: i, updatedAt: now }).where(eq(categories.id, id)),
  );
  await db.batch([first!, ...rest]);
  return c.json(await listCategories(db));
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
  const parent = category.parentId ? await findCategory(db, category.parentId) : undefined;
  validateCategoryUpdate(category, input, parent);

  if (input.name !== undefined && input.name.toLowerCase() !== category.name.toLowerCase()) {
    await assertUniqueName(db, input.name, category.parentId, category.kind, category.id);
  }
  const now = nowIso();
  let archivedAt = category.archivedAt;
  if (input.archived === true && !archivedAt) archivedAt = now;
  let sortOrder = input.sortOrder;
  if (input.archived === false && archivedAt) {
    if (parent?.archivedAt) throw validationError(`Unarchive ${parent.name} first`, 'archived');
    archivedAt = null;
    // Restored at the end of its active siblings, so it can't share another's position (v0.48).
    const [last] = await db
      .select({ value: max(categories.sortOrder) })
      .from(categories)
      .where(
        and(
          siblingsOf(category.parentId, category.kind),
          eq(categories.isSystem, false),
          isNull(categories.archivedAt),
          ne(categories.id, category.id),
        ),
      );
    sortOrder ??= (last?.value ?? -1) + 1;
  }

  const [row] = await db
    .update(categories)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(sortOrder !== undefined ? { sortOrder } : {}),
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
