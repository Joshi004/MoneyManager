/**
 * The trade an investment or redemption carries (SPEC §6.6 "Recording a buy or a sell", v0.12).
 * The trade follows its transaction: created, changed and soft-deleted with it. It holds the
 * folio, quantity and charges whatever the transaction's status, but counts in a holding only
 * while the transaction is confirmed (`countedTrade`). The rules are in packages/core
 * (investment-transactions.ts); this loads rows and builds the statements, which the caller runs
 * in one batch with the transaction's own write.
 */
import {
  addsOversell,
  bookedProfitAffected,
  conflict,
  formatQuantity,
  monthLabel,
  newId,
  quantityHeld,
  realizedBetween,
  tradeForTransaction,
  validationError,
  type TradeInput,
  type TxnStatus,
  type TxnType,
} from '@mm/core';
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import {
  folios,
  instruments,
  monthCloses,
  trades,
  transactions,
  type TradeRow,
} from '../db/schema';
import type { Db } from './db';

/** What a transaction looks like after the change; `null` when it is being deleted. */
export interface TradeTarget {
  transactionId: string;
  type: TxnType;
  status: TxnStatus;
  date: string;
  amount: number;
  currency: string;
  folioId: string | null;
  quantity: number | null;
  charges: number | null;
}

/**
 * A live trade that counts in its holding: an imported one (no transaction), or one whose
 * transaction is confirmed and not deleted. Table-qualified, as Drizzle omits the table name in
 * single-table selects.
 */
export const countedTrade = and(
  isNull(trades.deletedAt),
  sql`(${sql.raw('"trades"."transaction_id"')} IS NULL OR EXISTS (
    SELECT 1 FROM ${transactions} tx
    WHERE tx.id = ${sql.raw('"trades"."transaction_id"')}
      AND tx.status = 'confirmed' AND tx.deleted_at IS NULL
  ))`,
);

/** A transaction's live trade, if it has one. */
export async function liveTradeOf(db: Db, transactionId: string): Promise<TradeRow | undefined> {
  return db.query.trades.findFirst({
    where: and(eq(trades.transactionId, transactionId), isNull(trades.deletedAt)),
  });
}

/** A folio's counted trades, as the calculations need them. */
export async function folioTrades(db: Db, folioId: string): Promise<TradeInput[]> {
  return db
    .select({
      id: trades.id,
      date: trades.date,
      kind: trades.kind,
      adjustmentKind: trades.adjustmentKind,
      quantity: trades.quantity,
      price: trades.price,
      amount: trades.amount,
      charges: trades.charges,
    })
    .from(trades)
    .where(and(eq(trades.folioId, folioId), countedTrade));
}

/**
 * Months locked after a close in the app (SPEC v0.13). Their stored figures include booked
 * profit; imported months keep the sheet's figures, so trades can't change them.
 */
export async function lockedAppMonths(db: Db): Promise<string[]> {
  const rows = await db
    .select({ month: monthCloses.month })
    .from(monthCloses)
    .where(
      and(
        eq(monthCloses.status, 'locked'),
        eq(monthCloses.kind, 'full'),
        isNull(monthCloses.deletedAt),
      ),
    );
  return rows.map((r) => r.month);
}

/**
 * 409 when changing a folio's counted trades from `before` to `after` would change the booked
 * profit of a month locked in the app (SPEC v0.13): a sell from the folio in that month comes
 * after the change.
 */
export async function assertBookedProfitKept(
  db: Db,
  before: readonly TradeInput[],
  after: readonly TradeInput[],
  locked?: readonly string[],
): Promise<void> {
  const month = bookedProfitAffected(before, after, locked ?? (await lockedAppMonths(db)));
  if (month) {
    throw conflict(
      `${monthLabel(month)} is locked, and this change would alter its booked profit (a later sell from this holding). Unlock it first.`,
    );
  }
}

export async function folioLabel(db: Db, folioId: string): Promise<string> {
  const [row] = await db
    .select({ name: instruments.name, platform: folios.platform })
    .from(folios)
    .innerJoin(instruments, eq(instruments.id, folios.instrumentId))
    .where(eq(folios.id, folioId));
  return row ? `${row.name} (${row.platform})` : 'this holding';
}

/**
 * The statements that bring the transaction's trade in line with `target` (none when it has no
 * trade before or after). Throws a validation error when the change would sell units that aren't
 * held: a sell above the holding on its date, or a buy that a later sell needs.
 */
export async function tradeStatements(
  db: Db,
  target: TradeTarget | null,
  existing: TradeRow | undefined,
  now: string,
) {
  const wanted = target?.folioId ? tradeForTransaction(target, target.currency) : null;
  if (!wanted && !existing) return [];
  const id = existing?.id ?? newId();
  const next: TradeInput | null =
    wanted && target ? { id, date: target.date, adjustmentKind: null, ...wanted } : null;
  // After the change the trade counts only if its transaction is confirmed.
  const counts = next !== null && target!.status === 'confirmed';

  // Every folio the change touches: the old trade's and the new one's.
  const folioIds = new Set([existing?.folioId, wanted ? target!.folioId : null]);
  let locked: string[] | undefined;
  for (const folioId of folioIds) {
    if (!folioId) continue;
    const before = await folioTrades(db, folioId);
    const others = before.filter((t) => t.id !== existing?.id);
    const after = counts && target!.folioId === folioId ? [...others, next!] : others;
    if (!addsOversell(before, after)) {
      locked ??= await lockedAppMonths(db);
      await assertBookedProfitKept(db, before, after, locked);
      continue;
    }
    const label = await folioLabel(db, folioId);
    if (counts && next!.kind === 'sell' && target!.folioId === folioId) {
      const held = quantityHeld(others, target!.date);
      throw validationError(
        `That's more than the ${formatQuantity(held)} units held in ${label} on ${target!.date}`,
        'quantity',
      );
    }
    throw validationError(
      `A later sell from ${label} needs these units: change or delete that sell first`,
      counts ? 'quantity' : undefined,
    );
  }

  if (!next) {
    return [
      db.update(trades).set({ deletedAt: now, updatedAt: now }).where(eq(trades.id, existing!.id)),
    ];
  }
  const values = {
    folioId: target!.folioId!,
    date: next.date,
    kind: next.kind,
    adjustmentKind: null,
    quantity: next.quantity,
    price: next.price,
    amount: next.amount,
    charges: next.charges,
    updatedAt: now,
  };
  if (existing) return [db.update(trades).set(values).where(eq(trades.id, existing.id))];
  return [
    db.insert(trades).values({
      ...values,
      id,
      transactionId: target!.transactionId,
      notes: null,
      importBatchId: null,
      createdAt: now,
      deletedAt: null,
    }),
  ];
}

/**
 * Booked profit of a month (SPEC §6.6): the realized P&L of the month's sells, summed over the
 * folios that sold, each from its trades up to the month's end. Only instruments in the base
 * currency count (every instrument is in INR today).
 */
export async function bookedProfit(
  db: Db,
  month: string,
  monthEnd: string,
  base: string,
): Promise<number> {
  const first = `${month}-01`;
  const selling = await db
    .selectDistinct({ folioId: trades.folioId })
    .from(trades)
    .innerJoin(folios, eq(folios.id, trades.folioId))
    .innerJoin(instruments, eq(instruments.id, folios.instrumentId))
    .where(
      and(
        countedTrade,
        eq(trades.kind, 'sell'),
        gte(trades.date, first),
        lte(trades.date, monthEnd),
        eq(instruments.currency, base),
      ),
    );
  let total = 0;
  for (const { folioId } of selling) {
    total += realizedBetween(await folioTrades(db, folioId), first, monthEnd);
  }
  return total;
}

/**
 * The checks for a trade entered without a transaction (SPEC v0.13): no sell may lose the units
 * it sold, and no locked month's booked profit may change.
 */
export async function assertFolioChange(
  db: Db,
  folioId: string,
  before: readonly TradeInput[],
  after: readonly TradeInput[],
): Promise<void> {
  if (addsOversell(before, after)) {
    const label = await folioLabel(db, folioId);
    throw validationError(
      `A later sell from ${label} needs these units: change or delete that sell first`,
      'quantity',
    );
  }
  await assertBookedProfitKept(db, before, after);
}
