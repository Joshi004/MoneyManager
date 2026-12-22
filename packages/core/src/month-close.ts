/**
 * Month close as a checklist, and the review of a locked month (SPEC §6.4 v0.45, UX_PLAN U14).
 *
 * - `closeProgress`: what is done and what is left in each section of the checklist, and whether
 *   the checklist allows Lock (the server's rule plus "no gap left open").
 * - `marketGainWithPrices`: the month's market gain while month-end prices are being typed.
 * - `monthReview` and `reviewSentence`: the review of a locked live month from the monthly report
 *   (one definition across months), the month's stored tally, its budget and its transactions.
 *
 * Pure functions; amounts are minor units of the base currency unless a field says otherwise.
 */
import { UNACCOUNTED_ID } from './categories';
import { addMonths, monthOf } from './dates';
import { divRound } from './fx';
import { monthHoldingValue, type MonthHolding } from './month-prices';
import { bridgeFromTally, type NetWorthBridge } from './net-worth-bridge';
import type { ReportMonth } from './reports';
import type { Transaction } from './schemas';
import { compareFigure, type Compared } from './stats';
import { foreignCurrencies, type LiveMonthDetail, type MonthTally } from './tally';

// ── The checklist ───────────────────────────────────────────────────────────────────────────

/** A balance row: no actual balance yet, an actual equal to the expected one, or a difference. */
export type BalanceState = 'missing' | 'matched' | 'gap';

export type CloseSection = 'balances' | 'rates' | 'prices' | 'gaps';

export const CLOSE_SECTIONS: readonly CloseSection[] = ['balances', 'rates', 'prices', 'gaps'];

export interface CloseProgress {
  balances: { done: number; total: number; rows: { accountId: string; state: BalanceState }[] };
  /** Foreign currencies of the month's accounts; done = a month-end rate (and opening) is in. */
  rates: { done: number; total: number; missing: string[] };
  /** Instruments held at the month's end; `missing` = names without a month-end price. */
  prices: { done: number; total: number; missing: string[] };
  /** Accounts with an actual balance that differs from the expected one. */
  gaps: { open: number; accountIds: string[] };
  /** Foreign transactions in the month without a base amount. */
  unconverted: number;
  /** Missing balances + rates + prices + open gaps + 1 when some transactions lack a base amount. */
  remaining: number;
  /** The checklist's Lock: the server's rule (`canLock`) and no gap left open (SPEC v0.45). */
  canLock: boolean;
}

export type CloseProgressDetail = Pick<
  LiveMonthDetail,
  'status' | 'ended' | 'canLock' | 'tally' | 'rates' | 'holdings'
>;

/** What is done and left in each section of a month's checklist (SPEC §6.4 v0.45). */
export function closeProgress(detail: CloseProgressDetail): CloseProgress {
  const { tally } = detail;
  // The same rows the server asks balances for (`missingSnapshots`), plus any already entered.
  const rows = tally.accounts
    .filter((r) => r.openAtMonthEnd || r.actual !== null)
    .map((r) => {
      const state: BalanceState =
        r.actual === null ? 'missing' : r.unaccounted === 0 ? 'matched' : 'gap';
      return { accountId: r.accountId, state };
    });
  const balancesDone = rows.filter((r) => r.state !== 'missing').length;

  const currencies = foreignCurrencies(tally);
  const missingRates = new Set(tally.missingRates);
  const rateMissing = currencies.filter(
    (c) =>
      missingRates.has(c) ||
      (detail.rates.find((r) => r.currency === c)?.closingRate ?? null) === null,
  );

  const held = detail.holdings.filter((h) => h.quantity > 0);
  const priceMissing = held.filter((h) => h.price === null).map((h) => h.name);

  const gapIds = rows.filter((r) => r.state === 'gap').map((r) => r.accountId);
  const unconverted = tally.unconvertedCount;
  const remaining =
    rows.length -
    balancesDone +
    rateMissing.length +
    priceMissing.length +
    gapIds.length +
    (unconverted > 0 ? 1 : 0);

  return {
    balances: { done: balancesDone, total: rows.length, rows },
    rates: {
      done: currencies.length - rateMissing.length,
      total: currencies.length,
      missing: rateMissing,
    },
    prices: { done: held.length - priceMissing.length, total: held.length, missing: priceMissing },
    gaps: { open: gapIds.length, accountIds: gapIds },
    unconverted,
    remaining,
    canLock: detail.status === 'open' && detail.ended && detail.canLock && gapIds.length === 0,
  };
}

/**
 * The month's market gain with the prices being typed (instrument id → price × 10⁴): the stored
 * market gain plus, for each edited holding, its value at the typed price − its current value
 * (a holding without a value counts 0). Base-currency holdings, as the tally values them.
 */
export function marketGainWithPrices(
  tally: Pick<MonthTally, 'legacy'>,
  holdings: readonly MonthHolding[],
  edits: Readonly<Record<string, number>>,
  currency: string,
): number {
  let gain = tally.legacy.marketGain;
  for (const h of holdings) {
    const price = edits[h.instrumentId];
    if (price === undefined) continue;
    const typed = monthHoldingValue({ ...h, price }, currency) ?? 0;
    gain += typed - (h.value ?? 0);
  }
  return gain;
}

// ── The review ──────────────────────────────────────────────────────────────────────────────

/** A category counts as unusual at 1.5× its 12-month average or more (basis points). */
export const UNUSUAL_RATIO_BP = 15_000;
/** Changes and unusual amounts below 1 % of the month's spending are left out. */
export const MIN_SHARE_BP = 100;
/** How many changes, unusual categories and largest expenses the review lists. */
export const REVIEW_TOP = 3;
/** An average needs at least this many months with figures. */
export const MIN_AVERAGE_MONTHS = 3;
/** The months before M that the average covers. */
export const AVERAGE_MONTHS = 12;

export type ReviewTransaction = Pick<
  Transaction,
  | 'id'
  | 'type'
  | 'status'
  | 'date'
  | 'accountId'
  | 'categoryId'
  | 'merchant'
  | 'baseAmount'
  | 'isAdjustment'
>;

export interface MonthReviewInput {
  month: string;
  /** The monthly report's months, M−12 … M in any order (others are ignored). */
  months: readonly ReportMonth[];
  /** M's stored tally. */
  tally: MonthTally;
  /** M's budget lines (top-level categories); null while unknown. */
  budget: readonly { categoryId: string; limit: number | null; spent: number }[] | null;
  /** M's transactions (any status: only confirmed ones count). */
  transactions: readonly ReviewTransaction[];
  /** A category's top-level category id (itself for a top-level one); null if unknown. */
  topLevelOf: (categoryId: string) => string | null;
}

/** What drove the month's change in net worth (the largest bridge part with the change's sign). */
export type ReviewDriver =
  | 'saved'
  | 'spentMore'
  | 'marketGain'
  | 'marketLoss'
  | 'currencyGain'
  | 'currencyLoss'
  | 'unaccounted';

export interface ReviewHeadline {
  income: number | null;
  spending: number | null;
  /** The report's savings: income − spending − unexplained Unaccounted. */
  saved: number | null;
  savingsRateBp: number | null;
  /** Month-end net worth − the previous month-end's; null without both. */
  netWorthChange: number | null;
  driver: ReviewDriver | null;
  /** The driver is at least half of the change ("mostly"), else the largest part ("led by"). */
  driverMostly: boolean;
}

export interface ReviewFigures {
  income: Compared;
  spending: Compared;
  saved: Compared;
  netWorthChange: Compared;
  savingsRateBp: number | null;
  /** The month the figures are compared with (M−1). */
  previousMonth: string;
}

export interface ReviewBudgets {
  /** Categories with a limit in M. */
  withLimit: number;
  within: number;
  /** Largest first; `over` = spent − limit. */
  over: { categoryId: string; over: number }[];
}

export interface ReviewChange {
  categoryId: string | null;
  amount: number;
  previous: number;
  /** amount − previous. */
  change: number;
}

export interface UnusualCategory {
  categoryId: string;
  amount: number;
  average: number;
  /** amount ÷ average in basis points; null for a category with no spending before ("new"). */
  ratioBp: number | null;
}

export interface LargeExpense {
  id: string;
  amount: number;
  categoryId: string | null;
  merchant: string | null;
  date: string;
  /** The unusual top-level category it belongs to, if any, and that category's ratio. */
  unusualCategoryId: string | null;
  ratioBp: number | null;
}

export interface ReviewTracking {
  /** Recorded + unexplained Unaccounted. */
  unaccounted: number;
  /** Its share of spending in basis points; null without spending. */
  shareBp: number | null;
  /** Accounts with an actual balance. */
  accounts: number;
  /** Of those: the actual equals the expected and the account has no adjustment in M. */
  matchedWithoutAdjustment: number;
}

export interface MonthReview {
  month: string;
  figures: ReviewFigures;
  headline: ReviewHeadline;
  /** Why net worth changed (the report's bridge; from the tally when the report has none). */
  bridge: NetWorthBridge | null;
  /** Null when no category had a limit in M (or the budget isn't known). */
  budgets: ReviewBudgets | null;
  changes: ReviewChange[];
  unusual: { categories: UnusualCategory[]; transactions: LargeExpense[] };
  tracking: ReviewTracking;
}

const bp = (part: number, whole: number) => Number(divRound(BigInt(part) * 10_000n, BigInt(whole)));

const mean = (values: readonly number[]) =>
  Number(divRound(BigInt(values.reduce((a, b) => a + b, 0)), BigInt(values.length)));

/** A month's change in net worth from its bridge (null without both month-end figures). */
function netWorthChangeOf(m: ReportMonth | undefined): number | null {
  const b = m?.bridge;
  if (!b || b.opening === null || b.closing === null) return null;
  return b.closing - b.opening;
}

/** The average of the values that exist, or null with fewer than MIN_AVERAGE_MONTHS. */
function averageOf(values: readonly (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length >= MIN_AVERAGE_MONTHS ? mean(known) : null;
}

/** The review of a locked live month (SPEC §6.4 v0.45). */
export function monthReview(input: MonthReviewInput): MonthReview {
  const { month, tally } = input;
  const byMonth = new Map(input.months.map((m) => [m.month, m]));
  const current = byMonth.get(month);
  const previousMonth = addMonths(month, -1);
  const previous = byMonth.get(previousMonth);
  const window = Array.from({ length: AVERAGE_MONTHS }, (_, i) =>
    byMonth.get(addMonths(month, -(i + 1))),
  ).filter((m): m is ReportMonth => m !== undefined && m.combinedInto === null && !m.current);

  // ── Figures against M−1 and the 12-month average ──
  const income = current?.income ?? null;
  const spending = current?.spending ?? null;
  const saved = current?.savings ?? null;
  const bridge =
    current?.bridge ??
    bridgeFromTally(tally, {
      opening: previous?.cashAssetEq ?? null,
    });
  const netWorthChange =
    bridge.opening === null || bridge.closing === null ? null : bridge.closing - bridge.opening;
  const figures: ReviewFigures = {
    income: compareFigure({
      value: income,
      previous: previous?.income ?? null,
      average: averageOf(window.map((m) => m.income)),
    }),
    spending: compareFigure({
      value: spending,
      previous: previous?.spending ?? null,
      average: averageOf(window.map((m) => m.spending)),
    }),
    saved: compareFigure({
      value: saved,
      previous: previous?.savings ?? null,
      average: averageOf(window.map((m) => m.savings)),
    }),
    netWorthChange: compareFigure({
      value: netWorthChange,
      previous: netWorthChangeOf(previous),
      average: averageOf(window.map((m) => netWorthChangeOf(m))),
    }),
    savingsRateBp: current?.savingsRateBp ?? null,
    previousMonth,
  };

  // ── The headline: the largest bridge part with the change's sign ──
  let driver: ReviewDriver | null = null;
  let driverMostly = false;
  if (netWorthChange !== null && netWorthChange !== 0) {
    const sign = Math.sign(netWorthChange);
    const parts: [number | null, ReviewDriver, ReviewDriver][] = [
      [bridge.saved, 'saved', 'spentMore'],
      [bridge.marketGain, 'marketGain', 'marketLoss'],
      [bridge.fxEffect, 'currencyGain', 'currencyLoss'],
      [bridge.unaccounted, 'unaccounted', 'unaccounted'],
    ];
    let best = 0;
    for (const [v, up, down] of parts) {
      if (v === null || Math.sign(v) !== sign || Math.abs(v) <= best) continue;
      best = Math.abs(v);
      driver = v > 0 ? up : down;
    }
    driverMostly = driver !== null && best * 2 >= Math.abs(netWorthChange);
  }
  const headline: ReviewHeadline = {
    income,
    spending,
    saved,
    savingsRateBp: figures.savingsRateBp,
    netWorthChange,
    driver,
    driverMostly,
  };

  // ── Budgets ──
  const limited = (input.budget ?? []).filter(
    (l): l is { categoryId: string; limit: number; spent: number } => l.limit !== null,
  );
  const budgets: ReviewBudgets | null =
    limited.length === 0
      ? null
      : {
          withLimit: limited.length,
          within: limited.filter((l) => l.spent <= l.limit).length,
          over: limited
            .filter((l) => l.spent > l.limit)
            .map((l) => ({ categoryId: l.categoryId, over: l.spent - l.limit }))
            .sort((a, b) => b.over - a.over),
        };

  // ── Biggest changes against M−1 (top-level categories; Unaccounted is under Tracking) ──
  const floor =
    spending !== null && spending > 0
      ? Number(divRound(BigInt(spending) * BigInt(MIN_SHARE_BP), 10_000n))
      : 0;
  const spendOf = (m: ReportMonth | undefined) =>
    (m?.spendingByCategory ?? []).filter((c) => c.categoryId !== UNACCOUNTED_ID);
  const changes: ReviewChange[] = [];
  if (current && previous && previous.spending !== null) {
    const now = new Map<string | null, number>();
    const before = new Map<string | null, number>();
    for (const c of spendOf(current))
      now.set(c.categoryId, (now.get(c.categoryId) ?? 0) + c.amount);
    for (const c of spendOf(previous)) {
      before.set(c.categoryId, (before.get(c.categoryId) ?? 0) + c.amount);
    }
    for (const key of new Set([...now.keys(), ...before.keys()])) {
      const amount = now.get(key) ?? 0;
      const prev = before.get(key) ?? 0;
      const change = amount - prev;
      if (change !== 0 && Math.abs(change) >= floor) {
        changes.push({ categoryId: key, amount, previous: prev, change });
      }
    }
    changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || b.amount - a.amount);
    changes.splice(REVIEW_TOP);
  }

  // ── Unusual categories: ≥ 1.5× their average over the months with figures ──
  const withSpending = window.filter((m) => m.spending !== null);
  const categories: UnusualCategory[] = [];
  if (current && withSpending.length >= MIN_AVERAGE_MONTHS) {
    for (const c of spendOf(current)) {
      if (c.categoryId === null || c.amount <= 0) continue;
      const history = withSpending.map(
        (m) => m.spendingByCategory.find((x) => x.categoryId === c.categoryId)?.amount ?? 0,
      );
      const average = mean(history);
      if (c.amount - average < floor || c.amount - average <= 0) continue;
      if (average <= 0) {
        categories.push({ categoryId: c.categoryId, amount: c.amount, average: 0, ratioBp: null });
        continue;
      }
      const ratioBp = bp(c.amount, average);
      if (ratioBp >= UNUSUAL_RATIO_BP) {
        categories.push({ categoryId: c.categoryId, amount: c.amount, average, ratioBp });
      }
    }
    categories.sort((a, b) => b.amount - b.average - (a.amount - a.average));
    categories.splice(REVIEW_TOP);
  }

  // ── The month's largest expenses ──
  const unusualById = new Map(categories.map((c) => [c.categoryId, c]));
  const transactions: LargeExpense[] = input.transactions
    .filter(
      (t): t is ReviewTransaction & { baseAmount: number } =>
        t.type === 'expense' &&
        t.status === 'confirmed' &&
        !t.isAdjustment &&
        t.baseAmount !== null &&
        monthOf(t.date) === month,
    )
    .sort((a, b) => b.baseAmount - a.baseAmount || a.date.localeCompare(b.date))
    .slice(0, REVIEW_TOP)
    .map((t) => {
      const top = t.categoryId ? input.topLevelOf(t.categoryId) : null;
      const unusual = top ? unusualById.get(top) : undefined;
      return {
        id: t.id,
        amount: t.baseAmount,
        categoryId: t.categoryId,
        merchant: t.merchant,
        date: t.date,
        unusualCategoryId: unusual?.categoryId ?? null,
        ratioBp: unusual?.ratioBp ?? null,
      };
    });

  // ── Tracking ──
  const unaccounted = (current?.unaccountedRecorded ?? 0) + (current?.unaccountedUnexplained ?? 0);
  const adjusted = new Set(
    input.transactions
      .filter((t) => t.isAdjustment && t.status === 'confirmed' && monthOf(t.date) === month)
      .map((t) => t.accountId),
  );
  const entered = tally.accounts.filter((r) => r.actual !== null);
  const tracking: ReviewTracking = {
    unaccounted,
    shareBp: spending !== null && spending > 0 ? bp(unaccounted, spending) : null,
    accounts: entered.length,
    matchedWithoutAdjustment: entered.filter(
      (r) => r.unaccounted === 0 && !adjusted.has(r.accountId),
    ).length,
  };

  return {
    month,
    figures,
    headline,
    bridge,
    budgets,
    changes,
    unusual: { categories, transactions },
    tracking,
  };
}

const DRIVER_PHRASE: Record<ReviewDriver, string> = {
  saved: 'savings',
  spentMore: 'spending more than was earned',
  marketGain: 'market gains',
  marketLoss: 'market losses',
  currencyGain: 'currency gains',
  currencyLoss: 'currency losses',
  unaccounted: 'unaccounted money',
};

/** A basis-point rate as a whole percent: 3125 → "31 %". */
function wholePercent(rateBp: number): string {
  return `${Number(divRound(BigInt(rateBp), 100n))} %`;
}

/**
 * The review's sentence from fixed, neutral templates (SPEC §6.4 v0.45): what was saved, then how
 * net worth moved and what drove it. `money` formats a positive amount (whole units).
 */
export function reviewSentence(h: ReviewHeadline, money: (minor: number) => string): string {
  const parts: string[] = [];
  if (h.income === null || h.income === 0) {
    parts.push(
      h.spending !== null && h.spending !== 0
        ? `No income was recorded; spending was ${money(Math.abs(h.spending))}.`
        : 'No income or spending was recorded.',
    );
  } else if (h.saved !== null && h.saved >= 0) {
    const rate = h.savingsRateBp !== null ? ` (${wholePercent(h.savingsRateBp)} of income)` : '';
    parts.push(`You saved ${money(h.saved)}${rate}.`);
  } else if (h.saved !== null) {
    parts.push(`You spent ${money(-h.saved)} more than you earned.`);
  } else if (h.spending !== null) {
    parts.push(`Income was ${money(h.income)} and spending ${money(Math.abs(h.spending))}.`);
  }

  if (h.netWorthChange === 0) parts.push('Net worth didn’t change.');
  else if (h.netWorthChange !== null) {
    const moved = h.netWorthChange > 0 ? 'rose' : 'fell';
    const by = h.driver
      ? `, ${h.driverMostly ? 'mostly from' : 'led by'} ${DRIVER_PHRASE[h.driver]}`
      : '';
    parts.push(`Net worth ${moved} ${money(Math.abs(h.netWorthChange))}${by}.`);
  }
  return parts.join(' ');
}
