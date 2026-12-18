/**
 * Pure helpers for the Reports screen (SPEC §6.9): periods in the URL, quarterly buckets for long
 * periods, the top-8 category stack with stable colours, and drill-down links.
 */
import {
  addMonths,
  lastDayOfMonth,
  reportMonthRange,
  type Category,
  type ReportMonth,
  type ReportQuery,
  type ReportResponse,
} from '@mm/core';

export type PeriodPreset = '12m' | 'year' | 'all' | 'custom';

export const PERIOD_LABEL: Record<PeriodPreset, string> = {
  '12m': 'Last 12 months',
  year: 'This year',
  all: 'All time',
  custom: 'Custom',
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The period from the URL (`period`, `from`, `to`) → the report's months. Default: last 12. */
export function parsePeriod(
  params: URLSearchParams,
  current: string,
): { preset: PeriodPreset; from: string | undefined; to: string | undefined } {
  const preset = (params.get('period') ?? '12m') as PeriodPreset;
  switch (preset) {
    case 'year':
      return { preset, from: `${current.slice(0, 4)}-01`, to: current };
    case 'all':
      return { preset, from: undefined, to: current };
    case 'custom': {
      const from = params.get('from') ?? '';
      const to = params.get('to') ?? '';
      const f = MONTH.test(from) ? from : addMonths(current, -11);
      const t = MONTH.test(to) ? to : current;
      return { preset, from: f <= t ? f : t, to: f <= t ? t : f };
    }
    default:
      return { preset: '12m', from: addMonths(current, -11), to: current };
  }
}

/** Bars group by quarter when a period is longer than this many months (SPEC §6.9). */
export const QUARTERLY_AFTER = 24;

/** One bar: a month or a quarter, with the months behind it. */
export interface Bucket {
  key: string;
  label: string;
  /** Months in the bucket that have figures (combined months excluded). */
  months: ReportMonth[];
  /** Drill-down dates: from the first month's start (with combined months) to the last's end. */
  from: string;
  to: string;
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

/** "Mar 2019" (short), for chart axes and tables. */
export function shortMonth(month: string): string {
  return `${MONTH_SHORT[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

export function quarterOf(month: string): string {
  return `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;
}

/** Monthly buckets, or quarterly when the period is long. Combined months join their target. */
export function bucketMonths(months: readonly ReportMonth[], quarterly: boolean): Bucket[] {
  const buckets = new Map<string, ReportMonth[]>();
  for (const m of months) {
    const key = quarterly ? quarterOf(m.month) : m.month;
    if (!buckets.has(key)) buckets.set(key, []);
    if (!m.combinedInto) buckets.get(key)!.push(m);
  }
  return [...buckets.entries()].map(([key, list]) => {
    const ranges = list.map(reportMonthRange);
    const label = quarterly ? `${key.slice(5)} ${key.slice(0, 4)}` : shortMonth(key);
    const first =
      key.length === 7
        ? key
        : `${key.slice(0, 4)}-${String((Number(key.slice(6)) - 1) * 3 + 1).padStart(2, '0')}`;
    return {
      key,
      label,
      months: list,
      from: ranges.map((r) => r.from).sort()[0] ?? `${first}-01`,
      to:
        ranges
          .map((r) => r.to)
          .sort()
          .at(-1) ?? lastDayOfMonth(first),
    };
  });
}

/** Sum a figure over a bucket's months; null when no month has it. */
export function sumFigure(
  bucket: Bucket,
  field: 'income' | 'spending' | 'unaccountedRecorded' | 'unaccountedUnexplained' | 'savings',
): number | null {
  let total: number | null = null;
  for (const m of bucket.months) {
    const v = m[field];
    if (v !== null) total = (total ?? 0) + v;
  }
  return total;
}

/** How many category series a stack shows before folding the rest into "Other". */
export const TOP_CATEGORIES = 8;

export interface StackSeries {
  /** A category id, `none` (uncategorised) or `other`. */
  key: string;
  name: string;
  /** CSS colour: `var(--chart-n)` or the Other grey. */
  color: string;
}

/**
 * The stack's series: the period's largest categories (at most 8), coloured in the categories'
 * fixed order so a colour follows its category, not its rank; the rest as "Everything else" (grey).
 */
export function stackSeries(
  report: Pick<ReportResponse, 'categories'>,
  categories: readonly Pick<Category, 'id' | 'sortOrder' | 'name'>[],
): StackSeries[] {
  const positive = report.categories.filter((c) => c.amount > 0);
  const top = positive.slice(0, TOP_CATEGORIES);
  const rest = positive.length > TOP_CATEGORIES || report.categories.some((c) => c.amount < 0);
  const order = new Map(categories.map((c) => [c.id, c.sortOrder]));
  const ordered = [...top].sort(
    (a, b) =>
      (order.get(a.categoryId ?? '') ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.categoryId ?? '') ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name),
  );
  const series = ordered.map((c, i) => ({
    key: c.categoryId ?? 'none',
    name: c.name,
    color: `var(--chart-${i + 1})`,
  }));
  // Not "Other": that's a real category (Phase 5), and both can be in the stack.
  if (rest) series.push({ key: 'other', name: 'Everything else', color: 'var(--chart-other)' });
  return series;
}

/** Stack rows: per bucket, the amount of each series (folded into Other when not in the top). */
export function stackRows(
  buckets: readonly Bucket[],
  series: readonly StackSeries[],
): ({ key: string; label: string } & Record<string, number | string>)[] {
  const keys = new Set(series.map((s) => s.key));
  return buckets.map((b) => {
    const row: { key: string; label: string } & Record<string, number | string> = {
      key: b.key,
      label: b.label,
    };
    for (const s of series) row[s.key] = 0;
    for (const m of b.months) {
      for (const c of m.spendingByCategory) {
        const k = c.categoryId ?? 'none';
        const target = keys.has(k) ? k : 'other';
        if (!keys.has(target)) continue;
        row[target] = (row[target] as number) + c.amount;
      }
    }
    return row;
  });
}

/** The filters of a report, for drill-down links into the transactions list. */
export type ReportFilters = Pick<ReportQuery, 'accountId' | 'categoryId' | 'labelId'>;

/** `/transactions?…` for the spending (or income) behind a date range and the filters. */
export function transactionsLink(
  range: { from: string; to: string },
  filters: ReportFilters,
  extra: {
    kind?: 'spending' | 'income';
    categoryId?: string | null;
    merchant?: string;
    label?: string;
  } = {},
): string {
  const p = new URLSearchParams({ from: range.from, to: range.to, kind: extra.kind ?? 'spending' });
  const categoryId = extra.categoryId === undefined ? filters.categoryId : extra.categoryId;
  if (filters.accountId) p.set('accountId', filters.accountId);
  if (categoryId) p.set('categoryId', categoryId);
  const label = extra.label ?? filters.labelId;
  if (label) p.set('label', label);
  if (extra.merchant) p.set('merchant', extra.merchant);
  return `/transactions?${p.toString()}`;
}

/** The whole report's date range (for period-wide links). */
export function reportRange(report: Pick<ReportResponse, 'months'>): { from: string; to: string } {
  const ranges = report.months.filter((m) => !m.combinedInto).map(reportMonthRange);
  return {
    from: ranges.map((r) => r.from).sort()[0] ?? '',
    to:
      ranges
        .map((r) => r.to)
        .sort()
        .at(-1) ?? '',
  };
}

/** Savings rate in basis points → "36.0 %". */
export function percent(bp: number | null): string {
  return bp === null ? '–' : `${(bp / 100).toFixed(1)} %`;
}
