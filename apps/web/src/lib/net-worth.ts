/**
 * The Net worth page's pure helpers (SPEC §6.6, §6.9, v0.41; UX_PLAN U11): the waterfall's rows
 * and scale, the composition's labels, colours and links, and the page's small texts.
 */
import {
  BRIDGE_PARTS,
  HISTORY_RANGES,
  addMonths,
  bridgeFromHeadlines,
  bridgePartValue,
  lastDayOfMonth,
  todayLocal,
  type BridgePart,
  type HistoryRange,
  type MonthListItem,
  type NetWorthBridge,
  type WealthClass,
} from '@mm/core';
import { monthShortName, shortMonthLabel as shortMonth } from './dates';
import { percentText } from './money-display';

// ── Composition ─────────────────────────────────────────────────────────────────────────────

export const CLASS_LABEL: Record<WealthClass, string> = {
  cash: 'Cash',
  stocks: 'Stocks',
  funds: 'Mutual funds',
  lent: 'Owed',
  other: 'Other assets',
  debt: 'Card debt',
};

/** The class colours of U3's tokens (light and dark). */
export const CLASS_COLOR: Record<WealthClass, string> = {
  cash: 'var(--wealth-cash)',
  stocks: 'var(--wealth-stocks)',
  funds: 'var(--wealth-funds)',
  lent: 'var(--wealth-lent)',
  other: 'var(--wealth-other)',
  debt: 'var(--wealth-debt)',
};

/** Where each class opens: Accounts at its group, Investments at its type (SPEC §6.6). */
export const CLASS_LINK: Record<WealthClass, string> = {
  cash: '/accounts?group=bank',
  stocks: '/investments?type=equity',
  funds: '/investments?type=mf',
  lent: '/accounts?group=lent',
  other: '/accounts?group=other',
  debt: '/accounts?group=credit_card',
};

// ── The waterfall ───────────────────────────────────────────────────────────────────────────

export const PART_LABEL: Record<BridgePart, string> = {
  saved: 'Saved',
  market: 'Market',
  currency: 'Currency',
  unaccounted: 'Unaccounted',
  start: 'Starting balances corrected',
  other: 'Other changes',
};

/** Shown only when they aren't zero. */
const OPTIONAL_PARTS: ReadonlySet<BridgePart> = new Set(['start', 'other']);

export interface WaterfallRow {
  key: BridgePart;
  label: string;
  /** The running change before and after this step, relative to the opening (minor units). */
  start: number;
  end: number;
  /** Null = not available. */
  value: number | null;
  kind: 'up' | 'down' | 'zero' | 'na';
}

export interface Waterfall {
  rows: WaterfallRow[];
  /** closing − opening. */
  change: number;
  /** The axis every bar is measured on, relative to the opening; it holds 0 and the change. */
  scale: { min: number; max: number };
}

/** Padding on each side of the scale, as a share of its span. */
const SCALE_PADDING = 0.08;

/**
 * The floating bars of a bridge (SPEC §6.9): one row per part in order, each from the running
 * total before it to the one after; Starting balances corrected and Other changes only when they
 * aren't zero. Null without both
 * anchors (no waterfall).
 */
export function waterfallRows(bridge: NetWorthBridge): Waterfall | null {
  if (bridge.opening === null || bridge.closing === null) return null;
  const change = bridge.closing - bridge.opening;
  const rows: WaterfallRow[] = [];
  let running = 0;
  for (const key of BRIDGE_PARTS) {
    const value = bridgePartValue(bridge, key);
    if (OPTIONAL_PARTS.has(key) && !value) continue;
    const start = running;
    running += value ?? 0;
    rows.push({
      key,
      label: PART_LABEL[key],
      start,
      end: running,
      value,
      kind: value === null ? 'na' : value > 0 ? 'up' : value < 0 ? 'down' : 'zero',
    });
  }
  const points = [0, change, ...rows.map((r) => r.end)];
  let min = Math.min(...points);
  let max = Math.max(...points);
  const pad = (max - min) * SCALE_PADDING || 1;
  min -= pad;
  max += pad;
  return { rows, change, scale: { min, max } };
}

/** Where a value sits on a scale, in percent from its left edge. */
export function scalePercent(value: number, scale: { min: number; max: number }): number {
  return ((value - scale.min) / (scale.max - scale.min)) * 100;
}

// ── Texts ───────────────────────────────────────────────────────────────────────────────────

/** "20 Dec", with the year when it isn't `today`'s ("31 Oct 2025"). */
export function dayMonth(date: string, today: string = todayLocal()): string {
  const label = `${Number(date.slice(8, 10))} ${monthShortName(date)}`;
  return date.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${date.slice(0, 4)}`;
}

/** A month's last day: "30 Nov" (the bridge's opening anchor, "since 30 Nov"). */
export function monthEndLabel(month: string, today: string = todayLocal()): string {
  return dayMonth(lastDayOfMonth(month), today);
}

export interface ChangeText {
  direction: 'up' | 'down' | 'none';
  /** "▲", "▼" or "". */
  arrow: string;
  /** The size of the change (positive). */
  amount: number;
  /** "1.5 %" of the opening; null when the opening isn't positive. */
  percent: string | null;
}

/** The hero's change: "▲ ₹1,85,000 (1.5 %)" in parts, so the amount can use `Money`. */
export function changeText(change: number, opening: number): ChangeText {
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'none';
  return {
    direction,
    arrow: direction === 'up' ? '▲' : direction === 'down' ? '▼' : '',
    amount: Math.abs(change),
    percent:
      opening > 0
        ? percentText(Math.round((Math.abs(change) * 10_000) / opening), { decimals: 1 })
        : null,
  };
}

/** The oldest rate date among the active foreign accounts whose balance is shown. */
export function oldestRateDate(
  accounts: readonly {
    status: string;
    hideBalance: boolean;
    currency: string;
    rateDate?: string | null;
  }[],
  base: string,
): string | null {
  let oldest: string | null = null;
  for (const a of accounts) {
    if (a.status !== 'active' || a.hideBalance || a.currency === base || !a.rateDate) continue;
    if (oldest === null || a.rateDate < oldest) oldest = a.rateDate;
  }
  return oldest;
}

/**
 * "prices and rates as of 20 Dec" (the older of the two dates), "prices as of 20 Dec" or
 * "rates as of 18 Dec"; null when neither is known.
 */
export function asOfText(
  prices: string | null,
  rates: string | null,
  today: string = todayLocal(),
): string | null {
  if (prices && rates)
    return `prices and rates as of ${dayMonth(prices < rates ? prices : rates, today)}`;
  if (prices) return `prices as of ${dayMonth(prices, today)}`;
  if (rates) return `rates as of ${dayMonth(rates, today)}`;
  return null;
}

// ── History ranges ──────────────────────────────────────────────────────────────────────────

export const RANGE_LABEL: Record<HistoryRange, string> = {
  '1y': '1Y',
  '3y': '3Y',
  '5y': '5Y',
  all: 'All',
};

/** `?range=1y|3y|5y`; anything else (or nothing) is All. */
export function parseRange(value: string | null | undefined): HistoryRange {
  return HISTORY_RANGES.find((r) => r === value && r !== 'all') ?? 'all';
}

// ── Month by month ──────────────────────────────────────────────────────────────────────────

/** "Nov 2026" (the history table's month buttons). */
export { shortMonth };

export interface MonthRow {
  month: string;
  /** stored: a month-end figure (closed or imported); notClosed: ended without one; current: so far. */
  status: 'stored' | 'notClosed' | 'current';
  /** Its bridge (the current month's is the page's live one; null while it loads). */
  bridge: NetWorthBridge | null;
  /** The month-end figure, or today's for the current month. */
  closing: number | null;
  /** closing − the opening month-end figure; null without both. */
  change: number | null;
}

/**
 * The months of a history range, newest first (SPEC §6.6, v0.41; UX_PLAN U11.5): the current
 * month so far, each month with a stored figure and its bridge, and each ended month the list
 * holds without one ("Not closed"). Months the list doesn't hold, and months combined into an
 * imported one, are left out (gaps in the chart).
 */
export function monthRows(
  items: readonly MonthListItem[],
  opts: { current: string; from: string; live: NetWorthBridge | null; today: number | null },
): MonthRow[] {
  const byMonth = new Map(items.map((i) => [i.month, i]));
  const rows: MonthRow[] = [];
  const start = opts.from < opts.current ? opts.from : opts.current;
  for (let m = opts.current; m >= start; m = addMonths(m, -1)) {
    if (m === opts.current) {
      const opening = opts.live?.opening ?? null;
      rows.push({
        month: m,
        status: 'current',
        bridge: opts.live,
        closing: opts.today,
        change: opening !== null && opts.today !== null ? opts.today - opening : null,
      });
      continue;
    }
    const item = byMonth.get(m);
    if (!item || item.combinedInto) continue;
    if (!item.headline) {
      rows.push({ month: m, status: 'notClosed', bridge: null, closing: null, change: null });
      continue;
    }
    const bridge = bridgeFromHeadlines(items, m);
    rows.push({
      month: m,
      status: 'stored',
      bridge,
      closing: item.headline.cashAssetEq,
      change: bridge.opening === null ? null : item.headline.cashAssetEq - bridge.opening,
    });
  }
  return rows;
}

const TABLE_LABEL: Partial<Record<BridgePart, string>> = {
  start: 'Starting balances',
  other: 'Other',
};

/**
 * The part columns of the month tables, in the bridge's order. Starting balances corrected has
 * one only when a month in the table has it: at most the first live month does.
 */
export function bridgeTableParts(
  rows: readonly { bridge: NetWorthBridge | null }[],
): { part: BridgePart; label: string }[] {
  const corrected = rows.some((r) => r.bridge && r.bridge.startCorrected !== 0);
  return BRIDGE_PARTS.filter((part) => part !== 'start' || corrected).map((part) => ({
    part,
    label: TABLE_LABEL[part] ?? PART_LABEL[part],
  }));
}

/**
 * A part's cell in the month tables: signed whole amounts, "n/a" for a part the month has no
 * figure for (an imported month's Currency), "—" when it can't be known (no opening, loading).
 */
export function partCell(
  bridge: NetWorthBridge | null,
  part: BridgePart,
  format: (positive: number) => string,
): string {
  if (!bridge) return '—';
  if (part !== 'other' && bridge.notAvailable.includes(part)) return 'n/a';
  const value = bridgePartValue(bridge, part);
  return value === null ? '—' : signedAmount(value, format);
}

/**
 * Round axis ticks for a set of values (minor units): about `count` intervals of 1, 2, 2.5 or 5
 * × 10ⁿ, from a multiple of the step at or below the lowest value to one at or above the highest,
 * so the axis reads "₹5L, ₹5.5L, ₹6L" rather than "₹4,95,000". Empty without values.
 */
export function niceTicks(values: readonly number[], count = 4): number[] {
  if (values.length === 0) return [];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.1, 100_00);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let t = Math.floor(min / step) * step; ticks.length < 20; t += step) {
    ticks.push(Math.round(t));
    if (t >= max) break;
  }
  return ticks;
}

/**
 * `?month=YYYY-MM`: the current month, or a month the list holds (not one combined into an
 * imported month); anything else (a future month, a gap, nonsense) is no month (sheet closed).
 */
export function parseMonth(
  value: string | null | undefined,
  items: readonly MonthListItem[],
  current: string,
): string | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  if (value === current) return value;
  if (value > current) return null;
  const item = items.find((i) => i.month === value);
  return item && !item.combinedInto ? value : null;
}

// ── The page's sheets and links ─────────────────────────────────────────────────────────────

/** `?part=saved|market|currency|unaccounted|start|other`; anything else is no part (sheet closed). */
export function parsePart(value: string | null | undefined): BridgePart | null {
  return BRIDGE_PARTS.find((p) => p === value) ?? null;
}

/**
 * Whole-percent shares from basis-point shares (largest remainder), so the rows add up to
 * 100 % as the bar does. Ties go to the earlier entry.
 */
export function wholePercents(bps: readonly number[]): number[] {
  const total = bps.reduce((s, v) => s + v, 0);
  const out = bps.map((v) => Math.floor(v / 100));
  let left = Math.round(total / 100) - out.reduce((s, v) => s + v, 0);
  const order = bps
    .map((v, i) => ({ i, rest: v % 100 }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}

/** A row's share: "34 %", "<1 %" for a sliver that rounds to nothing. */
export function shareText(percent: number, bp: number): string {
  return percent === 0 && bp > 0 ? '<1 %' : percentText(percent * 100);
}

/**
 * A word joiner after each sign that precedes an amount ("+₹12.2L", "−₹8K"), so a sentence never
 * breaks a line between the sign and the amount.
 */
export function keepSignWithAmount(text: string): string {
  return text.replace(/([+−])(?=\S)/g, '$1\u2060');
}

/**
 * "+₹62,000" / "−₹8,000" / "₹0": the waterfall's values, signed so colour is never alone. An
 * amount that formats as zero (₹0.40 in whole units) takes no sign: never "−₹0".
 */
export function signedAmount(minor: number, format: (positive: number) => string): string {
  const text = format(Math.abs(minor));
  if (minor === 0 || !/[1-9]/.test(text)) return text;
  return `${minor > 0 ? '+' : '−'}${text}`;
}

/**
 * A month's transactions: `/transactions?month=` for a month of its own, the date range for an
 * imported month that holds the months combined into it.
 */
export function monthTransactionsLink(
  items: readonly { month: string; combinedInto: string | null }[],
  month: string,
): string {
  const range = monthRange(items, month);
  return range.from === `${month}-01`
    ? `/transactions?month=${month}`
    : `/transactions?from=${range.from}&to=${range.to}`;
}

/** A month's dates, from the first month combined into it (an imported month) to its last day. */
export function monthRange(
  items: readonly { month: string; combinedInto: string | null }[],
  month: string,
): { from: string; to: string } {
  const first = [
    month,
    ...items.filter((i) => i.combinedInto === month).map((i) => i.month),
  ].sort()[0]!;
  return { from: `${first}-01`, to: lastDayOfMonth(month) };
}

/** The accounts opened during a month with an opening balance (Other changes' drill). */
export function openedInMonth<
  A extends { openingDate: string; openingBalance: number; hideBalance: boolean },
>(accounts: readonly A[], month: string): A[] {
  return accounts.filter(
    (a) => a.openingDate.slice(0, 7) === month && a.openingBalance !== 0 && !a.hideBalance,
  );
}
