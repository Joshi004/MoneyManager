/**
 * Reports and trends (SPEC §6.9, Phase 6): the month figures of imported and live months, the
 * period's spending by category, merchant and label, and the currency view. Pure functions: the
 * API runs a few grouped queries and passes their rows in (R16, R19).
 */
import { z } from 'zod';
import { addMonths, lastDayOfMonth } from './dates';
import { divRound, fromBase } from './fx';
import { bridgeFromHeadlines, netWorthBridge, type NetWorthBridge } from './net-worth-bridge';
import { CurrencySchema, IdSchema, MonthSchema, type CategoryTotal } from './schemas';
import { closeHeadline, type MonthListItem } from './tally';

/** The longest period one report covers (20 years). */
export const REPORT_MAX_MONTHS = 240;
/** How many merchants a report lists. */
export const REPORT_TOP_MERCHANTS = 20;

/** Whole months from `from` to `to`, both included (0 when `to` is earlier). */
export function monthCount(from: string, to: string): number {
  const index = (m: string) => {
    const [y, mo] = m.split('-').map(Number) as [number, number];
    return y * 12 + mo;
  };
  return Math.max(0, index(to) - index(from) + 1);
}

/** Every month from `from` to `to`, both included. */
export function monthsBetween(from: string, to: string): string[] {
  const n = monthCount(from, to);
  return Array.from({ length: n }, (_, i) => addMonths(from, i));
}

export const ReportQuerySchema = z
  .object({
    /** First month; omitted = the first month with data ("All time"). */
    from: MonthSchema.optional(),
    /** Last month; omitted = the current month. */
    to: MonthSchema.optional(),
    accountId: IdSchema.optional(),
    categoryId: IdSchema.optional(),
    labelId: IdSchema.optional(),
    /** Show the figures in this currency (default: the base currency). */
    currency: CurrencySchema.optional(),
    /**
     * `false`: leave out an account filter's balances (U13: Stats' comparison request, which
     * doesn't show them; the balance pass reads every transaction of the account, R19).
     */
    withBalance: z.enum(['true', 'false']).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'The period must start on or before the month it ends',
    path: ['from'],
  })
  .refine((q) => !q.from || !q.to || monthCount(q.from, q.to) <= REPORT_MAX_MONTHS, {
    message: `A report covers at most ${REPORT_MAX_MONTHS} months`,
    path: ['from'],
  });
export type ReportQuery = z.infer<typeof ReportQuerySchema>;

// ---------- Inputs (rows from the API's grouped queries) ----------

/** The columns of a `month_closes` row that reports read (never `figures_json`). */
export interface ReportCloseRow {
  month: string;
  kind: 'full' | 'snapshot_only';
  status: 'open' | 'locked';
  combinedInto: string | null;
  totalCash: number | null;
  /** Imported: Fixed + Other Income. Live: the tally's income (not used by reports). */
  income: number | null;
  /** Imported: Counted + Extracted (+ corrections). */
  countedExpense: number | null;
  netInvested: number | null;
  /** Imported: the sheet's Invested. */
  invested: number | null;
  /** Imported: −Deficit. Live: the tally's Unaccounted spend stored at lock. */
  unaccountedSpend: number | null;
  assetValue: number | null;
  /** Locked live months: the FX effect stored at lock (§6.4). Imported months: 0 by convention. */
  fxEffect: number | null;
  /** Locked live months: stored at lock. Imported months: the sheet's Passive Income. */
  marketGain: number | null;
  /** The first live month after imported ones: `TallyTotals.startCorrected`, stored at lock. */
  startCorrected?: number | null;
  notes: string | null;
}

/** Household-wide sums for one calendar month (confirmed, not transfers), base currency. */
export interface ReportTotalsRow {
  month: string;
  income: number;
  /** Expenses − refunds. */
  spending: number;
  /** Expenses − refunds − income in the "Unaccounted" category: gaps recorded at close. */
  unaccountedNet: number;
  /** Rows left out because they have no base amount. */
  unconverted: number;
}

/** Filtered spending (expenses − refunds, base currency) for one calendar month and key. */
export interface ReportSpendRow {
  month: string;
  /** A category id, a merchant key (trimmed, lower case) or a label id; null = none. */
  key: string | null;
  spending: number;
}

export interface ReportMerchantRow extends ReportSpendRow {
  /** How the merchant is written (one of the spellings). */
  name: string | null;
  count: number;
}

export interface ReportLabelRow extends ReportSpendRow {
  name: string;
}

export interface ReportBalance {
  accountId: string;
  name: string;
  currency: string;
  /** Month-end balances from the account's snapshots, in its own currency. */
  points: { month: string; balance: number }[];
  /**
   * The ledger's month-end balances (v0.40, U10): opening balance + confirmed transactions up to
   * each month's last day, for the months of the period from the opening date on.
   */
  ledger: { month: string; balance: number }[];
  /** Today's balance, in its own currency. */
  today: number;
}

export interface ReportInput {
  from: string;
  to: string;
  currentMonth: string;
  baseCurrency: string;
  /** The currency to show; the base currency unless the owner picked another. */
  currency: string;
  /** Per month: "1 `currency` = x base", scaled by 10¹⁰. Unused in the base currency. */
  rates: Readonly<Record<string, number>>;
  closes: readonly ReportCloseRow[];
  totals: readonly ReportTotalsRow[];
  /** Spending by top-level category, or by sub-category when a category filter is set. */
  categorySpend: readonly ReportSpendRow[];
  merchantSpend: readonly ReportMerchantRow[];
  labelSpend: readonly ReportLabelRow[];
  categories: readonly { id: string; name: string }[];
  filtered: boolean;
  balance?: ReportBalance | null;
  /** The first month with data (a close or a confirmed transaction); null when there is none. */
  firstMonth?: string | null;
}

// ---------- Output ----------

export interface ReportMonth {
  month: string;
  kind: 'imported' | 'live';
  status: 'open' | 'locked';
  /** The current month: its figures so far. */
  current: boolean;
  /** A month the sheet skipped: its transactions count in this month instead. */
  combinedInto: string | null;
  /** The skipped months whose transactions count in this one. */
  combinedFrom: string[];
  /** The figures, in the report's currency; null where SPEC §6.9 has none. */
  income: number | null;
  spending: number | null;
  unaccountedRecorded: number | null;
  unaccountedUnexplained: number | null;
  savings: number | null;
  /** Savings ÷ Income in basis points (1 % = 100); null when Income ≤ 0 or there are no savings. */
  savingsRateBp: number | null;
  netInvested: number | null;
  totalCash: number | null;
  cashAssetEq: number | null;
  /**
   * The FX effect stored at lock (§6.4): locked live months; null for imported months (the sheet's
   * Deficit holds it, U11) and open ones (U13).
   */
  fxEffect: number | null;
  /** Market gain: locked live months (stored at lock) and imported ones (Passive Income); else null. */
  marketGain: number | null;
  /**
   * Why net worth changed this month (SPEC §6.9, U11's bridge from the stored figures): for a
   * month with a month-end figure that isn't combined into another; null otherwise.
   */
  bridge: NetWorthBridge | null;
  notes: string | null;
  /** The filtered spending by category key (see `categorySpend`). */
  spendingByCategory: { categoryId: string | null; amount: number }[];
  /** "1 currency = x base" used for this month (null in the base currency or when missing). */
  rate: number | null;
}

export interface ReportTotals {
  income: number;
  spending: number;
  unaccountedRecorded: number;
  unaccountedUnexplained: number;
  /** Over the months that have savings (closed and imported). */
  savings: number;
  savingsRateBp: number | null;
}

export interface ReportResponse {
  from: string;
  to: string;
  baseCurrency: string;
  currency: string;
  filtered: boolean;
  months: ReportMonth[];
  totals: ReportTotals;
  /** The period's filtered spending by category, largest first. */
  categories: CategoryTotal[];
  /** The largest merchants of the period (filtered). */
  merchants: { key: string; name: string; amount: number; count: number }[];
  /** Spending without a merchant (counted, not listed). */
  noMerchant: { amount: number; count: number };
  labels: { labelId: string; name: string; amount: number }[];
  /** With an account filter: its month-end balances (own currency); otherwise null. */
  balance: ReportBalance | null;
  /** Transactions left out because they have no base amount. */
  unconvertedCount: number;
  /** Months with figures but no rate for the chosen currency (their figures are null). */
  missingRates: string[];
  /** The first month with data (a close or a confirmed transaction); null when there is none. */
  firstMonth: string | null;
}

// ---------- Rules ----------

/** Month → the month it's combined into (skipped months only). */
export function combinedMap(closes: readonly Pick<ReportCloseRow, 'month' | 'combinedInto'>[]) {
  const map = new Map<string, string>();
  for (const c of closes) if (c.combinedInto) map.set(c.month, c.combinedInto);
  return map;
}

/** The month a calendar month's transactions count in: a skipped month folds into the next (v0.10). */
export function reportMonthOf(month: string, combined: ReadonlyMap<string, string>): string {
  return combined.get(month) ?? month;
}

/**
 * The first calendar month whose transactions count in a report from `from` to `to`: earlier
 * than `from` when a skipped month folds into a month of the period.
 */
export function reportSourceFrom(
  from: string,
  to: string,
  combined: ReadonlyMap<string, string>,
): string {
  let first = from;
  for (const [month, into] of combined) {
    if (into >= from && into <= to && month < first) first = month;
  }
  return first;
}

/** The dates behind a report month, for drill-down: from the first combined month's 1st. */
export function reportMonthRange(m: Pick<ReportMonth, 'month' | 'combinedFrom'>): {
  from: string;
  to: string;
} {
  const first = [m.month, ...m.combinedFrom].sort()[0]!;
  return { from: `${first}-01`, to: lastDayOfMonth(m.month) };
}

/** Savings ÷ income in basis points, rounded half away from zero; null when income ≤ 0. */
export function savingsRateBp(savings: number | null, income: number | null): number | null {
  if (savings === null || income === null || income <= 0) return null;
  return Number(divRound(BigInt(savings) * 10_000n, BigInt(income)));
}

interface MonthAcc {
  income: number;
  spending: number;
  unaccountedNet: number;
  categories: Map<string | null, number>;
}

/** Build the report: month figures (SPEC §6.9 table), period totals and the currency view. */
export function buildReport(input: ReportInput): ReportResponse {
  const { from, to, baseCurrency, currency } = input;
  const months = monthsBetween(from, to);
  const inRange = new Set(months);
  const closeBy = new Map(input.closes.map((c) => [c.month, c]));
  const combined = combinedMap(input.closes);
  // Every close as the months list sees it, so a month's bridge is U11's (its opening may be a
  // month before the period).
  const headlines: MonthListItem[] = input.closes.map((c) => ({
    month: c.month,
    status: c.status,
    lockedAt: null,
    kind: c.kind,
    combinedInto: c.combinedInto,
    headline: closeHeadline(c),
  }));
  const combinedFrom = new Map<string, string[]>();
  for (const [month, into] of combined) {
    combinedFrom.set(into, [...(combinedFrom.get(into) ?? []), month].sort());
  }

  const acc = new Map<string, MonthAcc>(
    months.map((m) => [m, { income: 0, spending: 0, unaccountedNet: 0, categories: new Map() }]),
  );
  const target = (month: string) => {
    const m = reportMonthOf(month, combined);
    return inRange.has(m) ? m : undefined;
  };
  let unconvertedCount = 0;
  for (const r of input.totals) {
    const m = target(r.month);
    if (!m) continue;
    const a = acc.get(m)!;
    a.income += r.income;
    a.spending += r.spending;
    a.unaccountedNet += r.unaccountedNet;
    unconvertedCount += r.unconverted;
  }
  for (const r of input.categorySpend) {
    const m = target(r.month);
    if (!m) continue;
    const map = acc.get(m)!.categories;
    map.set(r.key, (map.get(r.key) ?? 0) + r.spending);
  }

  // The currency view: each month at its own rate (SPEC §6.9).
  const sameCurrency = currency === baseCurrency;
  const rateOf = (m: string): number | null => (sameCurrency ? null : (input.rates[m] ?? null));
  const missingRates: string[] = [];

  const baseMonths: ReportMonth[] = months.map((month) => {
    const close = closeBy.get(month);
    const a = acc.get(month)!;
    const imported = close?.kind === 'snapshot_only';
    const base: ReportMonth = {
      month,
      kind: imported ? 'imported' : 'live',
      status: close?.status ?? 'open',
      current: month === input.currentMonth,
      combinedInto: close?.combinedInto ?? null,
      combinedFrom: combinedFrom.get(month) ?? [],
      income: null,
      spending: null,
      unaccountedRecorded: null,
      unaccountedUnexplained: null,
      savings: null,
      savingsRateBp: null,
      netInvested: null,
      totalCash: null,
      cashAssetEq: null,
      fxEffect: null,
      marketGain: null,
      bridge: null,
      notes: close?.notes ?? null,
      spendingByCategory: [],
      rate: null,
    };
    if (close?.combinedInto) return base;

    base.spending = a.spending;
    base.unaccountedRecorded = a.unaccountedNet;
    base.spendingByCategory = [...a.categories.entries()]
      .filter(([, amount]) => amount !== 0)
      .map(([categoryId, amount]) => ({ categoryId, amount }));
    if (imported) {
      if (close.totalCash !== null) {
        // The sheet's figures; Savings stay the sheet's, Unaccounted takes any edit (v0.10).
        const income = close.income ?? 0;
        const savings = income - (close.countedExpense ?? 0) - (close.unaccountedSpend ?? 0);
        base.income = income;
        base.savings = savings;
        base.unaccountedUnexplained = income - a.spending - savings;
        base.netInvested = close.netInvested ?? close.invested ?? 0;
        base.totalCash = close.totalCash;
        base.cashAssetEq = close.totalCash + (close.assetValue ?? 0);
        base.marketGain = close.marketGain ?? null;
      }
    } else {
      base.income = a.income;
      if (close?.status === 'locked') {
        const unexplained = close.unaccountedSpend ?? 0;
        base.unaccountedUnexplained = unexplained;
        base.savings = a.income - a.spending - unexplained;
        base.netInvested = close.netInvested;
        base.totalCash = close.totalCash;
        base.cashAssetEq =
          close.totalCash === null ? null : close.totalCash + (close.assetValue ?? 0);
        base.fxEffect = close.fxEffect ?? null;
        base.marketGain = close.marketGain ?? null;
      }
    }
    base.savingsRateBp = savingsRateBp(base.savings, base.income);
    if (base.cashAssetEq !== null) base.bridge = bridgeFromHeadlines(headlines, month);
    return base;
  });
  const result = sameCurrency
    ? baseMonths
    : baseMonths.map((m) => convertMonth(m, rateOf(m.month), baseCurrency, currency, missingRates));

  // Period totals by key: the sum of the converted months (SPEC §6.9).
  const categoryName = new Map(input.categories.map((c) => [c.id, c.name]));
  const categoryTotals = new Map<string | null, number>();
  for (const m of result) {
    for (const c of m.spendingByCategory) {
      categoryTotals.set(c.categoryId, (categoryTotals.get(c.categoryId) ?? 0) + c.amount);
    }
  }
  const categories: CategoryTotal[] = [...categoryTotals.entries()]
    .filter(([, amount]) => amount !== 0)
    .map(([categoryId, amount]) => ({
      categoryId,
      name: categoryId ? (categoryName.get(categoryId) ?? 'Unknown') : 'Uncategorized',
      amount,
    }))
    .sort((x, y) => y.amount - x.amount || x.name.localeCompare(y.name));

  const converted = (month: string, amount: number): number | null => {
    if (sameCurrency || amount === 0) return amount;
    const rate = rateOf(month);
    return rate === null ? null : fromBase(amount, rate, baseCurrency, currency);
  };

  const merchantTotals = new Map<string, { name: string; amount: number; count: number }>();
  const noMerchant = { amount: 0, count: 0 };
  for (const r of input.merchantSpend) {
    const m = target(r.month);
    if (!m) continue;
    const amount = converted(m, r.spending);
    if (amount === null) continue;
    if (r.key === null) {
      noMerchant.amount += amount;
      noMerchant.count += r.count;
      continue;
    }
    const t = merchantTotals.get(r.key) ?? { name: r.name ?? r.key, amount: 0, count: 0 };
    t.amount += amount;
    t.count += r.count;
    merchantTotals.set(r.key, t);
  }
  const merchants = [...merchantTotals.entries()]
    .map(([key, t]) => ({ key, ...t }))
    .filter((t) => t.amount !== 0)
    .sort((x, y) => y.amount - x.amount || x.name.localeCompare(y.name))
    .slice(0, REPORT_TOP_MERCHANTS);

  const labelTotals = new Map<string, { name: string; amount: number }>();
  for (const r of input.labelSpend) {
    const m = target(r.month);
    if (!m || r.key === null) continue;
    const amount = converted(m, r.spending);
    if (amount === null) continue;
    const t = labelTotals.get(r.key) ?? { name: r.name, amount: 0 };
    t.amount += amount;
    labelTotals.set(r.key, t);
  }
  const labels = [...labelTotals.entries()]
    .map(([labelId, t]) => ({ labelId, ...t }))
    .filter((t) => t.amount !== 0)
    .sort((x, y) => y.amount - x.amount || x.name.localeCompare(y.name));

  return {
    from,
    to,
    baseCurrency,
    currency,
    filtered: input.filtered,
    months: result,
    // The savings rate doesn't depend on the currency: take it from the base figures.
    totals: { ...periodTotals(result), savingsRateBp: periodTotals(baseMonths).savingsRateBp },
    categories,
    merchants,
    noMerchant,
    labels,
    balance: input.balance ?? null,
    unconvertedCount,
    missingRates,
    firstMonth: input.firstMonth ?? null,
  };
}

const MONEY_FIELDS = [
  'income',
  'spending',
  'unaccountedRecorded',
  'unaccountedUnexplained',
  'savings',
  'netInvested',
  'totalCash',
  'cashAssetEq',
  'fxEffect',
  'marketGain',
] as const;

/** One month's figures at its rate. Without a rate, figures become null and the month is listed. */
function convertMonth(
  m: ReportMonth,
  rate: number | null,
  base: string,
  currency: string,
  missing: string[],
): ReportMonth {
  const hasFigures =
    MONEY_FIELDS.some((f) => m[f] !== null && m[f] !== 0) || m.spendingByCategory.length > 0;
  if (rate === null) {
    if (!hasFigures) return m;
    missing.push(m.month);
    const out: ReportMonth = { ...m, spendingByCategory: [], bridge: null };
    for (const f of MONEY_FIELDS) out[f] = null;
    return out;
  }
  const cv = (v: number | null) => (v === null ? null : fromBase(v, rate, base, currency));
  const out: ReportMonth = { ...m, rate };
  for (const f of MONEY_FIELDS) out[f] = cv(m[f]);
  // Each part at the month's rate; Other changes recomputed so the bridge still adds up (U13).
  const b = m.bridge;
  out.bridge = b
    ? netWorthBridge({
        month: b.month,
        opening: cv(b.opening),
        closing: cv(b.closing),
        income: cv(b.income),
        spending: cv(b.spending),
        unaccountedSpend: b.unaccounted === null ? null : cv(0 - b.unaccounted),
        fxEffect: cv(b.fxEffect),
        marketGain: cv(b.marketGain),
        startCorrected: cv(b.startCorrected),
        soFar: b.soFar,
        imported: b.imported,
      })
    : null;
  out.spendingByCategory = m.spendingByCategory.map((c) => ({
    ...c,
    amount: fromBase(c.amount, rate, base, currency),
  }));
  return out;
}

/** Period totals: sums of the months; the savings rate over the months that have savings. */
export function periodTotals(months: readonly ReportMonth[]): ReportTotals {
  let income = 0;
  let spending = 0;
  let recorded = 0;
  let unexplained = 0;
  let savings = 0;
  let savingsIncome = 0;
  for (const m of months) {
    income += m.income ?? 0;
    spending += m.spending ?? 0;
    recorded += m.unaccountedRecorded ?? 0;
    unexplained += m.unaccountedUnexplained ?? 0;
    if (m.savings !== null && m.income !== null) {
      savings += m.savings;
      savingsIncome += m.income;
    }
  }
  return {
    income,
    spending,
    unaccountedRecorded: recorded,
    unaccountedUnexplained: unexplained,
    savings,
    savingsRateBp: savingsRateBp(savings, savingsIncome),
  };
}
