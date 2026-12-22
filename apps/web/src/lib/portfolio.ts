/**
 * The Investments page's pure helpers (SPEC §6.6 "The page", v0.42; UX_PLAN U12): the segment and
 * sort in the URL, sorting holdings, the P&L's tone and glyph, a price's flag, a row's chip and
 * weight. The figures themselves come from the API (packages/core `buildPortfolio`).
 */
import type {
  InstrumentType,
  KiteCheckRow,
  MonthEndPriceView,
  PortfolioView,
  PriceSource,
} from '@mm/core';
import { percent } from './report-view';

export const TYPE_LABEL = { equity: 'Stocks', mf: 'Mutual funds' } as const;

/** "+12.3 %" / "-4.0 %": the sign carries the direction, so it never relies on colour alone. */
export function signedPercent(bp: number | null): string {
  if (bp === null) return '–';
  return `${bp > 0 ? '+' : ''}${percent(bp)}`;
}

/** Gains in the income colour, losses in the destructive colour, zero plain. */
export const pnlClass = (minor: number | null) =>
  minor === null || minor === 0 ? '' : minor > 0 ? 'text-income-strong' : 'text-destructive';

export type HoldingView = PortfolioView['holdings'][number];

// ── Segment and sort (URL state, UX_PLAN §5.1) ──────────────────────────────────────────────

export type InvestmentsSegment = 'all' | InstrumentType;

export const SEGMENT_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'equity', label: 'Stocks' },
  { value: 'mf', label: 'Mutual funds' },
] as const satisfies readonly { value: InvestmentsSegment; label: string }[];

export const SORT_KEYS = [
  'value',
  'pnl',
  'pnl_pct',
  'since',
  'invested',
  'name',
  'price_date',
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = 'asc' | 'desc';

export const SORT_LABEL: Record<SortKey, string> = {
  value: 'Value',
  pnl: 'P&L',
  pnl_pct: 'P&L %',
  since: 'Since month-end',
  invested: 'Invested',
  name: 'Name',
  price_date: 'Price date',
};

/** The direction a key sorts in first: biggest first, except names (A–Z) and price dates (oldest first). */
export function naturalDir(key: SortKey): SortDir {
  return key === 'name' || key === 'price_date' ? 'asc' : 'desc';
}

export interface InvestmentsParams {
  type: InvestmentsSegment;
  sort: SortKey;
  dir: SortDir;
}

/** `?type=equity|mf&sort=<key>&dir=asc|desc`; anything unknown falls back to All, Value, its natural direction. */
export function parseInvestmentsParams(params: URLSearchParams): InvestmentsParams {
  const t = params.get('type');
  const type: InvestmentsSegment = t === 'equity' || t === 'mf' ? t : 'all';
  const s = params.get('sort');
  const sort = (SORT_KEYS as readonly string[]).includes(s ?? '') ? (s as SortKey) : 'value';
  const d = params.get('dir');
  const dir: SortDir = d === 'asc' || d === 'desc' ? d : naturalDir(sort);
  return { type, sort, dir };
}

/**
 * The URL values for a sort: defaults stay out of the URL (Value, and any key in its natural
 * direction leaves `dir` out).
 */
export function sortParams(
  sort: SortKey,
  dir: SortDir,
): { sort: string | null; dir: string | null } {
  return {
    sort: sort === 'value' ? null : sort,
    dir: dir === naturalDir(sort) ? null : dir,
  };
}

/** A column header clicked: the same column flips its direction, another starts in its natural one. */
export function nextSort(current: { sort: SortKey; dir: SortDir }, key: SortKey) {
  if (current.sort === key)
    return { sort: key, dir: current.dir === 'asc' ? 'desc' : 'asc' } as const;
  return { sort: key, dir: naturalDir(key) } as const;
}

type Sortable = Pick<
  HoldingView,
  'name' | 'valuation' | 'sinceMonthEnd' | 'priceDate' | 'fallbackDate' | 'priceBasis'
>;

/** The date a holding's value rests on: its current price's, else its month-end price's. */
export function shownPriceDate(h: Pick<HoldingView, 'priceDate' | 'fallbackDate' | 'priceBasis'>) {
  if (h.priceBasis === 'month_end') return h.fallbackDate;
  if (h.priceBasis === 'cost') return null;
  return h.priceDate;
}

function sortValue(h: Sortable, key: SortKey): number | string | null {
  switch (key) {
    case 'value':
      return h.valuation.currentValue;
    case 'pnl':
      return h.valuation.unrealizedPnl;
    case 'pnl_pct':
      return h.valuation.growthBp;
    case 'since':
      return h.sinceMonthEnd;
    case 'invested':
      return h.valuation.invested;
    case 'name':
      return h.name;
    case 'price_date':
      return shownPriceDate(h);
  }
}

/** Holdings sorted by a key: unknown figures last in both directions, ties by name. */
export function sortHoldings<T extends Sortable>(
  rows: readonly T[],
  key: SortKey,
  dir: SortDir,
): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va === null || vb === null) {
      if (va === vb) return byName(a, b);
      return va === null ? 1 : -1;
    }
    const c =
      typeof va === 'string' && typeof vb === 'string'
        ? va.localeCompare(vb)
        : (va as number) - (vb as number);
    return c !== 0 ? c * sign : byName(a, b);
  });
}

// ── A row's parts ───────────────────────────────────────────────────────────────────────────

export interface PnlTone {
  glyph: '▲' | '▼' | '';
  className: string;
  /** For screen readers, beside the signed figure. */
  label: 'gain' | 'loss' | '';
}

/** A gain or loss as a glyph and a colour; the figure keeps its sign, so colour is never alone. */
export function pnlTone(minor: number | null): PnlTone {
  if (minor === null || minor === 0) return { glyph: '', className: '', label: '' };
  return minor > 0
    ? { glyph: '▲', className: 'text-income-strong', label: 'gain' }
    : { glyph: '▼', className: 'text-destructive', label: 'loss' };
}

export type PriceFlag =
  { kind: 'stale'; date: string } | { kind: 'month_end'; date: string | null } | { kind: 'cost' };

/**
 * What a row says about its price (SPEC §6.6 *Prices*, v0.42): valued at a month-end price or at
 * cost when there is no current price; else stale when its date is in `stale` (`priceFreshness`).
 */
export function priceFlag(
  h: Pick<HoldingView, 'instrumentId' | 'priceBasis' | 'fallbackDate'>,
  stale: ReadonlyMap<string, string>,
): PriceFlag | null {
  if (h.priceBasis === 'month_end') return { kind: 'month_end', date: h.fallbackDate };
  if (h.priceBasis === 'cost') return { kind: 'cost' };
  const date = stale.get(h.instrumentId);
  return date ? { kind: 'stale', date } : null;
}

/** The phone row's chip: a fund's category, a stock's NSE symbol. */
export function holdingChip(h: Pick<HoldingView, 'type' | 'sector' | 'symbol'>): string | null {
  return h.type === 'mf' ? h.sector : h.symbol;
}

/** A row's weight: its share of the whole portfolio on All, of its type on a segment. */
export function weightOf(
  h: Pick<HoldingView, 'shares'>,
  segment: InvestmentsSegment,
): { current: number | null; invested: number | null } {
  return segment === 'all'
    ? { current: h.shares.currentOfPortfolioBp, invested: h.shares.investedOfPortfolioBp }
    : { current: h.shares.currentOfTypeBp, invested: h.shares.investedOfTypeBp };
}

/** Nothing held any more: no units and no pending buys. */
export const soldOut = (h: Pick<HoldingView, 'position'>) =>
  h.position.quantity === 0 && h.position.pendingBuys === 0;

/** The platforms a holding is held on (the folios holding units, or its only folio). */
export function platformsOf(h: Pick<HoldingView, 'folios'>): string[] {
  return h.folios
    .filter((f) => f.position.quantity > 0 || f.position.pendingBuys > 0 || h.folios.length === 1)
    .map((f) => f.platform);
}

/** The table's muted line under a name: "GAMMA · FMCG · Broker", or a fund's category and platforms. */
export function holdingDetail(
  h: Pick<HoldingView, 'type' | 'symbol' | 'sector' | 'folios'>,
): string {
  const parts = h.type === 'equity' ? [h.symbol, h.sector] : [h.sector];
  return [...parts, platformsOf(h).join(', ')].filter(Boolean).join(' · ');
}

/** "1 holding" / "3 holdings". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ── The holding page and the Kite check (UX_PLAN U12.6) ─────────────────────────────────────

/** Where a current price came from, in words. */
export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  api: 'fetched',
  manual: 'entered by you',
  sheet: 'from the sheet',
};

/** Where a stored month-end price came from, in words (as the month close says it). */
export const MONTH_PRICE_SOURCE_LABEL: Record<MonthEndPriceView['source'], string> = {
  fetched: 'fetched',
  latest: 'latest price',
  owner: 'entered by you',
};

/**
 * A sparkline's points ("x,y x,y …") in a `width` × `height` box with `pad` around it: the first
 * value at the left edge, the last at the right, the lowest at the bottom. A flat line sits in
 * the middle; fewer than two values draw nothing.
 */
export function sparklinePoints(
  values: readonly number[],
  width: number,
  height: number,
  pad = 2,
): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = (width - 2 * pad) / (values.length - 1);
  const round = (n: number) => Math.round(n * 100) / 100;
  return values
    .map((v, i) => {
      const y = span === 0 ? height / 2 : pad + ((max - v) / span) * (height - 2 * pad);
      return `${round(pad + i * step)},${round(y)}`;
    })
    .join(' ');
}

/** A Kite check row's status as a word (never colour alone). */
export const KITE_STATUS_LABEL: Record<KiteCheckRow['status'], string> = {
  differs: 'Differs',
  agent: 'Needs agent',
  match: 'Matches',
  explained: 'Explained',
};
