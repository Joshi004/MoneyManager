/**
 * Why net worth changed (SPEC §6.9, v0.41; UX_PLAN U11): a month's bridge from the previous
 * month-end net worth (CashAsset Eq) to this month's, through what was saved, the market, currency
 * moves, unaccounted money and, in the first live month, corrected starting balances (v0.59), with
 * a residual ("Other changes") so it always adds up.
 *
 * The identity behind it (§6.4): ΔCashAsset Eq = income − counted expense − unaccounted spend +
 * FX effect + market gain. Net invested moves money between cash and assets and cancels out.
 */
import type { CategoryTotal } from './schemas';
import { addMonths } from './dates';
import type { MonthDetail, MonthListItem, MonthTally } from './tally';

/** The steps between the opening and the closing figure, in display order. */
export type BridgePart = 'saved' | 'market' | 'currency' | 'unaccounted' | 'start' | 'other';

export const BRIDGE_PARTS: readonly BridgePart[] = [
  'saved',
  'market',
  'currency',
  'unaccounted',
  'start',
  'other',
];

/** The figures a bridge is built from (base currency minor units; null = not available). */
export interface BridgeFigures {
  month: string;
  /** The previous month-end net worth. */
  opening: number | null;
  /** This month-end's net worth, or today's for the current month. */
  closing: number | null;
  income: number | null;
  /** Counted expense: expenses − refunds. */
  spending: number | null;
  unaccountedSpend: number | null;
  fxEffect: number | null;
  marketGain: number | null;
  /** Starting balances that differ from the cash sheet's (SPEC v0.59); 0 when left out. */
  startCorrected?: number | null;
  /** The current month: the closing figure is today's. */
  soFar?: boolean;
  /** An imported month: the sheet's figures. */
  imported?: boolean;
}

export interface NetWorthBridge {
  month: string;
  opening: number | null;
  income: number | null;
  spending: number | null;
  /** income − spending. */
  saved: number | null;
  marketGain: number | null;
  fxEffect: number | null;
  /** − unaccounted spend: its effect on net worth. */
  unaccounted: number | null;
  /** Starting balances corrected; 0 in every month but the first live one after imported ones. */
  startCorrected: number;
  /** closing − opening − the known parts ("Other changes"); null without both anchors. */
  residual: number | null;
  closing: number | null;
  soFar: boolean;
  imported: boolean;
  /** The parts (of saved, market, currency, unaccounted) the month has no figure for. */
  notAvailable: BridgePart[];
}

/** A part's value in a bridge (null = not available). */
export function bridgePartValue(bridge: NetWorthBridge, part: BridgePart): number | null {
  switch (part) {
    case 'saved':
      return bridge.saved;
    case 'market':
      return bridge.marketGain;
    case 'currency':
      return bridge.fxEffect;
    case 'unaccounted':
      return bridge.unaccounted;
    case 'start':
      return bridge.startCorrected;
    case 'other':
      return bridge.residual;
  }
}

/** The bridge of a month from its figures (SPEC §6.9, v0.41). */
export function netWorthBridge(f: BridgeFigures): NetWorthBridge {
  const saved = f.income !== null && f.spending !== null ? f.income - f.spending : null;
  // `0 - x` rather than `-x`, so no part is ever −0.
  const unaccounted = f.unaccountedSpend === null ? null : 0 - f.unaccountedSpend;
  const startCorrected = f.startCorrected ?? 0;
  const known: [BridgePart, number | null][] = [
    ['saved', saved],
    ['market', f.marketGain],
    ['currency', f.fxEffect],
    ['unaccounted', unaccounted],
    ['start', startCorrected],
  ];
  const residual =
    f.opening === null || f.closing === null
      ? null
      : known.reduce((left, [, v]) => left - (v ?? 0), f.closing - f.opening);
  return {
    month: f.month,
    opening: f.opening,
    income: f.income,
    spending: f.spending,
    saved,
    marketGain: f.marketGain,
    fxEffect: f.fxEffect,
    unaccounted,
    startCorrected,
    residual,
    closing: f.closing,
    soFar: f.soFar ?? false,
    imported: f.imported ?? false,
    notAvailable: known.filter(([, v]) => v === null).map(([p]) => p),
  };
}

/**
 * The month whose month-end figure is a month's opening: the previous calendar month, skipping
 * the months combined into this one (an imported month whose figures cover several).
 */
function openingMonth(byMonth: ReadonlyMap<string, MonthListItem>, month: string): string {
  let previous = addMonths(month, -1);
  while (byMonth.get(previous)?.combinedInto === month) previous = addMonths(previous, -1);
  return previous;
}

/**
 * The month whose month-end figure opens `month`'s bridge (its "30 Nov"): the previous month,
 * or the one before the months combined into an imported month.
 */
export function bridgeOpeningMonth(items: readonly MonthListItem[], month: string): string {
  return openingMonth(new Map(items.map((i) => [i.month, i])), month);
}

/**
 * A past month's bridge from the months list's stored figures (`GET /api/months`): the opening
 * is the previous month's stored figure, the closing this month's. An imported month has no
 * Currency (the sheet's Deficit holds it inside Unaccounted).
 */
export function bridgeFromHeadlines(
  items: readonly MonthListItem[],
  month: string,
): NetWorthBridge {
  const byMonth = new Map(items.map((i) => [i.month, i]));
  const item = byMonth.get(month);
  const h = item?.headline ?? null;
  const imported = item?.kind === 'snapshot_only';
  return netWorthBridge({
    month,
    opening: byMonth.get(openingMonth(byMonth, month))?.headline?.cashAssetEq ?? null,
    closing: h?.cashAssetEq ?? null,
    income: h?.income ?? null,
    spending: h?.countedExpense ?? null,
    unaccountedSpend: h?.unaccountedSpend ?? null,
    fxEffect: h && !imported ? h.fxEffect : null,
    marketGain: h?.marketGain ?? null,
    startCorrected: h?.startCorrected ?? 0,
    imported,
  });
}

/**
 * A month's bridge from its tally (the current month's live one, or a stored one). The closing
 * defaults to the tally's month-end net worth; the Net worth page passes today's figure.
 */
export function bridgeFromTally(
  tally: MonthTally,
  opts: { opening: number | null; closing?: number | null; soFar?: boolean },
): NetWorthBridge {
  return netWorthBridge({
    month: tally.month,
    opening: opts.opening,
    closing: opts.closing === undefined ? tally.legacy.cashAssetEq : opts.closing,
    income: tally.totals.income,
    spending: tally.totals.countedExpense,
    unaccountedSpend: tally.totals.unaccountedSpend,
    fxEffect: tally.totals.fxEffect,
    marketGain: tally.legacy.marketGain,
    startCorrected: tally.totals.startCorrected ?? 0,
    soFar: opts.soFar ?? false,
  });
}

/**
 * The opening the tally's own figures imply: opening Total Cash + the previous Asset Value it
 * used. From it, the parts add up exactly to the tally's month-end net worth.
 */
export function tallyOpening(tally: MonthTally): number {
  return (
    tally.totals.openingTotalCash +
    tally.legacy.assetValue -
    tally.legacy.marketGain -
    tally.totals.netInvested
  );
}

/** The newest stored month-end net worth before `current` (the hero's "since 30 Nov"). */
export function latestMonthEnd(
  items: readonly MonthListItem[],
  current: string,
): { month: string; value: number } | null {
  let best: { month: string; value: number } | null = null;
  for (const i of items) {
    if (i.month >= current || !i.headline) continue;
    if (!best || i.month > best.month) best = { month: i.month, value: i.headline.cashAssetEq };
  }
  return best;
}

// ── The sentence ────────────────────────────────────────────────────────────────────────────

const PART_NAME: Record<BridgePart, string> = {
  saved: 'saved',
  market: 'market',
  currency: 'currency',
  unaccounted: 'unaccounted',
  start: 'starting balances corrected',
  other: 'other changes',
};

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "a, b and c". */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * One sentence for a bridge (SPEC §6.9): "Up ₹1.85L so far: you saved ₹62K, investments gained
 * ₹1.31L, currency −₹8K." The three largest known parts by size, in the bridge's order; zero parts
 * left out. Null without both anchors. `money` formats a positive amount (compact).
 */
export function bridgeSentence(
  bridge: NetWorthBridge,
  opts: { money: (minor: number) => string; openingLabel: string },
): string | null {
  if (bridge.opening === null || bridge.closing === null) return null;
  const { money } = opts;
  const signed = (v: number) => `${v < 0 ? '−' : '+'}${money(Math.abs(v))}`;
  const phrase = (part: BridgePart, v: number): string => {
    switch (part) {
      case 'saved':
        return v >= 0 ? `you saved ${money(v)}` : `you spent ${money(-v)} more than you earned`;
      case 'market':
        return v >= 0 ? `investments gained ${money(v)}` : `investments lost ${money(-v)}`;
      case 'currency':
        return `currency ${signed(v)}`;
      case 'unaccounted':
        return v <= 0 ? `${money(-v)} unaccounted` : `${money(v)} more than recorded`;
      case 'start':
        return `starting balances corrected ${signed(v)}`;
      case 'other':
        return `other changes ${signed(v)}`;
    }
  };
  const drivers = BRIDGE_PARTS.map((part) => ({ part, v: bridgePartValue(bridge, part) }))
    .filter((d): d is { part: BridgePart; v: number } => d.v !== null && d.v !== 0)
    .map((d, order) => ({ ...d, order }))
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v) || a.order - b.order)
    .slice(0, 3)
    .sort((a, b) => a.order - b.order);

  const change = bridge.closing - bridge.opening;
  const soFar = bridge.soFar ? ' so far' : '';
  let head: string;
  if (change > 0) head = `Up ${money(change)}${soFar}`;
  else if (change < 0) head = `Down ${money(-change)}${soFar}`;
  else head = `No change since ${opts.openingLabel}`;

  let body = '';
  if (drivers.length > 0) {
    const phrases = drivers.map((d) => phrase(d.part, d.v));
    // A fall with something that helped: "you saved ₹65K, but investments lost ₹98K".
    const helped = drivers.filter((d) => d.v > 0).map((d) => phrase(d.part, d.v));
    const hurt = drivers.filter((d) => d.v < 0).map((d) => phrase(d.part, d.v));
    body =
      change < 0 && helped.length > 0 && hurt.length > 0
        ? `: ${helped.join(', ')}, but ${andList(hurt)}`
        : `: ${phrases.join(', ')}`;
  }
  const missing = bridge.notAvailable.map((p) => PART_NAME[p]);
  const tail = missing.length > 0 ? ` ${capitalise(andList(missing))} not available.` : '';
  return `${head}${body}.${tail}`;
}

// ── The drill per part ──────────────────────────────────────────────────────────────────────

export interface BridgeBreakdown {
  saved: {
    income: number | null;
    spending: number | null;
    /** The top income categories (live months only). */
    incomeByCategory: CategoryTotal[];
    spendingByCategory: CategoryTotal[];
  };
  /** Null for imported months and tallies stored before v0.41 (no Net invested in other assets). */
  market: {
    /** The holdings' part: market gain − other assets. */
    investments: number;
    /** The `other` accounts' change beyond what was moved into or out of them. */
    otherAssets: number;
    others: { accountId: string; name: string; opening: number; closing: number }[];
  } | null;
  /** Null for imported months. */
  currency: {
    /** Each foreign Total Cash account's revaluation. */
    accounts: { accountId: string; name: string; currency: string; amount: number }[];
    /** Conversion differences of transfers between the accounts. */
    conversions: number;
  } | null;
  /** Each Total Cash account's gap, signed as its effect on net worth. Null for imported months. */
  unaccounted: { accounts: { accountId: string; name: string; amount: number }[] } | null;
  /** The accounts that open from another balance than the cash sheet's, in base currency. */
  start: {
    accountId: string;
    name: string;
    /** Null when the sheet had no balance for it. */
    sheet: number | null;
    opening: number;
  }[];
  /** Null for imported months. */
  other: {
    /** The tally's implied opening − the stored one, without `start`: accounts opened in the month. */
    openingDifference: number | null;
    /** The closing used − the tally's month-end figure: today's balances, rates and prices. */
    draftDifference: number;
  } | null;
}

const topByAmount = (items: readonly CategoryTotal[], n: number) =>
  [...items]
    .filter((c) => c.amount !== 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n);

/** What each part of a month's bridge is made of (SPEC §6.9 "Drill per part"). */
export function bridgeBreakdown(
  detail: Pick<MonthDetail, 'tally' | 'imported'>,
  bridge: NetWorthBridge,
  top = 5,
): BridgeBreakdown {
  const { tally } = detail;
  if (!tally) {
    return {
      saved: {
        income: bridge.income,
        spending: bridge.spending,
        incomeByCategory: [],
        spendingByCategory: topByAmount(detail.imported?.spendingByCategory ?? [], top),
      },
      market: null,
      currency: null,
      unaccounted: null,
      start: [],
      other: null,
    };
  }
  const closingOf = (r: MonthTally['accounts'][number]) => r.actualBase ?? r.expectedBase;
  const tcRows = tally.accounts.filter((r) => r.inTotalCash);
  const otherRows = tally.accounts.filter((r) => !r.inTotalCash);
  const netInvestedOther = tally.totals.netInvestedOther;
  let market: BridgeBreakdown['market'] = null;
  if (netInvestedOther !== undefined && bridge.marketGain !== null) {
    const others = otherRows.map((r) => ({
      accountId: r.accountId,
      name: r.name,
      opening: r.openingBase,
      closing: closingOf(r),
    }));
    const otherAssets = others.reduce((s, o) => s + o.closing - o.opening, 0) - netInvestedOther;
    market = { investments: bridge.marketGain - otherAssets, otherAssets, others };
  }
  return {
    saved: {
      income: bridge.income,
      spending: bridge.spending,
      incomeByCategory: topByAmount(tally.incomeByCategory, top),
      spendingByCategory: topByAmount(tally.spendingByCategory, top),
    },
    market,
    currency: {
      accounts: tcRows
        .filter((r) => r.fxRevaluation !== 0)
        .map((r) => ({
          accountId: r.accountId,
          name: r.name,
          currency: r.currency,
          amount: r.fxRevaluation,
        })),
      conversions: tally.totals.conversionDifference,
    },
    unaccounted: {
      accounts: tcRows
        .filter((r) => r.unaccountedBase !== null && r.unaccountedBase !== 0)
        .map((r) => ({ accountId: r.accountId, name: r.name, amount: 0 - r.unaccountedBase! })),
    },
    start: tally.accounts
      .filter((r) => r.startCorrected !== undefined)
      .map((r) => ({
        accountId: r.accountId,
        name: r.name,
        sheet: r.notOnSheet ? null : r.openingBase - r.startCorrected!,
        opening: r.openingBase,
      })),
    other: {
      openingDifference:
        bridge.opening === null
          ? null
          : tallyOpening(tally) - bridge.opening - bridge.startCorrected,
      draftDifference: bridge.closing === null ? 0 : bridge.closing - tally.legacy.cashAssetEq,
    },
  };
}

// ── History ─────────────────────────────────────────────────────────────────────────────────

export interface HistoryPoint {
  month: string;
  /** The stored month-end net worth; null where a month has none (a gap). */
  value: number | null;
  /** The dashed "today" segment: today on the current month, last month's value on the one before. */
  live: number | null;
  /** Locked. */
  closed: boolean;
  imported: boolean;
}

export type HistoryRange = '1y' | '3y' | '5y' | 'all';

export const HISTORY_RANGES: readonly HistoryRange[] = ['1y', '3y', '5y', 'all'];

/** The earliest month with a stored month-end figure. */
export function firstStoredMonth(items: readonly MonthListItem[]): string | null {
  let first: string | null = null;
  for (const i of items) if (i.headline && (first === null || i.month < first)) first = i.month;
  return first;
}

/** Where a history range starts: 1, 3 or 5 years before the current month, never before `first`. */
export function rangeStart(range: HistoryRange, current: string, first: string | null): string {
  const floor = first !== null && first < current ? first : current;
  if (range === 'all') return floor;
  const years = range === '1y' ? 1 : range === '3y' ? 3 : 5;
  const start = addMonths(current, -12 * years);
  return start > floor ? start : floor;
}

/** Every month from `from` to `current` with its stored month-end net worth and today's figure. */
export function historySeries(
  items: readonly MonthListItem[],
  opts: { current: string; today: number | null; from: string },
): HistoryPoint[] {
  const byMonth = new Map(items.map((i) => [i.month, i]));
  const last = addMonths(opts.current, -1);
  const out: HistoryPoint[] = [];
  for (let m = opts.from; m <= opts.current; m = addMonths(m, 1)) {
    const item = byMonth.get(m);
    const value = m < opts.current ? (item?.headline?.cashAssetEq ?? null) : null;
    out.push({
      month: m,
      value,
      live: m === opts.current ? opts.today : m === last ? value : null,
      closed: item?.status === 'locked',
      imported: item?.kind === 'snapshot_only',
    });
  }
  return out;
}
