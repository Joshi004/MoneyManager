/**
 * Stats (SPEC §6.9, UX_PLAN U13): the periods, the previous period and the 12-month average each
 * key figure is compared with, rolling averages for the trend line, a month's or category's top
 * drivers, and the net-worth series with each month's drivers. Pure; months are `YYYY-MM`, money
 * is integer minor units and every division rounds half away from zero (R13).
 */
import { addMonths, financialYear, lastDayOfMonth, monthOf } from './dates';
import { divRound } from './fx';
import {
  REPORT_MAX_MONTHS,
  monthCount,
  monthsBetween,
  savingsRateBp,
  type ReportMonth,
} from './reports';

// ── Periods ─────────────────────────────────────────────────────────────────────────────────

export const STATS_PERIODS = ['1m', '3m', '12m', 'ytd', 'fy', 'all', 'custom'] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

/** The period control's labels. */
export const STATS_PERIOD_LABEL: Record<StatsPeriod, string> = {
  '1m': '1M',
  '3m': '3M',
  '12m': '12M',
  ytd: 'YTD',
  fy: 'FY',
  all: 'All',
  custom: 'Custom',
};

/** The default period, kept out of the URL. */
export const DEFAULT_STATS_PERIOD: StatsPeriod = '12m';

/** A span of whole months, both ends included. */
export interface MonthSpan {
  from: string;
  to: string;
}

/** A period's months; `from` undefined = from the first month with data ("All"). */
export interface StatsRange {
  from: string | undefined;
  to: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The URL's `period` → a period: the legacy `year` (Reports) is YTD; anything else unknown is 12M. */
export function parseStatsPeriod(value: string | null | undefined): StatsPeriod {
  if (value === 'year') return 'ytd';
  return (STATS_PERIODS as readonly string[]).includes(value ?? '')
    ? (value as StatsPeriod)
    : DEFAULT_STATS_PERIOD;
}

/**
 * A period's months (U13 decision 2): 1M the current month so far; 3M and 12M the current month
 * and the 2 or 11 before it; YTD from January; FY from April (the Indian financial year); All from
 * the first month with data; Custom whole months, swapped when reversed, never past the current
 * month and at most a report's length.
 */
export function periodRange(
  period: StatsPeriod,
  current: string,
  custom: { from?: string | null; to?: string | null } = {},
): StatsRange {
  switch (period) {
    case '1m':
      return { from: current, to: current };
    case '3m':
      return { from: addMonths(current, -2), to: current };
    case 'ytd':
      return { from: `${current.slice(0, 4)}-01`, to: current };
    case 'fy':
      return { from: monthOf(financialYear(`${current}-01`).from), to: current };
    case 'all':
      return { from: undefined, to: current };
    case 'custom': {
      const clamp = (m: string | null | undefined, fallback: string) =>
        m && MONTH.test(m) ? (m > current ? current : m) : fallback;
      const a = clamp(custom.from, addMonths(current, -11));
      const b = clamp(custom.to, current);
      const [from, to] = a <= b ? [a, b] : [b, a];
      const earliest = addMonths(to, -(REPORT_MAX_MONTHS - 1));
      return { from: from < earliest ? earliest : from, to };
    }
    default:
      return { from: addMonths(current, -11), to: current };
  }
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** '2019-03' → 'Mar 2019'. */
export function shortMonthName(month: string): string {
  return `${MONTH_SHORT[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** 'Jan 2019 – Jun 2019', or one month's name. */
export function spanLabel(span: MonthSpan): string {
  return span.from === span.to
    ? shortMonthName(span.from)
    : `${shortMonthName(span.from)} – ${shortMonthName(span.to)}`;
}

/** The key-figures card's title: "Last 12 months", "2026 so far", "FY 2026–27 so far", … */
export function statsPeriodTitle(period: StatsPeriod, range: StatsRange): string {
  switch (period) {
    case '1m':
      return 'This month';
    case '3m':
      return 'Last 3 months';
    case '12m':
      return 'Last 12 months';
    case 'ytd':
      return `${range.to.slice(0, 4)} so far`;
    case 'fy':
      return `${financialYear(`${range.to}-01`).label} so far`;
    case 'all':
      return 'All time';
    case 'custom':
      return spanLabel({ from: range.from ?? range.to, to: range.to });
  }
}

/** How far the previous span lies before the period, in months (its months align by offset). */
function previousShift(period: StatsPeriod, span: MonthSpan): number {
  return period === 'ytd' || period === 'fy' ? 12 : monthCount(span.from, span.to);
}

/**
 * The span a period is compared with (U13 decision 3): the same number of months right before
 * (1M, 3M, 12M, Custom); the same months a year earlier (YTD, FY); none for All.
 */
export function previousSpan(period: StatsPeriod, range: StatsRange): MonthSpan | null {
  if (period === 'all' || range.from === undefined) return null;
  const shift = previousShift(period, { from: range.from, to: range.to });
  return { from: addMonths(range.from, -shift), to: addMonths(range.to, -shift) };
}

/** "vs previous 12 months", "vs Jan 2019", "vs 2025", "vs FY 2025–26", "vs Jan 2018 – Jun 2018". */
export function previousLabel(period: StatsPeriod, previous: MonthSpan): string {
  const n = monthCount(previous.from, previous.to);
  switch (period) {
    case '3m':
    case '12m':
      return `vs previous ${n} months`;
    case 'ytd':
      return `vs ${previous.to.slice(0, 4)}`;
    case 'fy':
      return `vs ${financialYear(`${previous.to}-01`).label}`;
    default:
      return `vs ${spanLabel(previous)}`;
  }
}

/**
 * The one extra report a period needs for its comparisons: the previous span, the 12 months
 * before the period (the average and the trend line's first points) and one month more (the
 * month-end net worth that opens the average's year). Null for All.
 */
export function comparisonSpan(period: StatsPeriod, range: StatsRange): MonthSpan | null {
  if (period === 'all' || range.from === undefined) return null;
  const shift = previousShift(period, { from: range.from, to: range.to });
  return { from: addMonths(range.from, -Math.max(shift, 12) - 1), to: addMonths(range.from, -1) };
}

/**
 * How much of a period has passed: `months` whole months, plus `partial` (today's day of the
 * current month) when the period ends in the current month. Kept as integers so the maths stays
 * exact (R13): the elapsed time is months + day ÷ days.
 */
export interface Elapsed {
  months: number;
  partial: { day: number; days: number } | null;
}

export function elapsed(range: MonthSpan, current: string, today: string): Elapsed {
  const n = monthCount(range.from, range.to);
  if (range.to !== current) return { months: n, partial: null };
  const days = Number(lastDayOfMonth(current).slice(8, 10));
  return { months: n - 1, partial: { day: Number(today.slice(8, 10)), days } };
}

/** `amount` × the elapsed time ÷ `per` months, rounded (the average over the elapsed time). */
function scaleByElapsed(amount: number, per: number, e: Elapsed): number {
  const days = BigInt(e.partial?.days ?? 1);
  const numerator = BigInt(e.months) * days + BigInt(e.partial?.day ?? 0);
  return Number(divRound(BigInt(amount) * numerator, BigInt(per) * days));
}

/** A period's figure per month on average (for periods of 12 months or longer). */
export function perMonth(value: number | null, e: Elapsed): number | null {
  if (value === null) return null;
  const days = BigInt(e.partial?.days ?? 1);
  const numerator = BigInt(e.months) * days + BigInt(e.partial?.day ?? 0);
  return numerator === 0n ? null : Number(divRound(BigInt(value) * days, numerator));
}

/** A share of a month: `amount` × day ÷ days (the previous span's aligned month, decision 4). */
function prorate(amount: number, partial: { day: number; days: number }): number {
  return Number(divRound(BigInt(amount) * BigInt(partial.day), BigInt(partial.days)));
}

// ── Comparisons ─────────────────────────────────────────────────────────────────────────────

/** A figure with what it's compared with (U13; the shape U14's month review uses). */
export interface Compared {
  value: number | null;
  previous: number | null;
  average: number | null;
  /** (value − previous) ÷ |previous| in basis points; null without a previous figure or at 0. */
  changeBp: number | null;
}

export function compareFigure(f: {
  value: number | null;
  previous: number | null;
  average?: number | null;
}): Compared {
  const { value, previous } = f;
  const changeBp =
    value === null || previous === null || previous === 0
      ? null
      : Number(divRound(BigInt(value - previous) * 10_000n, BigInt(Math.abs(previous))));
  return { value, previous, average: f.average ?? null, changeBp };
}

export interface SavingsRateCompared {
  valueBp: number | null;
  previousBp: number | null;
  averageBp: number | null;
  /** valueBp − previousBp: percentage points × 100 (310 = "▲ 3.1 pts"). */
  changePts: number | null;
}

export interface StatsSummary {
  income: Compared;
  spending: Compared;
  /** Over the months that have savings (closed and imported); compared month for month. */
  saved: Compared;
  savingsRate: SavingsRateCompared;
  /**
   * The month-end net worth's change: `from` is the opening month-end, `to` the latest one;
   * `missing` the opening month-end the change needs when the period has a month-end but that one
   * isn't stored (null otherwise).
   */
  netWorth: {
    change: Compared;
    from: string | null;
    to: string | null;
    missing: string | null;
  } | null;
  /** The span the previous figures cover (null for All or before the first month with data). */
  previous: MonthSpan | null;
  elapsed: Elapsed;
  /** The period ends in the current month: its figures are so far. */
  partial: boolean;
  /** The 12-month average is shown (periods shorter than 12 months). */
  averageShown: boolean;
}

export interface StatsSummaryInput {
  /** The period's months (the report's). */
  months: readonly ReportMonth[];
  /** The comparison report's months (`comparisonSpan`); null when there is none. */
  compare: readonly ReportMonth[] | null;
  period: StatsPeriod;
  /** The period's months as reported (`report.from`, `report.to`). */
  range: MonthSpan;
  current: string;
  /** Today, `YYYY-MM-DD`. */
  today: string;
  /** The first month with data: months before it are "no data", not zero. */
  firstMonth: string | null;
  /** A filter is set: only spending (the filtered spending) is figured. */
  filtered?: boolean;
}

type Figure = 'income' | 'spending';

/** A month's spending under the filters: Σ its spending by category. */
function filteredSpending(m: ReportMonth): number {
  return m.spendingByCategory.reduce((sum, c) => sum + c.amount, 0);
}

/** Σ of the non-null values; null when every one is null (or there are none). */
function sumOf(values: readonly (number | null)[]): number | null {
  let sum: number | null = null;
  for (const v of values) if (v !== null) sum = (sum ?? 0) + v;
  return sum;
}

const EMPTY: Compared = { value: null, previous: null, average: null, changeBp: null };

/**
 * The key figures of a period with their comparisons (U13 decisions 3–5):
 * - the previous span's figures; when the period ends in the current month, the previous span's
 *   last month counts only today's share of it, so both cover the same time;
 * - the 12-month average: the mean of the 12 months before the period (those with data, at least
 *   3) × the elapsed time; shown for periods shorter than 12 months;
 * - Saved and the savings rate over the months that have savings, against the same months of the
 *   previous span (no prorating: an open month has none);
 * - net worth's change from the month-end before the period to the latest one in it.
 */
export function statsSummary(input: StatsSummaryInput): StatsSummary {
  const { months, period, range, current, today, firstMonth } = input;
  const e = elapsed(range, current, today);
  const partial = range.to === current;
  const n = monthCount(range.from, range.to);
  const averageShown = period !== 'all' && n < 12;
  const byMonth = new Map<string, ReportMonth>();
  for (const m of input.compare ?? []) byMonth.set(m.month, m);
  for (const m of months) byMonth.set(m.month, m);
  const hasData = (month: string) => firstMonth !== null && month >= firstMonth;

  const prevSpan = previousSpan(period, range);
  const previous =
    prevSpan &&
    hasData(prevSpan.from) &&
    monthsBetween(prevSpan.from, prevSpan.to).every((m) => byMonth.has(m))
      ? prevSpan
      : null;
  const prevMonths = previous ? monthsBetween(previous.from, previous.to) : [];
  const periodMonths = monthsBetween(range.from, range.to);

  // The 12 months before the period that have data.
  const trailing = monthsBetween(addMonths(range.from, -12), addMonths(range.from, -1)).filter(
    (m) => hasData(m) && byMonth.has(m),
  );

  const valueOf = (m: ReportMonth | undefined, f: Figure): number | null => {
    if (!m) return null;
    if (f === 'spending' && input.filtered) return m.combinedInto ? null : filteredSpending(m);
    return m[f];
  };

  const figure = (f: Figure): Compared => {
    const value = sumOf(months.map((m) => valueOf(m, f)));
    let prev: number | null = null;
    if (previous) {
      prev = sumOf(
        prevMonths.map((month, i) => {
          const v = valueOf(byMonth.get(month), f);
          return v !== null && partial && e.partial && i === prevMonths.length - 1
            ? prorate(v, e.partial)
            : v;
        }),
      );
    }
    let average: number | null = null;
    if (averageShown && trailing.length >= 3) {
      const sum = sumOf(trailing.map((m) => valueOf(byMonth.get(m), f)));
      if (sum !== null) average = scaleByElapsed(sum, trailing.length, e);
    }
    return compareFigure({ value, previous: prev, average });
  };

  const spending = figure('spending');
  if (input.filtered) {
    return {
      income: EMPTY,
      spending,
      saved: EMPTY,
      savingsRate: { valueBp: null, previousBp: null, averageBp: null, changePts: null },
      netWorth: null,
      previous,
      elapsed: e,
      partial,
      averageShown,
    };
  }

  // Saved and the savings rate: the period's months with savings, against the same months
  // (by offset) of the previous span.
  const savedMonths = periodMonths.flatMap((month, i) => {
    const m = byMonth.get(month);
    return m && m.savings !== null && m.income !== null ? [{ m, i }] : [];
  });
  const savedValue = sumOf(savedMonths.map(({ m }) => m.savings));
  const savedIncome = sumOf(savedMonths.map(({ m }) => m.income));
  let savedPrev: number | null = null;
  let incomePrev: number | null = null;
  if (previous && savedMonths.length > 0) {
    const aligned = savedMonths.map(({ i }) => byMonth.get(prevMonths[i]!));
    if (aligned.every((m) => m && m.savings !== null && m.income !== null)) {
      savedPrev = sumOf(aligned.map((m) => m!.savings));
      incomePrev = sumOf(aligned.map((m) => m!.income));
    }
  }
  const trailingSaved = trailing
    .map((month) => byMonth.get(month)!)
    .filter((m) => m.savings !== null && m.income !== null);
  let savedAverage: number | null = null;
  let rateAverage: number | null = null;
  if (averageShown && trailingSaved.length >= 3 && savedMonths.length > 0) {
    const sum = sumOf(trailingSaved.map((m) => m.savings))!;
    savedAverage = Number(
      divRound(BigInt(sum) * BigInt(savedMonths.length), BigInt(trailingSaved.length)),
    );
    rateAverage = savingsRateBp(sum, sumOf(trailingSaved.map((m) => m.income)));
  }
  const valueBp = savingsRateBp(savedValue, savedIncome);
  const previousBp = savingsRateBp(savedPrev, incomePrev);

  return {
    income: figure('income'),
    spending,
    saved: compareFigure({ value: savedValue, previous: savedPrev, average: savedAverage }),
    savingsRate: {
      valueBp,
      previousBp,
      averageBp: rateAverage,
      changePts: valueBp === null || previousBp === null ? null : valueBp - previousBp,
    },
    netWorth: netWorthChange(input, byMonth, previous, averageShown),
    previous,
    elapsed: e,
    partial,
    averageShown,
  };
}

/** Net worth's change over the period, its previous span and its 12-month average. */
function netWorthChange(
  input: StatsSummaryInput,
  byMonth: ReadonlyMap<string, ReportMonth>,
  previous: MonthSpan | null,
  averageShown: boolean,
): StatsSummary['netWorth'] {
  const { range, period } = input;
  const cae = (month: string) => byMonth.get(month)?.cashAssetEq ?? null;
  const withFigure = input.months.filter((m) => m.cashAssetEq !== null && !m.combinedInto);
  const latest = withFigure.at(-1)?.month ?? null;
  const from = period === 'all' ? (withFigure[0]?.month ?? null) : addMonths(range.from, -1);
  const value =
    latest && cae(latest) !== null && cae(from!) !== null ? cae(latest)! - cae(from!)! : null;

  let prev: number | null = null;
  if (previous && latest) {
    const shift = monthCount(previous.from, range.from) - 1;
    const prevTo = addMonths(latest, -shift);
    const prevFrom = addMonths(previous.from, -1);
    const a = cae(prevTo);
    const b = cae(prevFrom);
    if (a !== null && b !== null) prev = a - b;
  }
  let average: number | null = null;
  if (averageShown && latest && period !== 'all') {
    const end = cae(addMonths(range.from, -1));
    const start = cae(addMonths(range.from, -13));
    if (end !== null && start !== null) {
      const covered = monthCount(range.from, latest);
      average = Number(divRound(BigInt(end - start) * BigInt(covered), 12n));
    }
  }
  return {
    change: compareFigure({ value, previous: prev, average }),
    from: value === null ? null : from,
    to: value === null ? null : latest,
    missing: value === null && latest !== null && from !== null ? from : null,
  };
}

// ── Trend line, drivers, net-worth series ───────────────────────────────────────────────────

export type RollingField = 'income' | 'spending' | 'savingsRateBp';

/**
 * Each month's rolling average over the `window` months ending with it (the trend's dotted line,
 * U13 decision 18): only months with data (from `firstMonth`), and never the current month, which
 * is still partial; null when fewer than 3 months count. For the savings rate, the window's savings
 * ÷ its income over the months that have savings.
 */
export function rollingAverage(
  months: readonly ReportMonth[],
  field: RollingField,
  firstMonth: string | null,
  window = 12,
): { month: string; value: number | null }[] {
  const byMonth = new Map(months.map((m) => [m.month, m]));
  return months.map(({ month }) => {
    const inWindow = monthsBetween(addMonths(month, -(window - 1)), month)
      .map((m) => byMonth.get(m))
      .filter(
        (m): m is ReportMonth =>
          m !== undefined && !m.current && firstMonth !== null && m.month >= firstMonth,
      );
    if (field === 'savingsRateBp') {
      const saved = inWindow.filter((m) => m.savings !== null && m.income !== null);
      if (saved.length < 3) return { month, value: null };
      return {
        month,
        value: savingsRateBp(sumOf(saved.map((m) => m.savings)), sumOf(saved.map((m) => m.income))),
      };
    }
    if (inWindow.length < 3) return { month, value: null };
    const sum = sumOf(inWindow.map((m) => m[field]));
    return {
      month,
      value: sum === null ? null : Number(divRound(BigInt(sum), BigInt(inWindow.length))),
    };
  });
}

export interface Driver<K> {
  key: K;
  amount: number;
  previous: number;
  delta: number;
}

/**
 * What changed most between two sets of amounts (a month's categories against the month before,
 * a category's sub-categories against the previous span): by the size of the change, then by the
 * amount. A key missing on one side counts 0 there.
 */
export function topDrivers<K>(
  current: readonly { key: K; amount: number }[],
  previous: readonly { key: K; amount: number }[],
  k = 3,
): Driver<K>[] {
  const rows = new Map<K, Driver<K>>();
  for (const c of current) {
    const r = rows.get(c.key) ?? { key: c.key, amount: 0, previous: 0, delta: 0 };
    r.amount += c.amount;
    rows.set(c.key, r);
  }
  for (const p of previous) {
    const r = rows.get(p.key) ?? { key: p.key, amount: 0, previous: 0, delta: 0 };
    r.previous += p.amount;
    rows.set(p.key, r);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, delta: r.amount - r.previous }))
    .filter((r) => r.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.amount - a.amount)
    .slice(0, k);
}

/** One month of the Net worth card: the month-end figure and what drove it (from its bridge). */
export interface NetWorthPoint {
  month: string;
  /** The month-end net worth (CashAsset Eq); null while the month is open. */
  closing: number | null;
  totalCash: number | null;
  opening: number | null;
  saved: number | null;
  market: number | null;
  currency: number | null;
  unaccounted: number | null;
  /** Starting balances corrected (SPEC v0.59): only in the first live month. */
  start: number | null;
  other: number | null;
  /** closing − opening; null without both. */
  change: number | null;
  imported: boolean;
  /** The month has a month-end figure (locked, or imported). */
  closed: boolean;
}

/** The Net worth card's series: every month that isn't combined into another. */
export function netWorthSeries(months: readonly ReportMonth[]): NetWorthPoint[] {
  return months
    .filter((m) => !m.combinedInto)
    .map((m) => {
      const b = m.bridge;
      return {
        month: m.month,
        closing: m.cashAssetEq,
        totalCash: m.totalCash,
        opening: b?.opening ?? null,
        saved: b?.saved ?? null,
        market: b?.marketGain ?? null,
        currency: b?.fxEffect ?? null,
        unaccounted: b?.unaccounted ?? null,
        start: b?.startCorrected ?? null,
        other: b?.residual ?? null,
        change: b && b.opening !== null && b.closing !== null ? b.closing - b.opening : null,
        imported: m.kind === 'imported',
        closed: m.cashAssetEq !== null,
      };
    });
}
