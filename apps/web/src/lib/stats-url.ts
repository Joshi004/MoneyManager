/**
 * Stats' URL (UX_PLAN U13 decision 1): the period (`period`, `from`, `to`; old `/reports` links
 * keep working), the filters (`accountId`, `categoryId`, `label`), `currency`, the card views
 * (`trend=rate`, `where=months`) and the selection (`month`, `cat`, `merchant`, `explain`, `part`).
 * Defaults stay out of the URL. Pure: the page and its selection hook build on these.
 */
import {
  BRIDGE_PARTS,
  DEFAULT_STATS_PERIOD,
  parseStatsPeriod,
  periodRange,
  type BridgePart,
  type ReportQuery,
  type StatsPeriod,
  type StatsRange,
} from '@mm/core';

export type StatsTrend = 'amounts' | 'rate';
export type StatsWhere = 'ranked' | 'months';
export type SelectionLevel = 'month' | 'cat' | 'merchant' | 'explain' | 'part';

/**
 * The selection's parameters, shallowest first. `lib/nav.ts` keeps its own copy for the scroll
 * key, so the main chunk doesn't import this file.
 */
export const STATS_SELECTION_PARAMS = ['month', 'cat', 'merchant', 'explain', 'part'] as const;

/** What is selected: a month (or quarter), then a category and a merchant, or Explain change. */
export interface StatsSelection {
  /** `YYYY-MM`, or `YYYY-Qn` for a quarter's bar. */
  month?: string;
  /** A category id, or `none` for spending without a category. */
  cat?: string;
  /** A merchant's name (as reports list it; matched without case). */
  merchant?: string;
  /** A month's net-worth change (needs `month`). */
  explain: boolean;
  /** One part of that change (needs `explain`). */
  part?: BridgePart;
}

export interface StatsFilters {
  accountId?: string;
  categoryId?: string;
  labelId?: string;
}

export interface StatsParams {
  period: StatsPeriod;
  range: StatsRange;
  filters: StatsFilters;
  /** The currency to show; undefined = the base currency. */
  currency?: string;
  trend: StatsTrend;
  where: StatsWhere;
  selection: StatsSelection;
}

const MONTH_OR_QUARTER = /^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/;
const CURRENCY = /^[A-Z]{3}$/;

/** Stats' parameters from the URL; anything invalid reads as its default. */
export function readStatsParams(params: URLSearchParams, current: string): StatsParams {
  const period = parseStatsPeriod(params.get('period'));
  const range = periodRange(period, current, { from: params.get('from'), to: params.get('to') });
  const value = (key: string) => params.get(key) || undefined;
  const filters: StatsFilters = {};
  if (value('accountId')) filters.accountId = value('accountId');
  if (value('categoryId')) filters.categoryId = value('categoryId');
  if (value('label')) filters.labelId = value('label');
  const currency = params.get('currency')?.toUpperCase();
  return {
    period,
    range,
    filters,
    ...(currency && CURRENCY.test(currency) ? { currency } : {}),
    trend: params.get('trend') === 'rate' ? 'rate' : 'amounts',
    where: params.get('where') === 'months' ? 'months' : 'ranked',
    selection: readSelection(params),
  };
}

function readSelection(params: URLSearchParams): StatsSelection {
  const month = params.get('month') ?? '';
  const cat = params.get('cat') || undefined;
  const merchant = params.get('merchant') || undefined;
  const sel: StatsSelection = { explain: false };
  if (MONTH_OR_QUARTER.test(month)) sel.month = month;
  if (cat) sel.cat = cat;
  if (merchant) sel.merchant = merchant;
  // Explain change belongs to a month's net worth, never beside a category or merchant.
  if (params.get('explain') === '1' && sel.month && !cat && !merchant) {
    sel.explain = true;
    const part = params.get('part') as BridgePart | null;
    if (part && BRIDGE_PARTS.includes(part)) sel.part = part;
  }
  return sel;
}

/** The report query for the parameters (the currency only when it isn't the base). */
export function statsQuery(p: Pick<StatsParams, 'range' | 'filters' | 'currency'>, base: string) {
  const query: ReportQuery = {
    ...(p.range.from ? { from: p.range.from } : {}),
    to: p.range.to,
    ...p.filters,
    ...(p.currency && p.currency !== base ? { currency: p.currency } : {}),
  };
  return query;
}

/**
 * Switch the period: sets or removes `period`, `from` and `to` and keeps everything else (the
 * filters survive a period switch). Custom keeps its months in the URL.
 */
export function periodParams(
  next: URLSearchParams,
  period: StatsPeriod,
  range?: { from?: string; to: string },
): void {
  if (period === DEFAULT_STATS_PERIOD) next.delete('period');
  else next.set('period', period);
  if (period === 'custom' && range) {
    next.set('from', range.from ?? range.to);
    next.set('to', range.to);
  } else {
    next.delete('from');
    next.delete('to');
  }
}

/** How many levels are selected (0 = nothing; a sheet or pane is open above 0). */
export function selectionDepth(sel: StatsSelection): number {
  return (
    (sel.month ? 1 : 0) +
    (sel.cat ? 1 : 0) +
    (sel.merchant ? 1 : 0) +
    (sel.explain ? 1 : 0) +
    (sel.part ? 1 : 0)
  );
}

/** The levels each level clears when it's picked (everything under it, and the other branch). */
const CLEARS: Record<SelectionLevel, readonly SelectionLevel[]> = {
  month: ['cat', 'merchant', 'explain', 'part'],
  cat: ['merchant', 'explain', 'part'],
  merchant: ['explain', 'part'],
  explain: ['cat', 'merchant', 'part'],
  part: [],
};

/**
 * Select something (U13 decision 11): another item at a level already shown **replaces** the
 * history entry (clicking through months doesn't stack them); a deeper level **pushes** one. A
 * sub-category under its category is a step deeper with the same parameter: pass `deeper`.
 */
export function selectParams(
  params: URLSearchParams,
  level: SelectionLevel,
  value: string,
  opts: { deeper?: boolean } = {},
): { next: URLSearchParams; mode: 'push' | 'replace' } {
  const next = new URLSearchParams(params);
  const shown = level === 'explain' ? next.get('explain') === '1' : next.has(level);
  for (const l of CLEARS[level]) next.delete(l);
  if (level === 'explain' || level === 'part') next.set('explain', '1');
  if (level !== 'explain') next.set(level, value);
  return { next, mode: shown && !opts.deeper ? 'replace' : 'push' };
}

/**
 * Show a selection from a card on the page (a Ranked category, a merchant: the period's, so any
 * month shown is dropped): the first one **pushes** an entry, one picked while a sheet or pane is
 * open **replaces** it (UX_PLAN U13 decision 11, like another month).
 */
export function showParams(
  params: URLSearchParams,
  sel: StatsSelection,
): { next: URLSearchParams; mode: 'push' | 'replace' } {
  const shown = selectionDepth(readSelection(params)) > 0;
  return { next: withSelection(params, sel), mode: shown ? 'replace' : 'push' };
}

/** A selection as one string, to tell two apart. */
export function selectionKey(sel: StatsSelection): string {
  return withSelection(new URLSearchParams(), sel).toString();
}

/** The parameters with this selection instead of the current one (for a breadcrumb or a close). */
export function withSelection(params: URLSearchParams, sel: StatsSelection): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of STATS_SELECTION_PARAMS) next.delete(key);
  if (sel.month) next.set('month', sel.month);
  if (sel.cat) next.set('cat', sel.cat);
  if (sel.merchant) next.set('merchant', sel.merchant);
  if (sel.explain) next.set('explain', '1');
  if (sel.part) next.set('part', sel.part);
  return next;
}

export interface Crumb {
  level: 'stats' | SelectionLevel;
  label: string;
  /** Its place in the path: 0 = Stats. */
  depth: number;
  /** The selection the crumb stands for. */
  selection: StatsSelection;
}

/**
 * The drill path ("Stats › Aug 2026 › Food › Swiggy"). A sub-category adds its parent's crumb
 * before it ("… › Food › Groceries"): the parent was its own step.
 */
export function crumbs(
  sel: StatsSelection,
  names: {
    month: (month: string) => string;
    category: (id: string) => string;
    parentOf?: (id: string) => string | undefined;
    /** A merchant's name as shown (default: as in the URL). */
    merchant?: (name: string) => string;
    part: (part: BridgePart) => string;
  },
): Crumb[] {
  const out: Crumb[] = [];
  const add = (level: Crumb['level'], label: string, selection: StatsSelection) =>
    out.push({ level, label, depth: out.length, selection });
  let at: StatsSelection = { explain: false };
  add('stats', 'Stats', at);
  if (sel.month) {
    at = { ...at, month: sel.month };
    add('month', names.month(sel.month), at);
  }
  if (sel.cat) {
    const parent = sel.cat === 'none' ? undefined : names.parentOf?.(sel.cat);
    if (parent) add('cat', names.category(parent), { ...at, cat: parent });
    at = { ...at, cat: sel.cat };
    add('cat', sel.cat === 'none' ? 'Uncategorized' : names.category(sel.cat), at);
  }
  if (sel.merchant) {
    at = { ...at, merchant: sel.merchant };
    add('merchant', names.merchant?.(sel.merchant) ?? sel.merchant, at);
  }
  if (sel.explain) {
    at = { ...at, explain: true };
    add('explain', 'Net worth change', at);
  }
  if (sel.part) {
    at = { ...at, part: sel.part };
    add('part', names.part(sel.part), at);
  }
  return out;
}
