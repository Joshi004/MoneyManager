/**
 * Month-end close (SPEC §6.4, Phase 4): the months list, a month's tally, actual balances,
 * month-end rates, recording gaps as "Unaccounted", lock and unlock.
 */
import {
  MonthAdjustmentSchema,
  MonthLockSchema,
  MonthMoveGapSchema,
  MonthMoveGapUndoSchema,
  MonthParamSchema,
  MonthPriceFetchQuerySchema,
  MonthPricesSchema,
  MonthRatesSchema,
  MonthSnapshotsPutSchema,
  MonthUnlockSchema,
  adjustmentCategoryId,
  addMonths,
  applyRate,
  closeHeadline,
  conflict,
  currentMonth,
  entryReason,
  gapAdjustment,
  gapNote,
  lastDayOfMonth,
  monthLabel,
  newId,
  notFound,
  nowIso,
  validationError,
  type MonthListItem,
  type MonthRate,
  type TallyAccountRow,
  type MonthTally,
} from '@mm/core';
import { and, eq, inArray, isNull, min } from 'drizzle-orm';
import { Hono } from 'hono';
import { accountSnapshots, accounts, monthCloses, monthRates, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import {
  assertMonthsOpen,
  ensureClose,
  ensureMonthRates,
  findClose,
  hasEnded,
  liveTally,
  loadCoveredGaps,
  monthDetail,
  parseLog,
} from '../lib/months';
import { fetchMonthPrices, heldAtMonthEnd, saveMonthPrices } from '../lib/month-prices';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const monthsRoute = new Hono<AppEnv>();

const LIST_MONTHS = 12;

/** `startCorrected` of a stored tally. Only one month has it, so only that one is parsed. */
const storedStart = (figuresJson: string | null) =>
  figuresJson?.includes('"startCorrected"')
    ? (JSON.parse(figuresJson) as MonthTally).totals.startCorrected
    : undefined;

/**
 * Closes with their status and stored headline figures, plus the last 12 ended months (from the
 * earliest account's opening month) that have no close yet. Newest first.
 */
monthsRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const [closes, [earliest]] = await Promise.all([
    db.select().from(monthCloses).where(isNull(monthCloses.deletedAt)),
    db
      .select({ date: min(accounts.openingDate) })
      .from(accounts)
      .where(isNull(accounts.deletedAt)),
  ]);
  const byMonth = new Map(closes.map((r) => [r.month, r]));
  const months = new Set(byMonth.keys());
  const firstMonth = earliest?.date?.slice(0, 7);
  if (firstMonth) {
    const current = currentMonth();
    for (let i = 1; i <= LIST_MONTHS; i++) {
      const m = addMonths(current, -i);
      if (m < firstMonth) break;
      months.add(m);
    }
  }
  const list: MonthListItem[] = [...months]
    .sort()
    .reverse()
    .map((month) => {
      const r = byMonth.get(month);
      return {
        month,
        status: r?.status === 'locked' ? 'locked' : 'open',
        lockedAt: r?.lockedAt ?? null,
        kind: r?.kind ?? 'full',
        combinedInto: r?.combinedInto ?? null,
        // A locked month's stored figures, or an imported one's (kept while unlocked).
        headline: r ? closeHeadline({ ...r, startCorrected: storedStart(r.figuresJson) }) : null,
      };
    });
  return c.json(list);
});

monthsRoute.get('/:month', validate('param', MonthParamSchema), async (c) => {
  const { month } = c.req.valid('param');
  const db = getDb(c.env.DB);
  const { baseCurrency } = await readSettings(db);
  return c.json(await monthDetail(db, c.env, month, baseCurrency));
});

/** Store an account's balance at the month's end, replacing the one there. */
function snapshotUpsert(
  db: Db,
  month: string,
  { accountId, balance }: { accountId: string; balance: number },
  source: 'manual' | 'statement',
  now: string,
) {
  return db
    .insert(accountSnapshots)
    .values({ id: newId(), month, accountId, balance, source, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [accountSnapshots.month, accountSnapshots.accountId],
      // An imported month that was unlocked: the owner's own figure replaces a correction too.
      set: { balance, source, correctedBalance: null, deletedAt: null, updatedAt: now },
    });
}

/**
 * Actual closing balances (account currency, minor units), upserted per account: typed
 * (`manual`) or taken from an imported statement.
 */
monthsRoute.put(
  '/:month/snapshots',
  validate('param', MonthParamSchema),
  validate('json', MonthSnapshotsPutSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { balances } = c.req.valid('json');
    const db = getDb(c.env.DB);
    await assertMonthsOpen(db, [`${month}-01`], 'its balances');
    const ids = [...new Set(balances.map((b) => b.accountId))];
    const found = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(inArray(accounts.id, ids), isNull(accounts.deletedAt)));
    if (found.length !== ids.length) throw validationError('Account not found', 'accountId');

    await ensureClose(db, month);
    const now = nowIso();
    const statements = balances.map((b) => snapshotUpsert(db, month, b, b.source, now));
    await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
    const { baseCurrency } = await readSettings(db);
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);

/** The owner's month-end (and opening) rates: "1 currency = x base", scaled by 10¹⁰. */
monthsRoute.put(
  '/:month/rates',
  validate('param', MonthParamSchema),
  validate('json', MonthRatesSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { rates } = c.req.valid('json');
    const db = getDb(c.env.DB);
    await assertMonthsOpen(db, [`${month}-01`], 'its rates');
    const { baseCurrency } = await readSettings(db);
    if (rates.some((r) => r.currency === baseCurrency)) {
      throw validationError(`${baseCurrency} is the base currency and needs no rate`, 'currency');
    }
    // Fill in whatever wasn't stored yet, so the owner's values update existing rows.
    const resolved = await ensureMonthRates(
      db,
      c.env,
      month,
      baseCurrency,
      rates.map((r) => r.currency),
      true,
    );
    const now = nowIso();
    for (const r of rates) {
      const closingRate = r.closingRate ?? resolved.closing[r.currency];
      if (closingRate === undefined) {
        throw validationError(`Enter the month-end rate for ${r.currency}`, 'closingRate');
      }
      const previousHasRate =
        resolved.rates.find((x) => x.currency === r.currency)?.openingFrom === 'previous';
      if (r.openingRate !== undefined && previousHasRate) {
        throw validationError(
          `The opening rate for ${r.currency} is ${monthLabel(addMonths(month, -1))}'s month-end rate: change it there`,
          'openingRate',
        );
      }
      const set = {
        ...(r.closingRate !== undefined
          ? {
              closingRate: r.closingRate,
              closingSource: 'owner' as const,
              rateDate: lastDayOfMonth(month),
            }
          : {}),
        ...(r.openingRate !== undefined ? { openingRate: r.openingRate } : {}),
        updatedAt: now,
      };
      await db
        .insert(monthRates)
        .values({
          id: newId(),
          month,
          currency: r.currency,
          closingRate,
          closingSource: r.closingRate !== undefined ? 'owner' : 'latest',
          rateDate: lastDayOfMonth(month),
          openingRate: r.openingRate ?? resolved.opening[r.currency] ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({ target: [monthRates.month, monthRates.currency], set });
    }
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);

/**
 * Month-end prices (SPEC §6.4, v0.21) are for an ended, open, live month: a month that hasn't
 * ended is valued at current prices, a locked one keeps what it stored, an imported one the
 * sheet's figures.
 */
async function assertMonthPricesEditable(db: ReturnType<typeof getDb>, month: string) {
  await assertMonthsOpen(db, [`${month}-01`], 'its prices');
  if (!hasEnded(month)) {
    throw validationError(`${monthLabel(month)} hasn't ended: it uses the current prices`, 'month');
  }
  if ((await findClose(db, month))?.kind === 'snapshot_only') {
    throw validationError(
      `${monthLabel(month)} keeps the figures imported from the sheet`,
      'month',
    );
  }
}

/**
 * Fetch the missing month-end prices of one type (stocks from Yahoo, funds from mfapi.in), up to
 * 20 per call: the page calls again while `remaining` > 0, skipping those that failed. Never
 * replaces a stored price.
 */
monthsRoute.post(
  '/:month/prices/fetch',
  validate('param', MonthParamSchema),
  validate('query', MonthPriceFetchQuerySchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { type, skip } = c.req.valid('query');
    const db = getDb(c.env.DB);
    await assertMonthPricesEditable(db, month);
    const { baseCurrency } = await readSettings(db);
    return c.json(await fetchMonthPrices(db, c.env, month, baseCurrency, type, skip));
  },
);

/** The owner's month-end prices: they replace what was fetched. */
monthsRoute.put(
  '/:month/prices',
  validate('param', MonthParamSchema),
  validate('json', MonthPricesSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { prices } = c.req.valid('json');
    const db = getDb(c.env.DB);
    await assertMonthPricesEditable(db, month);
    const { baseCurrency } = await readSettings(db);
    const held = new Set(
      (await heldAtMonthEnd(db, month, baseCurrency)).map((h) => h.instrumentId),
    );
    if (prices.some((p) => !held.has(p.instrumentId))) {
      throw validationError(
        `That instrument isn't held at the end of ${monthLabel(month)}`,
        'instrumentId',
      );
    }
    await saveMonthPrices(db, month, prices);
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);

/** The adjustment that records an account's gap on the month's last day, at its month-end rate. */
function gapTransaction(
  row: TallyAccountRow,
  month: string,
  baseCurrency: string,
  rates: readonly MonthRate[],
  reason: string | null | undefined,
  now: string,
) {
  if (row.unaccounted === null) {
    throw validationError(`Enter ${row.name}'s actual balance first`, 'accountId');
  }
  const adjustment = gapAdjustment(row.unaccounted);
  if (!adjustment) throw validationError(`${row.name} has no gap to record`, 'accountId');

  const foreign = row.currency !== baseCurrency;
  const baseRate = foreign
    ? (rates.find((r) => r.currency === row.currency)?.closingRate ?? null)
    : null;
  if (foreign && baseRate === null) {
    throw validationError(`Enter the month-end rate for ${row.currency} first`, 'closingRate');
  }
  return {
    id: newId(),
    date: lastDayOfMonth(month),
    type: adjustment.type,
    status: 'confirmed' as const,
    source: 'manual' as const,
    accountId: row.accountId,
    currency: row.currency,
    amount: adjustment.amount,
    // An `other` account's gap is the change of its value (SPEC v0.21).
    categoryId: adjustmentCategoryId(row.type),
    note: gapNote(row.inTotalCash, monthLabel(month), reason).slice(0, NOTE_MAX),
    baseRate,
    baseAmount: foreign
      ? applyRate(adjustment.amount, row.currency, baseCurrency, baseRate!)
      : adjustment.amount,
    isAdjustment: true,
    createdAt: now,
    updatedAt: now,
  };
}
/** The longest note a transaction takes. */
const NOTE_MAX = 500;

/** An adjustment's new amount, with its base amount at the rate it was saved with. */
async function resized(db: Db, id: string, amount: number, baseCurrency: string) {
  const [t] = await db
    .select({ currency: transactions.currency, baseRate: transactions.baseRate })
    .from(transactions)
    .where(eq(transactions.id, id));
  const { currency, baseRate } = t!;
  if (currency === baseCurrency) return { amount, baseAmount: amount };
  return {
    amount,
    baseAmount: baseRate === null ? null : applyRate(amount, currency, baseCurrency, baseRate),
  };
}

/**
 * Record an account's remaining gap as "Unaccounted" (SPEC §6.2, §6.4): an expense when money is
 * missing, an income when there's more than expected, dated the month's last day and valued at
 * the month-end rate. The server computes the gap from the live tally.
 */
monthsRoute.post(
  '/:month/adjustments',
  validate('param', MonthParamSchema),
  validate('json', MonthAdjustmentSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { accountId, reason } = c.req.valid('json');
    const db = getDb(c.env.DB);
    const date = lastDayOfMonth(month);
    await assertMonthsOpen(db, [date]);
    const { baseCurrency } = await readSettings(db);
    const { tally, rates } = await liveTally(db, c.env, month, baseCurrency);
    const row = tally.accounts.find((r) => r.accountId === accountId);
    if (!row) throw validationError('That account isn’t part of this month', 'accountId');
    const [created] = await db
      .insert(transactions)
      .values(gapTransaction(row, month, baseCurrency, rates, reason, nowIso()))
      .returning();
    return c.json({ ...created!, labels: [] }, 201);
  },
);

/**
 * Move a gap that a later adjustment already covers to its month (SPEC §6.4, v0.58): the gap is
 * recorded here with that entry's reason, and the entry is deleted, or reduced to what is left of
 * it, in one batch. What is covered, and by how much, is computed again (`coveredGap`).
 */
monthsRoute.post(
  '/:month/adjustments/move',
  validate('param', MonthParamSchema),
  validate('json', MonthMoveGapSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { accountId, entryId } = c.req.valid('json');
    const db = getDb(c.env.DB);
    await assertMonthsOpen(db, [`${month}-01`]);
    const { baseCurrency } = await readSettings(db);
    const live = await liveTally(db, c.env, month, baseCurrency);
    const row = live.tally.accounts.find((r) => r.accountId === accountId);
    if (!row) throw validationError('That account isn’t part of this month', 'accountId');
    const covered = (await loadCoveredGaps(db, live)).find((g) => g.accountId === accountId);
    if (covered?.entry.id !== entryId || covered.remaining === null) {
      throw conflict('The entry or the gap has changed since. Check the month again.', 'entryId');
    }
    const { entry, remaining } = covered;
    await assertMonthsOpen(db, [entry.date]);

    const now = nowIso();
    const reason = entryReason(entry);
    const created = gapTransaction(row, month, baseCurrency, live.rates, reason, now);
    const rest = Math.abs(remaining);
    const reduced =
      remaining === 0
        ? { deletedAt: now, updatedAt: now }
        : { ...(await resized(db, entryId, rest, baseCurrency)), updatedAt: now };
    const [stored] = await db.batch([
      db.insert(transactions).values(created).returning(),
      db.update(transactions).set(reduced).where(eq(transactions.id, entryId)),
    ]);
    return c.json({ ...stored[0]!, labels: [] }, 201);
  },
);

/** Take a move back: refused (409) when either entry was changed, or a month locked, since. */
monthsRoute.post(
  '/:month/adjustments/move/undo',
  validate('param', MonthParamSchema),
  validate('json', MonthMoveGapUndoSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { entryId, transactionId } = c.req.valid('json');
    const db = getDb(c.env.DB);
    const rows = await db
      .select()
      .from(transactions)
      .where(
        and(
          inArray(transactions.id, [entryId, transactionId]),
          eq(transactions.isAdjustment, true),
        ),
      );
    const entry = rows.find((t) => t.id === entryId);
    const moved = rows.find((t) => t.id === transactionId);
    if (!entry || moved?.date !== lastDayOfMonth(month) || entry.accountId !== moved.accountId) {
      throw notFound('Adjustment not found');
    }
    // The move gave both the same time; any change since has a later one.
    const at = moved.createdAt;
    if (
      moved.deletedAt !== null ||
      moved.updatedAt !== at ||
      entry.updatedAt !== at ||
      (entry.deletedAt ?? at) !== at
    ) {
      throw conflict('One of the two entries was changed since, so nothing was undone.');
    }
    await assertMonthsOpen(db, [moved.date, entry.date]);
    const { baseCurrency } = await readSettings(db);
    const now = nowIso();
    const back =
      entry.deletedAt === null
        ? await resized(db, entryId, entry.amount + moved.amount, baseCurrency)
        : { deletedAt: null };
    await db.batch([
      db
        .update(transactions)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(transactions.id, transactionId)),
      db
        .update(transactions)
        .set({ ...back, updatedAt: now })
        .where(eq(transactions.id, entryId)),
    ]);
    return c.body(null, 204);
  },
);

/** Lock: check the preconditions, then store the figures (SPEC §6.4). */
monthsRoute.post(
  '/:month/lock',
  validate('param', MonthParamSchema),
  validate('json', MonthLockSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { notes } = c.req.valid('json');
    const db = getDb(c.env.DB);
    const existing = await findClose(db, month);
    if (existing?.status === 'locked') throw conflict(`${monthLabel(month)} is already locked.`);
    const { baseCurrency } = await readSettings(db);
    const detail = await monthDetail(db, c.env, month, baseCurrency);
    if (!detail.canLock) {
      throw conflict(`${monthLabel(month)} can’t be locked yet. ${detail.lockBlockers.join(' ')}`);
    }
    const now = nowIso();
    if (!detail.tally) {
      // An imported month: lock it again with the sheet's figures as they are.
      await db
        .update(monthCloses)
        .set({
          status: 'locked',
          ...(notes ? { notes } : {}),
          lockedAt: now,
          updatedAt: now,
        })
        .where(eq(monthCloses.month, month));
      return c.json(await monthDetail(db, c.env, month, baseCurrency));
    }
    const { totals, legacy } = detail.tally;
    await ensureClose(db, month);
    // The app's own figure becomes the month's balance of an Owed balance nobody entered (v0.64).
    const filled = detail.tally.accounts
      .filter((r) => r.filled)
      .map((r) =>
        snapshotUpsert(db, month, { accountId: r.accountId, balance: r.actual! }, 'manual', now),
      );
    const locked = db
      .update(monthCloses)
      .set({
        status: 'locked',
        figuresJson: JSON.stringify(detail.tally),
        totalCash: totals.closingTotalCash,
        income: totals.income,
        countedExpense: totals.countedExpense,
        netInvested: totals.netInvested,
        fxEffect: totals.fxEffect,
        unaccountedSpend: totals.unaccountedSpend,
        legacyTotalCash: legacy.totalCash,
        totalReduction: legacy.totalReduction,
        deficit: legacy.deficit,
        assetValue: legacy.assetValue,
        fixedIncome: legacy.fixedIncome,
        otherIncome: legacy.otherIncome,
        invested: legacy.invested,
        realizedPassiveIncome: legacy.realizedPassiveIncome,
        marketGain: legacy.marketGain,
        notes: notes ?? null,
        lockedAt: now,
        updatedAt: now,
      })
      .where(eq(monthCloses.month, month));
    await db.batch([locked, ...filled]);
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);

/**
 * Unlock with a reason (kept in the log). A live month's figures are recomputed at the next lock;
 * an imported month keeps the sheet's.
 */
monthsRoute.post(
  '/:month/unlock',
  validate('param', MonthParamSchema),
  validate('json', MonthUnlockSchema),
  async (c) => {
    const { month } = c.req.valid('param');
    const { reason } = c.req.valid('json');
    const db = getDb(c.env.DB);
    const existing = await findClose(db, month);
    if (existing?.status !== 'locked') throw conflict(`${monthLabel(month)} isn’t locked.`);
    const now = nowIso();
    const unlockLogJson = JSON.stringify([
      ...parseLog(existing.unlockLogJson),
      { at: now, reason },
    ]);
    if (existing.kind === 'snapshot_only') {
      // The sheet's figures stay; only the status changes (SPEC §6.5, v0.9).
      await db
        .update(monthCloses)
        .set({ status: 'open', lockedAt: null, unlockLogJson, updatedAt: now })
        .where(eq(monthCloses.month, month));
      const { baseCurrency } = await readSettings(db);
      return c.json(await monthDetail(db, c.env, month, baseCurrency));
    }
    // Balances the lock filled in are forgotten: they follow the ledger again until entered.
    const filled = existing.figuresJson
      ? (JSON.parse(existing.figuresJson) as MonthTally).accounts.filter((r) => r.filled)
      : [];
    const forget = filled.map((r) =>
      db
        .update(accountSnapshots)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(accountSnapshots.month, month), eq(accountSnapshots.accountId, r.accountId))),
    );
    const opened = db
      .update(monthCloses)
      .set({
        status: 'open',
        figuresJson: null,
        totalCash: null,
        income: null,
        countedExpense: null,
        netInvested: null,
        fxEffect: null,
        unaccountedSpend: null,
        legacyTotalCash: null,
        totalReduction: null,
        deficit: null,
        assetValue: null,
        fixedIncome: null,
        otherIncome: null,
        invested: null,
        realizedPassiveIncome: null,
        marketGain: null,
        lockedAt: null,
        unlockLogJson,
        updatedAt: now,
      })
      .where(eq(monthCloses.month, month));
    await db.batch([opened, ...forget]);
    const { baseCurrency } = await readSettings(db);
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);
