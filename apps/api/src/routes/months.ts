/**
 * Month-end close (SPEC §6.4, Phase 4): the months list, a month's tally, actual balances,
 * month-end rates, recording gaps as "Unaccounted", lock and unlock.
 */
import {
  MonthAdjustmentSchema,
  MonthLockSchema,
  MonthParamSchema,
  MonthPriceFetchQuerySchema,
  MonthPricesSchema,
  MonthRatesSchema,
  MonthSnapshotsSchema,
  MonthUnlockSchema,
  adjustmentCategoryId,
  addMonths,
  applyRate,
  conflict,
  currentMonth,
  gapAdjustment,
  lastDayOfMonth,
  monthLabel,
  newId,
  nowIso,
  validationError,
  type MonthListItem,
} from '@mm/core';
import { and, eq, inArray, isNull, min } from 'drizzle-orm';
import { Hono } from 'hono';
import { accountSnapshots, accounts, monthCloses, monthRates, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import {
  assertMonthsOpen,
  ensureClose,
  ensureMonthRates,
  findClose,
  hasEnded,
  liveTally,
  monthDetail,
  parseLog,
} from '../lib/months';
import { fetchMonthPrices, heldAtMonthEnd, saveMonthPrices } from '../lib/month-prices';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const monthsRoute = new Hono<AppEnv>();

const LIST_MONTHS = 12;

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
      const locked = r?.status === 'locked';
      // An imported month keeps the sheet's figures while unlocked; a combined one has none.
      const imported = r?.kind === 'snapshot_only';
      return {
        month,
        status: locked ? 'locked' : 'open',
        lockedAt: r?.lockedAt ?? null,
        kind: r?.kind ?? 'full',
        combinedInto: r?.combinedInto ?? null,
        headline:
          (locked || imported) && r.totalCash !== null
            ? {
                totalCash: r.totalCash ?? 0,
                income: r.income ?? 0,
                countedExpense: r.countedExpense ?? 0,
                netInvested: r.netInvested ?? 0,
                fxEffect: r.fxEffect ?? 0,
                unaccountedSpend: r.unaccountedSpend ?? 0,
                assetValue: r.assetValue ?? null,
                marketGain: r.marketGain ?? null,
                // The month-end net worth, by the same rule as reports (SPEC v0.41).
                cashAssetEq: r.totalCash + (r.assetValue ?? 0),
              }
            : null,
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

/** Actual closing balances (account currency, minor units), upserted per account. */
monthsRoute.put(
  '/:month/snapshots',
  validate('param', MonthParamSchema),
  validate('json', MonthSnapshotsSchema),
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
    const statements = balances.map((b) =>
      db
        .insert(accountSnapshots)
        .values({
          id: newId(),
          month,
          accountId: b.accountId,
          balance: b.balance,
          source: 'manual',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [accountSnapshots.month, accountSnapshots.accountId],
          set: { balance: b.balance, source: 'manual', deletedAt: null, updatedAt: now },
        }),
    );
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
    const { accountId } = c.req.valid('json');
    const db = getDb(c.env.DB);
    const date = lastDayOfMonth(month);
    await assertMonthsOpen(db, [date]);
    const { baseCurrency } = await readSettings(db);
    const { tally, rates } = await liveTally(db, c.env, month, baseCurrency);
    const row = tally.accounts.find((r) => r.accountId === accountId);
    if (!row) throw validationError('That account isn’t part of this month', 'accountId');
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
    const now = nowIso();
    const [created] = await db
      .insert(transactions)
      .values({
        id: newId(),
        date,
        type: adjustment.type,
        status: 'confirmed',
        source: 'manual',
        accountId,
        currency: row.currency,
        amount: adjustment.amount,
        // An `other` account's gap is the change of its value (SPEC v0.21).
        categoryId: adjustmentCategoryId(row.type),
        note: row.inTotalCash
          ? `Month-end gap, ${monthLabel(month)}`
          : `Month-end value, ${monthLabel(month)}`,
        baseRate,
        baseAmount: foreign
          ? applyRate(adjustment.amount, row.currency, baseCurrency, baseRate!)
          : adjustment.amount,
        isAdjustment: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return c.json({ ...created!, labels: [] }, 201);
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
    await db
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
    await db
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
    const { baseCurrency } = await readSettings(db);
    return c.json(await monthDetail(db, c.env, month, baseCurrency));
  },
);
