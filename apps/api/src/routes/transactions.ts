import {
  TransactionCreateSchema,
  TransactionLabelsSchema,
  TransactionQuerySchema,
  TransactionUnitsSchema,
  TransactionUpdateSchema,
  counterAmountFor,
  foreignSide,
  isTradeType,
  newId,
  normalizeTxnDraft,
  notFound,
  nowIso,
  validateTransaction,
  validationError,
  type TxnDraft,
} from '@mm/core';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lte,
  or,
  sql,
  type Column,
  type SQL,
} from 'drizzle-orm';
import { Hono } from 'hono';
import {
  accounts,
  categories,
  folios,
  instruments,
  transactions,
  type TransactionRow,
} from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { resolveBase } from '../lib/fx';
import {
  hasLabel,
  loadTransaction,
  setTransactionLabels,
  transactionWithLabels,
  withLabels,
} from '../lib/labels';
import { assertMonthsOpen } from '../lib/months';
import { notValueChange } from '../lib/queries';
import { readSettings } from '../lib/settings';
import { liveTradeOf, tradeStatements } from '../lib/trades';
import { validate } from '../lib/validator';

export const transactionsRoute = new Hono<AppEnv>();

async function findTransaction(db: Db, id: string) {
  const row = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, id), isNull(transactions.deletedAt)),
  });
  if (!row) throw notFound('Transaction not found');
  return row;
}

/** The response for one transaction: its stored row plus its labels. */
async function respond(db: Db, id: string) {
  const row = await loadTransaction(db, id);
  if (!row) throw notFound('Transaction not found');
  return row;
}

/**
 * Load what the business rules need and run them (packages/core validate.ts). An investment or
 * redemption takes its instrument from its folio: `draft.instrumentId` is set here.
 */
async function checkRules(db: Db, draft: TxnDraft, previous?: TxnDraft) {
  const folio = draft.folioId
    ? await db.query.folios.findFirst({ where: eq(folios.id, draft.folioId) })
    : undefined;
  if (isTradeType(draft.type)) draft.instrumentId = folio?.instrumentId ?? null;
  const [account, counterAccount, category, instrument] = await Promise.all([
    db.query.accounts.findFirst({ where: eq(accounts.id, draft.accountId) }),
    draft.counterAccountId
      ? db.query.accounts.findFirst({ where: eq(accounts.id, draft.counterAccountId) })
      : undefined,
    draft.categoryId
      ? db.query.categories.findFirst({ where: eq(categories.id, draft.categoryId) })
      : undefined,
    draft.instrumentId
      ? db.query.instruments.findFirst({ where: eq(instruments.id, draft.instrumentId) })
      : undefined,
  ]);
  validateTransaction(draft, { account, counterAccount, category, instrument, folio, previous });
  // validateTransaction throws when the account is missing.
  return { account: account!, counterAccount };
}

/**
 * The derived amounts stored with a transaction: the account's currency, the received amount
 * for transfers, the rate for its foreign side and the base amounts (SPEC §6.3, v0.5).
 * `previous` is the row being edited: its stored rate is kept while its foreign currency is the
 * same and no new rate is given.
 */
async function derivedAmounts(
  db: Db,
  env: AppEnv['Bindings'],
  draft: TxnDraft,
  rules: Awaited<ReturnType<typeof checkRules>>,
  givenRate: number | null | undefined,
  previous?: TransactionRow,
) {
  const { account, counterAccount } = rules;
  const counterAmount = counterAmountFor(draft, account.currency, counterAccount?.currency);
  const { baseCurrency } = await readSettings(db);
  let stored: number | null = null;
  if (previous?.baseRate != null) {
    const previousCounter = previous.counterAccountId
      ? (await db.query.accounts.findFirst({ where: eq(accounts.id, previous.counterAccountId) }))
          ?.currency
      : null;
    const sameForeign =
      foreignSide(previous.currency, previousCounter, baseCurrency) ===
      foreignSide(account.currency, counterAccount?.currency, baseCurrency);
    if (sameForeign) stored = previous.baseRate;
  }
  const base = await resolveBase(
    db,
    env,
    baseCurrency,
    {
      currency: account.currency,
      amount: draft.amount,
      counterCurrency: draft.type === 'transfer' ? counterAccount?.currency : null,
      counterAmount,
    },
    // `null` from the client means "no rate given": use the stored or the current one.
    { given: givenRate ?? null, stored },
  );
  return { currency: account.currency, counterAmount, ...base };
}

/** Escape LIKE wildcards so a search for "50%" means the literal text. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

transactionsRoute.get('/', validate('query', TransactionQuerySchema), async (c) => {
  const query = c.req.valid('query');
  const db = getDb(c.env.DB);
  const filters: (SQL | undefined)[] = [isNull(transactions.deletedAt)];

  if (query.month) filters.push(like(transactions.date, `${query.month}-%`));
  if (query.from) filters.push(gte(transactions.date, query.from));
  if (query.to) filters.push(lte(transactions.date, query.to));
  if (query.type) filters.push(eq(transactions.type, query.type));
  if (query.kind === 'spending') filters.push(inArray(transactions.type, ['expense', 'refund']));
  if (query.kind === 'income') filters.push(eq(transactions.type, 'income'));
  // Drill-downs match the reports: a value change is neither (SPEC v0.21).
  if (query.kind) filters.push(notValueChange);
  if (query.merchant) {
    filters.push(sql`lower(trim(${transactions.merchant})) = ${query.merchant.toLowerCase()}`);
  }
  if (query.label) filters.push(hasLabel(query.label));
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
    .select(transactionWithLabels)
    .from(transactions)
    .where(and(...filters))
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id));
  const rows = query.limit ? await base.limit(query.limit) : await base;
  return c.json(rows.map(withLabels));
});

transactionsRoute.get('/:id', async (c) => {
  const db = getDb(c.env.DB);
  return c.json(await respond(db, c.req.param('id')));
});

transactionsRoute.post('/', validate('json', TransactionCreateSchema), async (c) => {
  const { labelIds, ...input } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const draft = normalizeTxnDraft({
    ...input,
    counterAccountId: input.counterAccountId ?? null,
    counterAmount: input.counterAmount ?? null,
    categoryId: input.categoryId ?? null,
    originalAmount: input.originalAmount ?? null,
    originalCurrency: input.originalCurrency ?? null,
    instrumentId: input.instrumentId ?? null,
    folioId: input.folioId ?? null,
    quantity: input.quantity ?? null,
    charges: input.charges ?? null,
  });
  await assertMonthsOpen(db, [draft.date]);
  const derived = await derivedAmounts(
    db,
    c.env,
    draft,
    await checkRules(db, draft),
    input.baseRate,
  );
  const now = nowIso();
  const id = input.id ?? newId();
  const { folioId, quantity, charges, ...row } = draft;
  // The transaction and its trade are written together (D1 runs a batch as one transaction).
  const trade = await tradeStatements(
    db,
    { ...draft, transactionId: id, currency: derived.currency, folioId, quantity, charges },
    undefined,
    now,
  );
  await db.batch([
    db.insert(transactions).values({
      ...row,
      ...derived,
      amountIsEstimate: draft.amountIsEstimate ?? false,
      id,
      isAdjustment: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }),
    ...trade,
  ]);
  if (labelIds) await setTransactionLabels(db, id, labelIds);
  return c.json(await respond(db, id), 201);
});

transactionsRoute.patch('/:id', validate('json', TransactionUpdateSchema), async (c) => {
  const { labelIds, ...input } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));
  const existingTrade = await liveTradeOf(db, existing.id);
  // The stored row with its trade's fields, as the rules and the merge see it.
  const previous = {
    ...existing,
    folioId: existingTrade?.folioId ?? null,
    quantity: existingTrade?.quantity ?? null,
    charges: existingTrade?.charges ?? null,
  };

  // Merge the update into the stored row; `undefined` means "unchanged", `null` clears.
  const merged = { ...previous };
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  const draft = normalizeTxnDraft(merged);
  // Locked months (SPEC §6.4): neither the old nor the new date may be in one.
  await assertMonthsOpen(db, [existing.date, draft.date]);
  const derived = await derivedAmounts(
    db,
    c.env,
    draft,
    await checkRules(db, draft, previous),
    input.baseRate,
    existing,
  );
  const now = nowIso();
  const trade = await tradeStatements(
    db,
    { ...draft, transactionId: existing.id, currency: derived.currency },
    existingTrade,
    now,
  );

  const [update] = [
    db
      .update(transactions)
      .set({
        date: draft.date,
        type: draft.type,
        status: draft.status,
        accountId: draft.accountId,
        counterAccountId: draft.counterAccountId,
        categoryId: draft.categoryId,
        amount: draft.amount,
        ...derived,
        originalAmount: draft.originalAmount,
        originalCurrency: draft.originalCurrency,
        amountIsEstimate: draft.amountIsEstimate,
        merchant: draft.merchant,
        note: draft.note,
        refNo: draft.refNo,
        location: draft.location,
        instrumentId: draft.instrumentId,
        updatedAt: now,
      })
      .where(eq(transactions.id, existing.id)),
  ];
  await db.batch([update, ...trade]);
  if (labelIds) await setTransactionLabels(db, existing.id, labelIds);
  return c.json(await respond(db, existing.id));
});

/**
 * Replace a transaction's labels. No month-lock check: labels never change totals, so they can
 * change in locked months (SPEC v0.9). Every other field stays lock-checked through PATCH.
 */
transactionsRoute.put('/:id/labels', validate('json', TransactionLabelsSchema), async (c) => {
  const { labelIds } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));
  await setTransactionLabels(db, existing.id, labelIds);
  await db
    .update(transactions)
    .set({ updatedAt: nowIso() })
    .where(eq(transactions.id, existing.id));
  return c.json(await respond(db, existing.id));
});

/**
 * Enter the units of a pending fund buy (SPEC v0.13). Allowed in a locked month, because the
 * units don't change the buy's month; refused when they would change the booked profit of a
 * month locked in the app (a later sell from the same folio), or leave a later sell short.
 */
transactionsRoute.put('/:id/units', validate('json', TransactionUnitsSchema), async (c) => {
  const { quantity } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));
  const trade = await liveTradeOf(db, existing.id);
  if (existing.type !== 'investment' || !trade) {
    throw validationError('Only an investment has units to enter');
  }
  if (trade.quantity !== null) {
    throw validationError('The units are already entered: edit the investment to change them');
  }
  const now = nowIso();
  const statements = await tradeStatements(
    db,
    {
      transactionId: existing.id,
      type: existing.type,
      status: existing.status,
      date: existing.date,
      amount: existing.amount,
      currency: existing.currency,
      folioId: trade.folioId,
      quantity,
      charges: trade.charges,
    },
    trade,
    now,
  );
  await db.batch([
    db.update(transactions).set({ updatedAt: now }).where(eq(transactions.id, existing.id)),
    ...statements,
  ]);
  return c.json(await respond(db, existing.id));
});

/** Soft delete (R15): the row stays, with deleted_at set. */
transactionsRoute.delete('/:id', async (c) => {
  const db = getDb(c.env.DB);
  const existing = await findTransaction(db, c.req.param('id'));
  await assertMonthsOpen(db, [existing.date]);
  const now = nowIso();
  // Its trade goes too, unless a later sell needs the units it bought.
  const trade = await tradeStatements(db, null, await liveTradeOf(db, existing.id), now);
  await db.batch([
    db
      .update(transactions)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(transactions.id, existing.id)),
    ...trade,
  ]);
  return c.body(null, 204);
});

/** LIKE with an explicit escape character; case-insensitive for ASCII (SQLite default). */
function sqlLike(column: Column, term: string): SQL {
  return sql`${column} LIKE ${term} ESCAPE '\\'`;
}
