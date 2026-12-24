import {
  AccountBalanceQuerySchema,
  AccountCloseSchema,
  AccountCreateSchema,
  AccountUpdateSchema,
  ResetBalanceSchema,
  ResetBalanceUndoSchema,
  accountBalanceAt,
  addMonths,
  balanceReset,
  balancesFor,
  conflict,
  lockedSince,
  monthLabel,
  newId,
  notFound,
  nowIso,
  openingBlocker,
  todayLocal,
  validateAccountDigits,
  validateAccountUpdate,
  validationError,
  type DigitAccount,
  type ResetBalanceResult,
} from '@mm/core';
import { and, eq, isNull, min, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { accountSnapshots, accounts, monthCloses, transactions } from '../db/schema';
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
    .select({
      count: sql<number>`count(*)`,
      earliest: min(transactions.date),
      parts: sql<number>`count(${transactions.partOfId})`,
    })
    .from(transactions)
    .where(and(touches, isNull(transactions.deletedAt)));
  validateAccountUpdate(account, input, {
    transactionCount: usage?.count ?? 0,
    earliestTransactionDate: usage?.earliest ?? null,
    partCount: usage?.parts ?? 0,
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

type AccountRow = Awaited<ReturnType<typeof findAccount>>;

/** What `accountBalanceAt` needs besides the date (SPEC §6.1, v0.54). */
async function loadBalanceFacts(db: Db, account: AccountRow) {
  const [txns, snapshots, closes] = await Promise.all([
    db
      .select({
        id: transactions.id,
        type: transactions.type,
        status: transactions.status,
        date: transactions.date,
        accountId: transactions.accountId,
        counterAccountId: transactions.counterAccountId,
        amount: transactions.amount,
        counterAmount: transactions.counterAmount,
        note: transactions.note,
        isAdjustment: transactions.isAdjustment,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.status, 'confirmed'),
          isNull(transactions.deletedAt),
          or(eq(transactions.accountId, account.id), eq(transactions.counterAccountId, account.id)),
        ),
      ),
    db
      .select({
        month: accountSnapshots.month,
        balance: accountSnapshots.balance,
        corrected: accountSnapshots.correctedBalance,
      })
      .from(accountSnapshots)
      .where(and(eq(accountSnapshots.accountId, account.id), isNull(accountSnapshots.deletedAt))),
    db
      .select({ month: monthCloses.month, status: monthCloses.status, kind: monthCloses.kind })
      .from(monthCloses)
      .where(isNull(monthCloses.deletedAt)),
  ]);
  return { account, transactions: txns, snapshots, closes };
}

/** Store an imported account's live starting balance; null takes it away (SPEC §6.1, v0.59). */
const setStart = (db: Db, accountId: string, month: string, balance: number | null, now: string) =>
  db
    .update(accountSnapshots)
    .set({ correctedBalance: balance, updatedAt: now })
    .where(and(eq(accountSnapshots.accountId, accountId), eq(accountSnapshots.month, month)));

/** The balance at the end of a date, split as Reset balance would (SPEC §6.1, v0.54). */
accountsRoute.get('/:id/balance', validate('query', AccountBalanceQuerySchema), async (c) => {
  const { date } = c.req.valid('query');
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  return c.json(accountBalanceAt({ ...(await loadBalanceFacts(db, account)), date }));
});

/**
 * Reset balance, "Update value" on an `other` account (SPEC §6.1, v0.54): the account's right
 * balance on a date, with the reason. What corrects the opening balance and what becomes one
 * adjustment is decided by `balanceReset` in core; both are written together. The adjustment is
 * valued at the current rate, as any transaction saved today.
 */
accountsRoute.post('/:id/value', validate('json', ResetBalanceSchema), async (c) => {
  const { date, balance, note, mode, expectedLedger } = c.req.valid('json');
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
  const at = accountBalanceAt({ ...(await loadBalanceFacts(db, account)), date });
  const { openingChange, start, adjustment, problem } = balanceReset({
    accountType: account.type,
    at,
    target: balance,
    mode,
  });
  if (at.month === 'locked' && problem) throw conflict(problem.message, 'date');
  if (expectedLedger !== undefined && expectedLedger !== at.ledger) {
    throw conflict(
      `${account.name}'s balance in the app has changed since. Check the new figures and save again.`,
      'expectedLedger',
    );
  }
  if (openingChange === 0 && !adjustment && !start) {
    throw validationError('The account already has this balance', 'balance');
  }
  if (problem) throw conflict(problem.message, 'balance');

  const now = nowIso();
  const openingBalance = account.openingBalance + openingChange;
  const corrected = db
    .update(accounts)
    .set({ openingBalance, updatedAt: now })
    .where(and(eq(accounts.id, account.id), eq(accounts.openingBalance, account.openingBalance)));
  if (!adjustment) {
    await db.batch(
      start ? [corrected, setStart(db, account.id, start.month, start.balance, now)] : [corrected],
    );
    const result: ResetBalanceResult = { openingChange, openingBalance, start, transaction: null };
    return c.json(result, 201);
  }

  const { baseCurrency } = await readSettings(db);
  const base = await resolveBase(
    db,
    c.env,
    baseCurrency,
    { currency: account.currency, amount: adjustment.amount, counterAmount: null },
    {},
  );
  const id = newId();
  const recorded = db.insert(transactions).values({
    id,
    date,
    type: adjustment.type,
    status: 'confirmed',
    source: 'manual',
    accountId: account.id,
    currency: account.currency,
    amount: adjustment.amount,
    categoryId: adjustment.categoryId,
    note,
    ...base,
    isAdjustment: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.batch(openingChange === 0 ? [recorded] : [recorded, corrected]);
  const transaction = (await loadTransaction(db, id))!;
  const result: ResetBalanceResult = { openingChange, openingBalance, start, transaction };
  return c.json(result, 201);
});

/**
 * Undo a reset: deletes its adjustment and takes the correction off the opening balance and off an
 * imported account's live starting balance (which never comes with an adjustment). Refused
 * (409) when either was changed since, or when a month locked since rests on them.
 */
accountsRoute.post('/:id/value/undo', validate('json', ResetBalanceUndoSchema), async (c) => {
  const { transactionId, openingChange, openingBalance, start } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const account = await findAccount(db, c.req.param('id'));
  const now = nowIso();
  const restored = db
    .update(accounts)
    .set({ openingBalance: openingBalance - openingChange, updatedAt: now })
    .where(and(eq(accounts.id, account.id), eq(accounts.openingBalance, openingBalance)));
  if (openingChange !== 0 || start) {
    if (account.openingBalance !== openingBalance) {
      throw conflict(
        `${account.name}'s starting balance was changed since, so nothing was undone.`,
      );
    }
    const facts = await loadBalanceFacts(db, account);
    const stored = facts.snapshots.find((s) => s.month === start?.month);
    if (start && stored?.corrected !== start.balance) {
      throw conflict(
        `${account.name}'s starting balance was changed since, so nothing was undone.`,
      );
    }
    const blocker =
      openingBlocker(facts) ?? (start && lockedSince(facts.closes, addMonths(start.month, 1)));
    if (blocker) {
      throw conflict(`${monthLabel(blocker)} was locked since, so nothing was undone.`);
    }
    if (transactionId === null) {
      await db.batch(
        start ? [restored, setStart(db, account.id, start.month, start.previous, now)] : [restored],
      );
      return c.body(null, 204);
    }
  }

  const txn = await db.query.transactions.findFirst({
    where: and(
      eq(transactions.id, transactionId!),
      eq(transactions.accountId, account.id),
      eq(transactions.isAdjustment, true),
    ),
  });
  if (!txn) throw notFound('Adjustment not found');
  // An edit of any kind moves `updated_at`; the reset saved both times equal.
  if (txn.deletedAt !== null || txn.updatedAt !== txn.createdAt) {
    throw conflict('The adjustment was edited or deleted since, so nothing was undone.');
  }
  await assertMonthsOpen(db, [txn.date]);
  const removed = db
    .update(transactions)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(transactions.id, txn.id));
  await db.batch(openingChange === 0 ? [removed] : [removed, restored]);
  return c.body(null, 204);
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
