import {
  TransactionCreateSchema,
  TransactionQuerySchema,
  TransactionUpdateSchema,
  newId,
  normalizeTxnDraft,
  notFound,
  nowIso,
  validateTransaction,
  type TxnDraft,
} from '@mm/core';
import { and, desc, eq, inArray, isNull, like, or, sql, type Column, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { accounts, categories, transactions, type TransactionRow } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { validate } from '../lib/validator';

export const transactionsRoute = new Hono<AppEnv>();

async function findTransaction(db: Db, id: string) {
  const row = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, id), isNull(transactions.deletedAt)),
  });
  if (!row) throw notFound('Transaction not found');
  return row;
}

/** Load what the business rules need and run them (packages/core validate.ts). */
async function checkRules(db: Db, draft: TxnDraft, previous?: TransactionRow) {
  const [account, counterAccount, category] = await Promise.all([
    db.query.accounts.findFirst({ where: eq(accounts.id, draft.accountId) }),
    draft.counterAccountId
      ? db.query.accounts.findFirst({ where: eq(accounts.id, draft.counterAccountId) })
      : undefined,
    draft.categoryId
      ? db.query.categories.findFirst({ where: eq(categories.id, draft.categoryId) })
      : undefined,
  ]);
  validateTransaction(draft, { account, counterAccount, category, previous });
  // validateTransaction throws when the account is missing.
  return account!;
}

/** Escape LIKE wildcards so a search for "50%" means the literal text. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

transactionsRoute.get('/', validate('query', TransactionQuerySchema), async (c) => {
  const query = c.req.valid('query');
  const db = getDb(c.env.DB);
  const filters: (SQL | undefined)[] = [isNull(transactions.deletedAt)];

  if (query.month) filters.push(like(transactions.date, `${query.month}-%`));
  if (query.type) filters.push(eq(transactions.type, query.type));
  if (query.accountId) {
    filters.push(
      or(
        eq(transactions.accountId, query.accountId),
        eq(transactions.counterAccountId, query.accountId),
      ),
    );
  }
  if (query.categoryId) {
    const children = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.parentId, query.categoryId));
    filters.push(
      inArray(transactions.categoryId, [query.categoryId, ...children.map((r) => r.id)]),
    );
  }
  if (query.q) {
    const term = likeTerm(query.q);
    filters.push(or(sqlLike(transactions.merchant, term), sqlLike(transactions.note, term)));
  }

  const base = db
    .select()
    .from(transactions)
    .where(and(...filters))
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id));
  const rows = query.limit ? await base.limit(query.limit) : await base;
  return c.json(rows);
});

transactionsRoute.get('/:id', async (c) => {
  const db = getDb(c.env.DB);
  return c.json(await findTransaction(db, c.req.param('id')));
});

transactionsRoute.post('/', validate('json', TransactionCreateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const draft = normalizeTxnDraft({
    ...input,
    counterAccountId: input.counterAccountId ?? null,
    categoryId: input.categoryId ?? null,
  });
  const account = await checkRules(db, draft);
  const now = nowIso();
  const [row] = await db
    .insert(transactions)
    .values({
      ...draft,
      id: input.id ?? newId(),
      currency: account.currency,
      counterAmount: draft.type === 'transfer' ? draft.amount : null,
      isAdjustment: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    .returning();
  return c.json(row!, 201);
});

transactionsRoute.patch('/:id', validate('json', TransactionUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));

  // Merge the update into the stored row; `undefined` means "unchanged", `null` clears.
  const merged = { ...existing };
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  const draft = normalizeTxnDraft(merged);
  const account = await checkRules(db, draft, existing);

  const [row] = await db
    .update(transactions)
    .set({
      date: draft.date,
      type: draft.type,
      status: draft.status,
      accountId: draft.accountId,
      counterAccountId: draft.counterAccountId,
      categoryId: draft.categoryId,
      amount: draft.amount,
      currency: account.currency,
      counterAmount: draft.type === 'transfer' ? draft.amount : null,
      merchant: draft.merchant,
      note: draft.note,
      refNo: draft.refNo,
      location: draft.location,
      updatedAt: nowIso(),
    })
    .where(eq(transactions.id, existing.id))
    .returning();
  return c.json(row!);
});

/** Soft delete (R15): the row stays, with deleted_at set. */
transactionsRoute.delete('/:id', async (c) => {
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));
  const now = nowIso();
  await db
    .update(transactions)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(transactions.id, existing.id));
  return c.body(null, 204);
});

/** LIKE with an explicit escape character; case-insensitive for ASCII (SQLite default). */
function sqlLike(column: Column, term: string): SQL {
  return sql`${column} LIKE ${term} ESCAPE '\\'`;
}
