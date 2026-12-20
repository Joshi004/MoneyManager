import {
  AccountCloseSchema,
  AccountCreateSchema,
  AccountUpdateSchema,
  UpdateValueSchema,
  accountBalance,
  balancesFor,
  newId,
  notFound,
  nowIso,
  todayLocal,
  validateAccountDigits,
  validateAccountUpdate,
  validationError,
  type DigitAccount,
  valueUpdate,
} from '@mm/core';
import { and, eq, isNull, lte, min, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { accounts, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { baseBalance, loadRates, resolveBase } from '../lib/fx';
import { loadTransaction } from '../lib/labels';
import { readSettings } from '../lib/settings';
import { assertMonthsOpen, assertNoLockedFrom } from '../lib/months';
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

/** Every account's digit fields, for the digit rules (SPEC §6.1, v0.24). */
function loadDigitAccounts(db: Db): Promise<DigitAccount[]> {
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      institution: accounts.institution,
      last4: accounts.last4,
      cards: accounts.cards,
      status: accounts.status,
    })
    .from(accounts)
    .where(isNull(accounts.deletedAt));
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
  const id = input.id ?? newId();
  validateAccountDigits({ ...input, id, status: 'active' }, await loadDigitAccounts(db));
  const now = nowIso();
  const [row] = await db
    .insert(accounts)
    .values({
      ...input,
      id,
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
  const given = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  validateAccountDigits({ ...account, ...given }, await loadDigitAccounts(db));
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

/**
 * Update value (SPEC §6.1, v0.21): the account's right balance on a date, with the reason. The
 * difference to the app's balance that day is recorded as one adjustment: "Unaccounted" on a
 * Total Cash account, "Value change" on an `other` one. Valued at the current rate, as any
 * transaction saved today.
 */
accountsRoute.post('/:id/value', validate('json', UpdateValueSchema), async (c) => {
  const { date, balance, note } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  if (account.status !== 'active') throw validationError(`Reopen ${account.name} first`);
  if (account.hideBalance) throw validationError(`${account.name} has no balance to update`);
  if (date < account.openingDate) {
    throw validationError(
      `${account.name} opened on ${account.openingDate}: pick a later date`,
      'date',
    );
  }
  await assertMonthsOpen(db, [date]);
  const txns = await db
    .select({
      type: transactions.type,
      status: transactions.status,
      date: transactions.date,
      accountId: transactions.accountId,
      counterAccountId: transactions.counterAccountId,
      amount: transactions.amount,
      counterAmount: transactions.counterAmount,
      deletedAt: transactions.deletedAt,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.status, 'confirmed'),
        isNull(transactions.deletedAt),
        lte(transactions.date, date),
        or(eq(transactions.accountId, account.id), eq(transactions.counterAccountId, account.id)),
      ),
    );
  const update = valueUpdate(account.type, accountBalance(account, txns, date), balance);
  const { baseCurrency } = await readSettings(db);
  const base = await resolveBase(
    db,
    c.env,
    baseCurrency,
    { currency: account.currency, amount: update.amount, counterAmount: null },
    {},
  );
  const now = nowIso();
  const id = newId();
  await db.insert(transactions).values({
    id,
    date,
    type: update.type,
    status: 'confirmed',
    source: 'manual',
    accountId: account.id,
    currency: account.currency,
    amount: update.amount,
    categoryId: update.categoryId,
    note,
    ...base,
    isAdjustment: true,
    createdAt: now,
    updatedAt: now,
  });
  return c.json(await loadTransaction(db, id), 201);
});

accountsRoute.post('/:id/reopen', async (c) => {
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  if (account.status === 'active') return c.json(account);
  validateAccountDigits({ ...account, status: 'active' }, await loadDigitAccounts(db));
  const [row] = await db
    .update(accounts)
    .set({ status: 'active', closedOn: null, updatedAt: nowIso() })
    .where(eq(accounts.id, account.id))
    .returning();
  return c.json(row!);
});
