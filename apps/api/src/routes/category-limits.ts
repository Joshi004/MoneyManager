import {
  CategoryLimitHistoryQuerySchema,
  CategoryLimitPutSchema,
  CategoryLimitsQuerySchema,
  limitForMonth,
  limitWrites,
  monthLabel,
  newId,
  notFound,
  nowIso,
  validationError,
  type CategoryLimit,
  type CategoryLimitHistoryResponse,
  type CategoryLimitsResponse,
  type LimitValues,
} from '@mm/core';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { categories, categoryLimits, type CategoryLimitRow } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { resolveBase } from '../lib/fx';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

/**
 * Budgets (SPEC §6.11, UX_PLAN U5): monthly limits per top-level category, as dated rows carried
 * forward (core `limitForMonth`). The pace and the month's figures are worked out in the app.
 */
export const categoryLimitsRoute = new Hono<AppEnv>();

const toLimit = (r: CategoryLimitRow): CategoryLimit => ({
  id: r.id,
  categoryId: r.categoryId,
  startMonth: r.startMonth,
  amount: r.amount,
  currency: r.currency,
  baseAmount: r.baseAmount,
  baseRate: r.baseRate,
  pacing: r.pacing,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const liveRows = (db: Db, categoryId?: string) =>
  db
    .select()
    .from(categoryLimits)
    .where(
      and(
        isNull(categoryLimits.deletedAt),
        categoryId ? eq(categoryLimits.categoryId, categoryId) : undefined,
      ),
    )
    .orderBy(desc(categoryLimits.startMonth));

/**
 * The earliest month a limit can be changed in: the current month. Taken from yesterday in UTC,
 * so a device ahead of UTC (India, the UAE) can still change its own current month on the 1st.
 */
function earliestEditableMonth(now: Date = new Date()): string {
  return new Date(now.getTime() - 86_400_000).toISOString().slice(0, 7);
}

/** The limits in effect in a month: one per category that has one (no-limit rows left out). */
categoryLimitsRoute.get('/', validate('query', CategoryLimitsQuerySchema), async (c) => {
  const { month } = c.req.valid('query');
  const db = getDb(c.env.DB);
  const [rows, settings] = await Promise.all([liveRows(db), readSettings(db)]);
  const limits: CategoryLimit[] = [];
  for (const categoryId of new Set(rows.map((r) => r.categoryId))) {
    const row = limitForMonth(rows, categoryId, month);
    if (row && row.amount !== null) limits.push(toLimit(row));
  }
  return c.json({
    month,
    baseCurrency: settings.baseCurrency,
    limits,
  } satisfies CategoryLimitsResponse);
});

/** Every row of one category, newest month first: the history in the edit sheet. */
categoryLimitsRoute.get(
  '/history',
  validate('query', CategoryLimitHistoryQuerySchema),
  async (c) => {
    const { categoryId } = c.req.valid('query');
    const rows = await liveRows(getDb(c.env.DB), categoryId);
    return c.json({ categoryId, limits: rows.map(toLimit) } satisfies CategoryLimitHistoryResponse);
  },
);

/**
 * Set, change or remove a category's limit from a month (`from_month`), or for that month only
 * (`only_month`). A limit in another currency is converted once, here, by the rate rule of
 * SPEC §6.3: the rate given, else the current one if at most 7 days old. Answers with the
 * category's rows.
 */
categoryLimitsRoute.put('/', validate('json', CategoryLimitPutSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);

  const category = await db.query.categories.findFirst({
    where: and(eq(categories.id, input.categoryId), isNull(categories.deletedAt)),
  });
  if (!category) throw notFound('Category not found');
  if (category.parentId !== null) {
    throw validationError('Limits are set on top-level categories', 'categoryId');
  }
  if (category.kind === 'income') {
    throw validationError('An income category has no spending limit', 'categoryId');
  }
  if (category.isSystem) {
    throw validationError(`"${category.name}" can't have a limit`, 'categoryId');
  }
  if (category.archivedAt) {
    throw validationError(`"${category.name}" is archived`, 'categoryId');
  }
  const earliest = earliestEditableMonth();
  if (input.month < earliest) {
    throw validationError(
      `${monthLabel(input.month)} has passed: change limits from ${monthLabel(earliest)} on`,
      'month',
    );
  }

  const base = (await readSettings(db)).baseCurrency;
  let values: LimitValues;
  if (input.amount === null) {
    values = {
      amount: null,
      currency: input.currency,
      baseAmount: null,
      baseRate: null,
      pacing: input.pacing,
    };
  } else {
    const converted = await resolveBase(
      db,
      c.env,
      base,
      { currency: input.currency, amount: input.amount, counterAmount: null },
      { given: input.baseRate },
    );
    values = {
      amount: input.amount,
      currency: input.currency,
      baseAmount: converted.baseAmount,
      baseRate: converted.baseRate,
      pacing: input.pacing,
    };
  }

  const existing = await liveRows(db, category.id);
  const writes = limitWrites(existing, category.id, input.month, values, input.scope);
  const now = nowIso();
  const [first, ...rest] = writes.map((w) =>
    w.kind === 'update'
      ? db
          .update(categoryLimits)
          .set({ ...w.values, updatedAt: now })
          .where(eq(categoryLimits.id, w.id))
      : db.insert(categoryLimits).values({
          id: newId(),
          categoryId: category.id,
          startMonth: w.startMonth,
          ...w.values,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        }),
  );
  await db.batch([first!, ...rest]);

  const rows = await liveRows(db, category.id);
  return c.json({
    categoryId: category.id,
    limits: rows.map(toLimit),
  } satisfies CategoryLimitHistoryResponse);
});
