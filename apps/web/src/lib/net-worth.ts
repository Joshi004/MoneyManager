/**
 * The Net worth page's pure helpers (SPEC §6.6, §6.9, v0.41; UX_PLAN U11): the waterfall's rows
 * and scale, the composition's labels, colours and links, and the page's small texts.
 */
import {
  BRIDGE_PARTS,
  HISTORY_RANGES,
  bridgePartValue,
  lastDayOfMonth,
  todayLocal,
  type BridgePart,
  type HistoryRange,
  type NetWorthBridge,
  type WealthClass,
} from '@mm/core';

// ── Composition ─────────────────────────────────────────────────────────────────────────────

export const CLASS_LABEL: Record<WealthClass, string> = {
  cash: 'Cash',
  stocks: 'Stocks',
  funds: 'Mutual funds',
  lent: 'Lent',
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
  other: 'Other changes',
};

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
 * total before it to the one after; Other changes only when it isn't zero. Null without both
 * anchors (no waterfall).
 */
export function waterfallRows(bridge: NetWorthBridge): Waterfall | null {
  if (bridge.opening === null || bridge.closing === null) return null;
  const change = bridge.closing - bridge.opening;
  const rows: WaterfallRow[] = [];
  let running = 0;
  for (const key of BRIDGE_PARTS) {
    const value = bridgePartValue(bridge, key);
    if (key === 'other' && !value) continue;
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
] as const;

/** "20 Dec", with the year when it isn't `today`'s ("31 Oct 2025"). */
export function dayMonth(date: string, today: string = todayLocal()): string {
  const label = `${Number(date.slice(8, 10))} ${MONTH_SHORT[Number(date.slice(5, 7)) - 1]}`;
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
    percent: opening > 0 ? `${((Math.abs(change) / opening) * 100).toFixed(1)} %` : null,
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

// ── The page's sheets and links ─────────────────────────────────────────────────────────────

/** `?part=saved|market|currency|unaccounted|other`; anything else is no part (sheet closed). */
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
  return percent === 0 && bp > 0 ? '<1 %' : `${percent} %`;
}

/** "+₹62,000" / "−₹8,000" / "₹0": the waterfall's values, signed so colour is never alone. */
export function signedAmount(minor: number, format: (positive: number) => string): string {
  if (minor === 0) return format(0);
  return `${minor > 0 ? '+' : '−'}${format(Math.abs(minor))}`;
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
