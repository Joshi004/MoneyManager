/**
 * Month-end close in the Worker (SPEC §6.4, Phase 4): loading what the tally needs, month-end
 * rates, and the lock rule. The figures are computed by packages/core tally.ts (R16).
 */
import {
  accountBalance,
  addMonths,
  computeTally,
  conflict,
  coveredGap,
  crossRate,
  currentMonth,
  foreignCurrencies,
  importedMonthView,
  lastDayOfMonth,
  liveBalance,
  lockBlockers,
  normalizeStoredTally,
  monthLabel,
  monthOf,
  newId,
  nowIso,
  transactionEffect,
  valueMonthHoldings,
  type CoveredGap,
  type ImportedMonthView,
  type MonthDetail,
  type MonthHolding,
  type MonthRate,
  type MonthTally,
  type UnlockEntry,
} from '@mm/core';
import { and, eq, gt, gte, inArray, isNull, lte } from 'drizzle-orm';
import {
  accountSnapshots,
  accounts,
  categories,
  monthCloses,
  monthRates,
  transactions,
  type MonthCloseRow,
  type MonthRateRow,
} from '../db/schema';
import type { Db } from './db';
import { currentCross, loadRates } from './fx';
import { fetchRatesOn, type FxSourceEnv } from './fx-sources';
import { monthHoldings } from './month-prices';
import { notValueChange } from './queries';
import { bookedProfit } from './trades';

/** A month is over once the current month is later (server clock). */
export const hasEnded = (month: string, now: Date = new Date()) => month < currentMonth(now);

export async function findClose(db: Db, month: string): Promise<MonthCloseRow | undefined> {
  return db.query.monthCloses.findFirst({
    where: and(eq(monthCloses.month, month), isNull(monthCloses.deletedAt)),
  });
}

/** The locked months among those of the given dates. */
async function lockedAmong(db: Db, months: readonly string[]): Promise<string[]> {
  if (months.length === 0) return [];
  const rows = await db
    .select({ month: monthCloses.month })
    .from(monthCloses)
    .where(
      and(
        inArray(monthCloses.month, [...months]),
        eq(monthCloses.status, 'locked'),
        isNull(monthCloses.deletedAt),
      ),
    );
  return rows.map((r) => r.month).sort();
}

/** 409 when any of the dates falls in a locked month (SPEC §6.4). */
export async function assertMonthsOpen(
  db: Db,
  dates: readonly (string | null | undefined)[],
  what = 'its transactions',
): Promise<void> {
  const months = [...new Set(dates.filter((d): d is string => !!d).map(monthOf))];
  const [locked] = await lockedAmong(db, months);
  if (locked) {
    throw conflict(`${monthLabel(locked)} is locked. Unlock it to change ${what}.`);
  }
}

/**
 * 409 when a month locked after a close in the app exists from `month` on (account opening balance
 * or date changes). Locked imported months don't count: they keep the sheet's figures and open from
 * snapshots, so the change can't alter them (SPEC §6.5, v0.43).
 */
export async function assertNoLockedFrom(db: Db, month: string): Promise<void> {
  const [row] = await db
    .select({ month: monthCloses.month })
    .from(monthCloses)
    .where(
      and(
        gte(monthCloses.month, month),
        eq(monthCloses.status, 'locked'),
        eq(monthCloses.kind, 'full'),
        isNull(monthCloses.deletedAt),
      ),
    )
    .orderBy(monthCloses.month)
    .limit(1);
  if (row) {
    throw conflict(
      `${monthLabel(row.month)} is locked, and this change would alter it. Unlock it first.`,
    );
  }
}

const parseLog = (json: string): UnlockEntry[] => {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? (value as UnlockEntry[]) : [];
  } catch {
    return [];
  }
};

async function loadMonthRates(db: Db, months: readonly string[]): Promise<MonthRateRow[]> {
  return db
    .select()
    .from(monthRates)
    .where(and(inArray(monthRates.month, [...months]), isNull(monthRates.deletedAt)));
}

/** "1 currency = x base" for each currency from per-USD quotes of one fetch. */
async function fetchCross(
  env: FxSourceEnv,
  date: string,
  currencies: readonly string[],
  base: string,
): Promise<Map<string, { rate: number; date: string }>> {
  const out = new Map<string, { rate: number; date: string }>();
  if (currencies.length === 0) return out;
  try {
    const { quotes } = await fetchRatesOn(date, [...currencies, base], env);
    const table = Object.fromEntries(quotes.map((q) => [q.currency, q.rateScaled]));
    const dates = new Map(quotes.map((q) => [q.currency, q.date]));
    for (const c of currencies) {
      const rate = crossRate(c, base, table);
      if (rate !== null) out.set(c, { rate, date: dates.get(c) ?? dates.get(base) ?? date });
    }
  } catch (e) {
    console.warn(`Month-end rates for ${date}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return out;
}

interface ResolvedRates {
  rates: MonthRate[];
  closing: Record<string, number>;
  opening: Record<string, number>;
}

/**
 * The month-end and opening rates for the foreign currencies of a month (SPEC §6.4). Missing
 * ones are fetched once for the month's (or previous month's) last day, else the latest rate is
 * used. They're saved only for an ended month (`persist`), so the current month's draft never
 * stores a rate that would go stale. A month that hasn't ended takes the latest stored rate as
 * its closing rate and fetches only when there is none (SPEC v0.41): the draft then uses the same
 * rates as today's net worth, and the Net worth page makes no outbound request per visit.
 */
export async function ensureMonthRates(
  db: Db,
  env: FxSourceEnv,
  month: string,
  base: string,
  currencies: readonly string[],
  persist: boolean,
): Promise<ResolvedRates> {
  const previous = addMonths(month, -1);
  const rows = await loadMonthRates(db, [month, previous]);
  const own = new Map(rows.filter((r) => r.month === month).map((r) => [r.currency, r]));
  const prev = new Map(rows.filter((r) => r.month === previous).map((r) => [r.currency, r]));

  let latest: Awaited<ReturnType<typeof loadRates>> | undefined;
  const latestCross = async (c: string) => {
    latest ??= await loadRates(db);
    return currentCross(latest, c, base);
  };
  let needClosing = currencies.filter((c) => !own.has(c));
  if (!persist && needClosing.length > 0) {
    const withLatest = await Promise.all(needClosing.map(async (c) => !!(await latestCross(c))));
    needClosing = needClosing.filter((_, i) => !withLatest[i]);
  }
  const needOpening = currencies.filter((c) => !prev.has(c) && own.get(c)?.openingRate == null);
  const [fetchedClosing, fetchedOpening] = await Promise.all([
    fetchCross(env, lastDayOfMonth(month), needClosing, base),
    fetchCross(env, lastDayOfMonth(previous), needOpening, base),
  ]);

  const now = nowIso();
  const result: ResolvedRates = { rates: [], closing: {}, opening: {} };
  for (const c of currencies) {
    const row = own.get(c);
    let closingRate = row?.closingRate ?? null;
    let closingSource = row?.closingSource ?? null;
    let rateDate = row?.rateDate ?? null;
    if (closingRate === null) {
      const fetched = fetchedClosing.get(c);
      const fallback = fetched ? null : await latestCross(c);
      if (fetched) [closingRate, closingSource, rateDate] = [fetched.rate, 'fetched', fetched.date];
      else if (fallback)
        [closingRate, closingSource, rateDate] = [fallback.rate, 'latest', fallback.rateDate];
    }

    let openingRate = prev.get(c)?.closingRate ?? row?.openingRate ?? null;
    const openingFrom = prev.has(c) ? 'previous' : openingRate !== null ? 'this' : null;
    let newOpening: number | null = null;
    if (openingRate === null) {
      const fetched = fetchedOpening.get(c);
      newOpening = fetched?.rate ?? (await latestCross(c))?.rate ?? null;
      openingRate = newOpening;
    }

    if (persist && closingRate !== null && (!row || newOpening !== null)) {
      const values = {
        closingRate,
        closingSource: closingSource ?? 'latest',
        rateDate,
        openingRate: row?.openingRate ?? newOpening,
      };
      await db
        .insert(monthRates)
        .values({ id: newId(), month, currency: c, ...values, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: [monthRates.month, monthRates.currency],
          set: { openingRate: values.openingRate, updatedAt: now },
        });
    }

    if (closingRate !== null) result.closing[c] = closingRate;
    if (openingRate !== null) result.opening[c] = openingRate;
    result.rates.push({
      currency: c,
      closingRate,
      closingSource,
      closingRateDate: rateDate,
      openingRate,
      openingFrom: openingFrom ?? (openingRate !== null ? 'this' : null),
    });
  }
  return result;
}

/** The stored rates of a locked month, for display. */
async function storedRates(
  db: Db,
  month: string,
  currencies: readonly string[],
): Promise<MonthRate[]> {
  const previous = addMonths(month, -1);
  const rows = await loadMonthRates(db, [month, previous]);
  return currencies.map((c) => {
    const own = rows.find((r) => r.month === month && r.currency === c);
    const prev = rows.find((r) => r.month === previous && r.currency === c);
    const openingRate = prev?.closingRate ?? own?.openingRate ?? null;
    return {
      currency: c,
      closingRate: own?.closingRate ?? null,
      closingSource: own?.closingSource ?? null,
      closingRateDate: own?.rateDate ?? null,
      openingRate,
      openingFrom: prev ? 'previous' : openingRate !== null ? 'this' : null,
    };
  });
}

/** Everything `computeTally` needs except the rates. */
async function loadTallyRows(db: Db, month: string) {
  const previous = addMonths(month, -1);
  const [accountRows, txnRows, categoryRows, snapshotRows, previousClose] = await Promise.all([
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        type: accounts.type,
        currency: accounts.currency,
        openingBalance: accounts.openingBalance,
        openingDate: accounts.openingDate,
        status: accounts.status,
        closedOn: accounts.closedOn,
      })
      .from(accounts)
      .where(isNull(accounts.deletedAt))
      .orderBy(accounts.name),
    db
      .select({
        id: transactions.id,
        partOfId: transactions.partOfId,
        type: transactions.type,
        status: transactions.status,
        date: transactions.date,
        accountId: transactions.accountId,
        counterAccountId: transactions.counterAccountId,
        amount: transactions.amount,
        counterAmount: transactions.counterAmount,
        currency: transactions.currency,
        categoryId: transactions.categoryId,
        baseAmount: transactions.baseAmount,
        counterBaseAmount: transactions.counterBaseAmount,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.status, 'confirmed'),
          isNull(transactions.deletedAt),
          lte(transactions.date, lastDayOfMonth(month)),
        ),
      ),
    db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories),
    db
      .select({
        month: accountSnapshots.month,
        accountId: accountSnapshots.accountId,
        balance: accountSnapshots.balance,
        corrected: accountSnapshots.correctedBalance,
      })
      .from(accountSnapshots)
      .where(
        and(inArray(accountSnapshots.month, [month, previous]), isNull(accountSnapshots.deletedAt)),
      ),
    findClose(db, previous),
  ]);
  const snapshots = (m: string, read: (r: (typeof snapshotRows)[number]) => number) =>
    new Map(snapshotRows.filter((r) => r.month === m).map((r) => [r.accountId, read(r)]));
  return {
    accounts: accountRows,
    transactions: txnRows,
    categories: categoryRows,
    previousSnapshots: snapshots(previous, liveBalance),
    sheetBalances:
      previousClose?.kind === 'snapshot_only' ? snapshots(previous, (r) => r.balance) : null,
    snapshots: snapshots(month, (r) => r.balance),
    previous:
      previousClose?.status === 'locked'
        ? {
            legacyTotalCash: previousClose.legacyTotalCash,
            assetValue: previousClose.assetValue,
            // A live close from Phase 8.7 on stores Asset Value's parts (SPEC v0.21).
            otherIncluded:
              previousClose.kind === 'full' &&
              (previousClose.figuresJson?.includes('"otherValue"') ?? false),
          }
        : null,
  };
}

/** The live tally of a month, with its rates (fetched and stored when the month has ended). */
export async function liveTally(
  db: Db,
  env: FxSourceEnv,
  month: string,
  base: string,
): Promise<{
  tally: MonthTally;
  rates: MonthRate[];
  holdings: MonthHolding[];
  accountName: (id: string) => string;
  /** An account's balance in the app at the month's end, from its opening balance. */
  ledgerOf: (id: string) => number;
}> {
  const [rows, booked, holdings] = await Promise.all([
    loadTallyRows(db, month),
    bookedProfit(db, month, lastDayOfMonth(month), base),
    monthHoldings(db, month, base, hasEnded(month)),
  ]);
  const input = {
    month,
    baseCurrency: base,
    ...rows,
    bookedProfit: booked,
    // Asset Value from the holdings at month-end prices (SPEC v0.21, Phase 8.7).
    portfolio: valueMonthHoldings(holdings),
    closingRates: {},
    openingRates: {},
  };
  // A first pass finds the month's accounts, hence the foreign currencies that need rates.
  const currencies = foreignCurrencies(computeTally(input));
  const resolved = await ensureMonthRates(db, env, month, base, currencies, hasEnded(month));
  const tally = computeTally({
    ...input,
    closingRates: resolved.closing,
    openingRates: resolved.opening,
  });
  const names = new Map(rows.accounts.map((a) => [a.id, a.name]));
  return {
    tally,
    rates: resolved.rates,
    holdings,
    accountName: (id) => names.get(id) ?? id,
    ledgerOf: (id) =>
      accountBalance(
        rows.accounts.find((a) => a.id === id)!,
        rows.transactions,
        lastDayOfMonth(month),
      ),
  };
}

/**
 * The month's gaps that a later adjustment already covers (SPEC v0.58, core `coveredGap`). Reads
 * nothing when the month has no gap.
 */
export async function loadCoveredGaps(
  db: Db,
  { tally, ledgerOf }: Pick<Awaited<ReturnType<typeof liveTally>>, 'tally' | 'ledgerOf'>,
): Promise<CoveredGap[]> {
  const gaps = tally.accounts.filter((r) => r.unaccounted !== null && r.unaccounted !== 0);
  if (gaps.length === 0) return [];
  const later = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      type: transactions.type,
      status: transactions.status,
      accountId: transactions.accountId,
      counterAccountId: transactions.counterAccountId,
      amount: transactions.amount,
      counterAmount: transactions.counterAmount,
      deletedAt: transactions.deletedAt,
      note: transactions.note,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.isAdjustment, true),
        eq(transactions.status, 'confirmed'),
        isNull(transactions.deletedAt),
        gt(transactions.date, lastDayOfMonth(tally.month)),
      ),
    );
  if (later.length === 0) return [];
  const locked = new Set(await lockedAmong(db, [...new Set(later.map((t) => monthOf(t.date)))]));
  return gaps.flatMap((r) => {
    const covered = coveredGap({
      accountId: r.accountId,
      gap: r.unaccounted!,
      ledger: ledgerOf(r.accountId),
      actual: r.actual!,
      later: later
        .filter((t) => t.accountId === r.accountId)
        .map((t) => ({
          id: t.id,
          date: t.date,
          effect: transactionEffect(t, r.accountId),
          note: t.note,
          locked: locked.has(monthOf(t.date)),
        })),
    });
    return covered ? [covered] : [];
  });
}

/**
 * An imported month (SPEC §6.5): the sheet's figures from the close's columns, the month's
 * balances, and spending by category over all accounts, merging the months combined into it.
 */
async function importedDetail(
  db: Db,
  close: MonthCloseRow,
  base: string,
): Promise<{ view: ImportedMonthView; rates: MonthRate[] }> {
  const month = close.month;
  const combinedFrom = (
    await db
      .select({ month: monthCloses.month })
      .from(monthCloses)
      .where(and(eq(monthCloses.combinedInto, month), isNull(monthCloses.deletedAt)))
  ).map((r) => r.month);
  const first = [month, ...combinedFrom].sort()[0]!;
  const [snapshotRows, txnRows, categoryRows, rateRows] = await Promise.all([
    db
      .select({
        accountId: accountSnapshots.accountId,
        name: accounts.name,
        currency: accounts.currency,
        balance: accountSnapshots.balance,
      })
      .from(accountSnapshots)
      .innerJoin(accounts, eq(accounts.id, accountSnapshots.accountId))
      .where(and(eq(accountSnapshots.month, month), isNull(accountSnapshots.deletedAt))),
    db
      .select({
        type: transactions.type,
        status: transactions.status,
        date: transactions.date,
        currency: transactions.currency,
        amount: transactions.amount,
        baseAmount: transactions.baseAmount,
        categoryId: transactions.categoryId,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(
        and(
          isNull(transactions.deletedAt),
          gte(transactions.date, `${first}-01`),
          lte(transactions.date, lastDayOfMonth(month)),
          notValueChange,
        ),
      ),
    db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId })
      .from(categories),
    loadMonthRates(db, [month]),
  ]);
  const view = importedMonthView({
    month,
    baseCurrency: base,
    close,
    combinedFrom,
    snapshots: snapshotRows,
    closingRates: Object.fromEntries(rateRows.map((r) => [r.currency, r.closingRate])),
    transactions: txnRows,
    categories: categoryRows,
  });
  const currencies = [...new Set(snapshotRows.map((r) => r.currency))].filter((c) => c !== base);
  return { view, rates: await storedRates(db, month, currencies.sort()) };
}

/** GET /api/months/:month: a live draft for an open month, the stored figures for a locked one. */
export async function monthDetail(
  db: Db,
  env: FxSourceEnv,
  month: string,
  base: string,
): Promise<MonthDetail> {
  const close = await findClose(db, month);
  const ended = hasEnded(month);
  const common = {
    month,
    kind: close?.kind ?? 'full',
    ended,
    notes: close?.notes ?? null,
    lockedAt: close?.lockedAt ?? null,
    unlockLog: parseLog(close?.unlockLogJson ?? '[]'),
  } as const;
  if (close?.kind === 'snapshot_only') {
    // Lock and unlock only switch the status: the sheet's figures stay (decision 2026-12-18).
    const { view, rates } = await importedDetail(db, close, base);
    const locked = close.status === 'locked';
    const blockers = locked || ended ? [] : ['The month hasn’t ended yet.'];
    return {
      ...common,
      status: close.status,
      tally: null,
      imported: view,
      rates,
      holdings: [],
      canLock: !locked && blockers.length === 0,
      lockBlockers: blockers,
    };
  }
  if (close?.status === 'locked' && close.figuresJson) {
    const tally = normalizeStoredTally(JSON.parse(close.figuresJson) as MonthTally);
    return {
      ...common,
      status: 'locked',
      tally,
      imported: null,
      rates: await storedRates(db, month, foreignCurrencies(tally)),
      holdings: [],
      canLock: false,
      lockBlockers: [],
    };
  }
  const live = await liveTally(db, env, month, base);
  const { tally, rates, holdings, accountName } = live;
  const coveredGaps = await loadCoveredGaps(db, live);
  const blockers = lockBlockers(tally, { ended, accountName });
  return {
    ...common,
    status: 'open',
    tally,
    imported: null,
    rates,
    holdings,
    canLock: blockers.length === 0,
    lockBlockers: blockers,
    ...(coveredGaps.length > 0 ? { coveredGaps } : {}),
  };
}

/** Create the month's close row (open) if it doesn't exist yet. */
export async function ensureClose(db: Db, month: string): Promise<void> {
  const now = nowIso();
  await db
    .insert(monthCloses)
    .values({ id: newId(), month, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: monthCloses.month });
}

export { parseLog };
