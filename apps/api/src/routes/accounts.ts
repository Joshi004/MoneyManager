import {
  AccountCloseSchema,
  AccountCreateSchema,
  AccountUpdateSchema,
  balancesFor,
  newId,
  notFound,
  nowIso,
  todayLocal,
  validateAccountUpdate,
} from '@mm/core';
import { and, eq, isNull, min, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { accounts, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { baseBalance, loadRates } from '../lib/fx';
import { readSettings } from '../lib/settings';
import { assertNoLockedFrom } from '../lib/months';
import { loadBalanceTransactions } from '../lib/queries';
import { validate } from '../lib/validator';

export const accountsRoute = new Hono<AppEnv>();

async function findAccount(db: Db, id: string) {
  const row = await db.query.accounts.findFirst({
    where: and(eq(accounts.id, id), isNull(accounts.deletedAt)),
  });
  if (!row) throw notFound('Account not found');
  return row;
}

/**
 * All accounts (active and closed) with their current balance, and its base-currency equivalent
 * at the latest stored rates (`baseBalance`, null without a rate; `rateDate`).
 */
accountsRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const [rows, balanceTxns, latest, settings] = await Promise.all([
    db
      .select()
      .from(accounts)
      .where(isNull(accounts.deletedAt))
      .orderBy(accounts.status, accounts.name),
    loadBalanceTransactions(db),
    loadRates(db),
    readSettings(db),
  ]);
  const balances = balancesFor(rows, balanceTxns);
  return c.json(
    rows.map((a) => {
      const balance = balances.get(a.id) ?? a.openingBalance;
      return { ...a, balance, ...baseBalance(balance, a.currency, settings.baseCurrency, latest) };
    }),
  );
});

accountsRoute.post('/', validate('json', AccountCreateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const now = nowIso();
  const [row] = await db
    .insert(accounts)
    .values({
      ...input,
      id: input.id ?? newId(),
      status: 'active',
      closedOn: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    .returning();
  return c.json({ ...row!, balance: row!.openingBalance }, 201);
});

accountsRoute.patch('/:id', validate('json', AccountUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));

  const touches = or(
    eq(transactions.accountId, account.id),
    eq(transactions.counterAccountId, account.id),
  );
  const [usage] = await db
    .select({ count: sql<number>`count(*)`, earliest: min(transactions.date) })
    .from(transactions)
    .where(and(touches, isNull(transactions.deletedAt)));
  validateAccountUpdate(account, input, {
    transactionCount: usage?.count ?? 0,
    earliestTransactionDate: usage?.earliest ?? null,
  });
  // A change to the opening balance or date would alter every month after it (SPEC §6.4).
  const openingChanged =
    (input.openingBalance !== undefined && input.openingBalance !== account.openingBalance) ||
    (input.openingDate !== undefined && input.openingDate !== account.openingDate);
  if (openingChanged) {
    const from = [account.openingDate, input.openingDate ?? account.openingDate].sort()[0]!;
    await assertNoLockedFrom(db, from.slice(0, 7));
  }

  const [row] = await db
    .update(accounts)
    .set({ ...input, updatedAt: nowIso() })
    .where(eq(accounts.id, account.id))
    .returning();
  return c.json(row!);
});

/** Close an account: hidden from active lists and quick-add; history stays intact. */
accountsRoute.post('/:id/close', async (c) => {
  const body = AccountCloseSchema.parse(await c.req.json().catch(() => ({})));
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  if (account.status === 'closed') return c.json(account);
  const [row] = await db
    .update(accounts)
    .set({ status: 'closed', closedOn: body.closedOn ?? todayLocal(), updatedAt: nowIso() })
    .where(eq(accounts.id, account.id))
    .returning();
  return c.json(row!);
});

accountsRoute.post('/:id/reopen', async (c) => {
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  if (account.status === 'active') return c.json(account);
  const [row] = await db
    .update(accounts)
    .set({ status: 'active', closedOn: null, updatedAt: nowIso() })
    .where(eq(accounts.id, account.id))
    .returning();
  return c.json(row!);
});
