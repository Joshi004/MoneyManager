/**
 * Helpers for Stats' cards (UX_PLAN U13): the month cells and readouts, the selected bar's months,
 * the runs of imported months the charts shade, and how a change reads ("▲ 8 %", good or bad).
 * Kept out of the component files (react-refresh); every caller is in the lazy Stats chunk.
 */
import {
  addMonths,
  categoryStyle,
  niceAxisDomain,
  savingsRateBp,
  type Category,
  type CategoryColor,
  type MonthSpan,
  type NetWorthPoint,
  type ReportMonth,
} from '@mm/core';
import { axisProps } from '@/lib/chart-format';
import { useAxisMoney } from '@/lib/format';
import {
  bucketMonths,
  quarterOf,
  shortMonth,
  type Bucket,
  type StackSeries,
} from '@/lib/report-view';
import { percentText } from './money-display';

/** A quarter's bar key ("2019-Q1"), as against a month's ("2019-01"). */
export function isQuarterKey(key: string): boolean {
  return key.includes('Q');
}

/** A month's name with its notes, as the tables' first column reads: "Jan 2019 · imported". */
export function monthCellText(m: Pick<ReportMonth, 'month' | 'kind' | 'current'>): string {
  return `${shortMonth(m.month)}${m.kind === 'imported' ? ' · imported' : ''}${
    m.current ? ' · so far' : ''
  }`;
}

/** A bar's name in a table: its month's cell text, or the quarter ("Q1 2019"). */
export function bucketText(b: Bucket): string {
  return b.months.length === 1 && !isQuarterKey(b.key) ? monthCellText(b.months[0]!) : b.label;
}

/** Every month of a bar is imported (totals only, U13 decision 15). */
export function isImportedBucket(b: Bucket): boolean {
  return b.months.length > 0 && b.months.every((m) => m.kind === 'imported');
}

/**
 * The selection's bar: the bar with that key, or (bars by quarter) the month itself, picked from a
 * quarter's rows. Null when it isn't in the period.
 */
export function selectedBucket(
  buckets: readonly Bucket[],
  months: readonly ReportMonth[],
  key: string | undefined,
): Bucket | null {
  if (!key) return null;
  // A combined month's own bar is empty: its figures are in the month it was combined into.
  const bar = buckets.find((b) => b.key === key && b.months.length > 0);
  if (bar) return bar;
  const month = months.find((m) => m.month === key && !m.combinedInto);
  return month ? bucketMonths([month], false)[0]! : null;
}

/**
 * The months a selected bar covers in the report, with the months combined into them (April with
 * the March the sheet skipped is compared with January and February).
 */
export function bucketSpan(b: Bucket, months: readonly ReportMonth[]): MonthSpan {
  const inside = months
    .filter((m) => (isQuarterKey(b.key) ? quarterOf(m.month) === b.key : m.month === b.key))
    .flatMap((m) => [m.month, ...m.combinedFrom])
    .sort();
  return { from: inside[0] ?? b.key, to: inside.at(-1) ?? b.key };
}

/** A bar's savings rate: its savings ÷ its income over the months that have savings. */
export function bucketRateBp(b: Bucket): number | null {
  const saved = b.months.filter((m) => m.savings !== null && m.income !== null);
  if (saved.length === 0) return null;
  return savingsRateBp(
    saved.reduce((s, m) => s + m.savings!, 0),
    saved.reduce((s, m) => s + m.income!, 0),
  );
}

/** Runs of consecutive imported items, by key (the charts shade them). */
export function runsOf(
  items: readonly { key: string; imported: boolean }[],
): { from: string; to: string }[] {
  const runs: { from: string; to: string }[] = [];
  let run: { from: string; to: string } | null = null;
  for (const i of items) {
    if (i.imported) {
      if (run) run.to = i.key;
      else runs.push((run = { from: i.key, to: i.key }));
    } else run = null;
  }
  return runs;
}

/** Runs of consecutive imported bars, by key (the charts shade them). */
export function importedRuns(buckets: readonly Bucket[]): { from: string; to: string }[] {
  return runsOf(buckets.map((b) => ({ key: b.key, imported: isImportedBucket(b) })));
}

/** A change in basis points as text: 170 → "1.7 %", 800 → "8 %", 12_345 → "123 %". */
export function formatChangePct(bp: number): string {
  const abs = Math.abs(bp);
  return percentText(abs, { decimals: abs < 1000 ? 1 : 0, trim: true });
}

/** A savings-rate change in points × 100: 310 → "3.1 pts", 100 → "1 pt". */
export function formatChangePts(pts: number): string {
  const text = (Math.abs(pts) / 100).toFixed(1).replace(/\.0$/, '');
  return `${text} ${text === '1' ? 'pt' : 'pts'}`;
}

export type ChangeTone = 'good' | 'bad' | 'neutral';

export interface ChangeView {
  /** "▲" or "▼"; null for no change. */
  arrow: '▲' | '▼' | null;
  /** For screen readers, beside the arrow: "up", "down" or "no change". */
  word: 'up' | 'down' | 'no change';
  /** "8 %" or "3.1 pts". */
  text: string;
  tone: ChangeTone;
}

/**
 * How a change reads: its arrow and word (never colour alone) and its tone, which depends on the
 * figure: more spending is bad, more income, savings or net worth good.
 */
export function changeView(
  change: number | null,
  better: 'up' | 'down',
  unit: 'pct' | 'pts' = 'pct',
): ChangeView | null {
  if (change === null) return null;
  const text = unit === 'pct' ? formatChangePct(change) : formatChangePts(change);
  if (change === 0) return { arrow: null, word: 'no change', text, tone: 'neutral' };
  const up = change > 0;
  return {
    arrow: up ? '▲' : '▼',
    word: up ? 'up' : 'down',
    text,
    tone: up === (better === 'up') ? 'good' : 'bad',
  };
}

/** Gridlines on a money axis: 4 equal steps of 1, 2 or 5 × 10ⁿ (niceAxisDomain). */
const MONEY_INTERVALS = 4;

/** Y-axis props for a money axis: round gridlines, compact labels that follow the number format. */
export function useMoneyAxis() {
  const label = useAxisMoney();
  return (currency: string) => ({
    ...axisProps,
    axisLine: false,
    width: 56,
    domain: (range: readonly [number, number]) => niceAxisDomain(range, MONEY_INTERVALS),
    tickCount: MONEY_INTERVALS + 1,
    tickFormatter: (v: number) => label(v, currency),
  });
}

/** Recharts' active label (the X key of the hovered or tapped bar) as a key, or null. */
export function activeKey(state: { activeLabel?: unknown } | null | undefined): string | null {
  const label = state?.activeLabel;
  return typeof label === 'string' || typeof label === 'number' ? String(label) : null;
}

// ── Where it went ───────────────────────────────────────────────────────────────────────────

/** A category colour ("c3") as its CSS variable. */
export function categoryColorVar(color: CategoryColor): string {
  return `var(--cat-${color.slice(1)})`;
}

/** How many `--chart-n` colours there are to fall back on. */
const CHART_COLOURS = 8;

/**
 * Where it went's stack in each category's own colour (UX_PLAN U13 decision 16): a category that
 * shares a colour with one before it (sub-categories share their parent's) takes the next unused
 * `--chart-n`; Uncategorized and "Everything else" are grey.
 */
export function stackColors(
  series: readonly StackSeries[],
  categories: readonly Category[],
): StackSeries[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const used = new Set<string>();
  let next = 1;
  return series.map((s) => {
    const category = byId.get(s.key);
    if (!category) return { ...s, color: 'var(--chart-other)' };
    let color = categoryColorVar(categoryStyle(category, categories).color);
    if (used.has(color)) {
      while (next <= CHART_COLOURS && used.has(`var(--chart-${next})`)) next++;
      color = next <= CHART_COLOURS ? `var(--chart-${next++})` : 'var(--chart-other)';
    }
    used.add(color);
    return { ...s, color };
  });
}

export interface RankedRow {
  categoryId: string | null;
  name: string;
  amount: number;
  /** Its share of the whole spending in basis points; null when that isn't above zero. */
  shareBp: number | null;
  /** The bar's length against the largest amount, in percent (0 for a refund above spending). */
  widthPct: number;
}

/** Where it went's ranked rows: each category's share of the spending and its bar. */
export function rankedRows(
  list: readonly { categoryId: string | null; name: string; amount: number }[],
): RankedRow[] {
  const total = list.reduce((sum, c) => sum + c.amount, 0);
  const max = Math.max(0, ...list.map((c) => c.amount));
  return [...list]
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      amount: c.amount,
      shareBp: total > 0 ? Math.round((c.amount * 10_000) / total) : null,
      widthPct: max > 0 ? (Math.max(c.amount, 0) / max) * 100 : 0,
    }));
}

/** A share as the rows show it: 3,840 → "38 %", 40 → "<1 %", negative → "–". */
export function shareText(bp: number | null): string {
  if (bp === null || bp < 0) return '–';
  return percentText(bp);
}

/** A selected category's months' spending by category, summed (largest first). */
export function categoryTotals(
  months: readonly Pick<ReportMonth, 'spendingByCategory'>[],
): { categoryId: string | null; amount: number }[] {
  const totals = new Map<string | null, number>();
  for (const m of months)
    for (const c of m.spendingByCategory)
      totals.set(c.categoryId, (totals.get(c.categoryId) ?? 0) + c.amount);
  return [...totals.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .filter((c) => c.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
}

// ── Net worth ───────────────────────────────────────────────────────────────────────────────

/** The Net worth card's drivers, in the order they stack and the legend reads. */
export const NW_DRIVERS = [
  { key: 'saved', name: 'Saved', color: 'var(--chart-income)' },
  { key: 'market', name: 'Market', color: 'var(--wealth-stocks)' },
  { key: 'currency', name: 'Currency', color: 'var(--chart-4)' },
  { key: 'unaccounted', name: 'Unaccounted', color: 'var(--over)' },
  { key: 'start', name: 'Starting balances corrected', color: 'var(--chart-7)' },
  { key: 'other', name: 'Other changes', color: 'var(--chart-other)' },
] as const;

/** The drivers a chart shows: Starting balances corrected only when a month has it (v0.59). */
export const driversOf = (points: readonly Pick<NetWorthPoint, 'start'>[]) =>
  NW_DRIVERS.filter((d) => d.key !== 'start' || points.some((p) => p.start));

export type NwDriver = (typeof NW_DRIVERS)[number]['key'];

/**
 * The two largest drivers of a month's change, for its readout ("saved ₹62K, market ₹31K"): by
 * size, zero and unknown parts left out.
 */
export function topParts(
  point: Pick<NetWorthPoint, NwDriver>,
  k = 2,
): { key: NwDriver; name: string; value: number }[] {
  const parts: { key: NwDriver; name: string; value: number }[] = [];
  for (const d of NW_DRIVERS) {
    const value = point[d.key];
    if (value) parts.push({ key: d.key, name: d.name, value });
  }
  return parts.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, k);
}

/**
 * The month whose month-end opens a month's change: the one before it, or before the months
 * combined into it (an imported month that holds a skipped one).
 */
export function openingMonthOf(m: Pick<ReportMonth, 'month' | 'combinedFrom'>): string {
  return addMonths([m.month, ...m.combinedFrom].sort()[0]!, -1);
}
