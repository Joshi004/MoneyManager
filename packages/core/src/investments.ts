/**
 * Investments (SPEC §6.6, Phase 7): the integer scales used by `trades` and `prices` (R13), and
 * the holdings calculated from trades. Pure functions; the API and the portfolio import call them.
 *
 * - quantity: thousandths of a unit (`QUANTITY_SCALE`);
 * - price: ten-thousandths of the currency per unit (`PRICE_SCALE`);
 * - amounts (cost, proceeds, value, P&L, charges): minor units of the instrument's currency;
 * - percentages and shares: basis points, rounded half away from zero (like `savingsRateBp`).
 *
 * Cost uses the **average-cost method**: a sell removes cost in proportion to the units sold, so
 * the average price of what remains doesn't change. Charges are kept apart: they are neither in
 * the cost nor in the P&L (the portfolio sheet's invested amount leaves them out too).
 */
import { divRound } from './fx';
import { minorUnits } from './money';

/** `trades.quantity` is in thousandths of a unit: MF units have 3 decimals; one share is 1000. */
export const QUANTITY_SCALE = 1000;

/** `trades.price` and `prices.price` are in ten-thousandths of the currency (AMFI NAVs: 4 decimals). */
export const PRICE_SCALE = 10_000;

export const INSTRUMENT_TYPES = ['equity', 'mf'] as const;
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];

export const TRADE_KINDS = ['buy', 'sell', 'opening', 'adjustment'] as const;
export type TradeKind = (typeof TRADE_KINDS)[number];

export const ADJUSTMENT_KINDS = ['split', 'bonus', 'demerger', 'correction'] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

export const FOLIO_STATUSES = ['active', 'inactive'] as const;
export type FolioStatus = (typeof FOLIO_STATUSES)[number];

export const PRICE_SOURCES = ['manual', 'sheet', 'api'] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];

/**
 * The fixed sector list for stocks (owner-approved corrections, Phase 7.1). A fund's category
 * (Flexi Cap, Small Cap, ELSS, …) is free text from AMFI's scheme category instead.
 */
export const EQUITY_SECTORS = [
  'Auto components',
  'Automobile',
  'Bank',
  'Capital goods',
  'Chemicals',
  'Conglomerate',
  'Consumer internet',
  'Energy',
  'Financial services',
  'FMCG',
  'Hotel',
  'Infrastructure',
  'Insurance',
  'IT',
  'Leisure',
  'Media',
  'Metals',
  'Pharma',
  'Power',
  'Real estate',
  'Retail',
  'Telecom',
  'Other',
] as const;
export type EquitySector = (typeof EQUITY_SECTORS)[number];

const BP = 10_000n;

function safe(value: bigint, what: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError(`${what} is too large`);
  return n;
}

/** `part ÷ whole` in basis points, or null when `whole` isn't positive (no division by zero). */
export function shareBp(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return safe(divRound(BigInt(part) * BP, BigInt(whole)), 'Share');
}

/** The value of `quantity` units at `price`, in minor units of `currency`. */
export function quantityValue(quantity: number, price: number, currency: string): number {
  const minor = 10n ** BigInt(minorUnits(currency));
  return safe(
    divRound(
      BigInt(quantity) * BigInt(price) * minor,
      BigInt(QUANTITY_SCALE) * BigInt(PRICE_SCALE),
    ),
    'Value',
  );
}

/** `cost ÷ quantity` as a price (`PRICE_SCALE`), or null when nothing is held. */
export function averagePrice(cost: number, quantity: number, currency: string): number | null {
  if (quantity <= 0) return null;
  const minor = 10n ** BigInt(minorUnits(currency));
  return safe(
    divRound(BigInt(cost) * BigInt(QUANTITY_SCALE) * BigInt(PRICE_SCALE), minor * BigInt(quantity)),
    'Average price',
  );
}

// ── Positions ──────────────────────────────────────────────────────────────────────────────────

/** A trade as the calculations need it (a `trades` row). */
export interface TradeInput {
  id: string;
  date: string;
  kind: TradeKind;
  adjustmentKind: AdjustmentKind | null;
  /** Null only on a `buy` whose MF units are pending. */
  quantity: number | null;
  price: number | null;
  amount: number;
  charges: number | null;
}

/**
 * Data problems found while adding up trades. The holding is still calculated (clamped at zero),
 * so the portfolio can show it with a warning instead of failing.
 */
export type PositionIssue =
  | { code: 'oversold'; tradeId: string } // a sell of more units than were held
  | { code: 'negative_quantity'; tradeId: string } // an adjustment took the quantity below zero
  | { code: 'negative_cost'; tradeId: string }; // an adjustment took the cost below zero

/** A holding's state after its trades (one folio, or several combined). */
export interface Position {
  /** Units held whose quantity is known. */
  quantity: number;
  /** Cost of those units (average-cost method), minor units. */
  cost: number;
  /** MF buys whose units aren't entered yet: they count at cost. */
  pendingCost: number;
  pendingBuys: number;
  /** Proceeds of sells − the cost they removed. */
  realizedPnl: number;
  /** Charges recorded on trades (not in cost or P&L). */
  charges: number;
  issues: PositionIssue[];
}

export const EMPTY_POSITION: Readonly<Position> = Object.freeze({
  quantity: 0,
  cost: 0,
  pendingCost: 0,
  pendingBuys: 0,
  realizedPnl: 0,
  charges: 0,
  issues: [],
});

/**
 * Order within a day: an opening position first, then corporate actions (a split on the ex-date
 * applies before that day's buys, which are at post-split prices), then buys, then sells; ties
 * by id (UUIDv7, so in the order they were recorded).
 */
const KIND_ORDER: Record<TradeKind, number> = { opening: 0, adjustment: 1, buy: 2, sell: 3 };

export function sortTrades<T extends Pick<TradeInput, 'id' | 'date' | 'kind'>>(
  trades: readonly T[],
): T[] {
  return [...trades].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.id.localeCompare(b.id),
  );
}

/** Adds up one folio's trades (in any order). */
export function positionFromTrades(trades: readonly TradeInput[]): Position {
  const p: Position = { ...EMPTY_POSITION, issues: [] };
  for (const t of sortTrades(trades)) {
    p.charges += t.charges ?? 0;
    switch (t.kind) {
      case 'opening':
      case 'buy':
        if (t.quantity === null) {
          p.pendingCost += t.amount;
          p.pendingBuys += 1;
        } else {
          p.quantity += t.quantity;
          p.cost += t.amount;
        }
        break;
      case 'sell': {
        const sold = t.quantity ?? 0;
        if (sold > p.quantity) p.issues.push({ code: 'oversold', tradeId: t.id });
        const units = Math.min(sold, p.quantity);
        const removed =
          p.quantity > 0
            ? safe(divRound(BigInt(p.cost) * BigInt(units), BigInt(p.quantity)), 'Cost')
            : 0;
        p.realizedPnl += t.amount - removed;
        p.quantity -= units;
        p.cost -= removed;
        break;
      }
      case 'adjustment':
        p.quantity += t.quantity ?? 0;
        p.cost += t.amount;
        if (p.quantity < 0) {
          p.issues.push({ code: 'negative_quantity', tradeId: t.id });
          p.quantity = 0;
        }
        if (p.cost < 0) {
          p.issues.push({ code: 'negative_cost', tradeId: t.id });
          p.cost = 0;
        }
        break;
    }
    // Nothing held: no cost can remain (e.g. after selling everything).
    if (p.quantity === 0) p.cost = 0;
  }
  return p;
}

/** Several folios of one instrument as one position. */
export function combinePositions(positions: readonly Position[]): Position {
  const sum: Position = { ...EMPTY_POSITION, issues: [] };
  for (const p of positions) {
    sum.quantity += p.quantity;
    sum.cost += p.cost;
    sum.pendingCost += p.pendingCost;
    sum.pendingBuys += p.pendingBuys;
    sum.realizedPnl += p.realizedPnl;
    sum.charges += p.charges;
    sum.issues.push(...p.issues);
  }
  return sum;
}

/** A position at a price. */
export interface Valuation {
  /** Cost of the units held + pending buys at cost. */
  invested: number;
  /** Units × price + pending buys at cost; null when units are held but there is no price. */
  currentValue: number | null;
  unrealizedPnl: number | null;
  /** Unrealized P&L ÷ invested, in basis points. */
  growthBp: number | null;
  /** Average cost of the units held (`PRICE_SCALE`); pending buys aren't in it. */
  averagePrice: number | null;
}

export function valuePosition(
  position: Position,
  price: number | null,
  currency: string,
): Valuation {
  const invested = position.cost + position.pendingCost;
  let currentValue: number | null;
  if (position.quantity === 0) currentValue = position.pendingCost;
  else if (price === null) currentValue = null;
  else currentValue = quantityValue(position.quantity, price, currency) + position.pendingCost;
  const unrealizedPnl = currentValue === null ? null : currentValue - invested;
  return {
    invested,
    currentValue,
    unrealizedPnl,
    growthBp: unrealizedPnl === null ? null : shareBp(unrealizedPnl, invested),
    averagePrice: averagePrice(position.cost, position.quantity, currency),
  };
}

// ── Corporate actions ──────────────────────────────────────────────────────────────────────────

/** A trade to record, without its folio and id (the caller adds them). */
export interface AdjustmentDraft {
  date: string;
  kind: 'adjustment';
  adjustmentKind: AdjustmentKind;
  quantity: number;
  amount: number;
}

/**
 * A demerger (SPEC §6.6): `costShareBp` of the parent's cost moves to the new instrument, which
 * receives `newQuantity` units. Only units held before the record date are entitled (in India's
 * T+1 settlement the ex-date is the record date, so a buy on that day doesn't qualify). Returns
 * the two adjustments, both dated the record date: the parent's (cost −x, quantity unchanged) and
 * the new instrument's (cost +x, quantity +newQuantity). E.g. ITC → ITC Hotels: 1351 bp.
 */
export function demergerAdjustments(
  parentTrades: readonly TradeInput[],
  recordDate: string,
  costShareBp: number,
  newQuantity: number,
): { parent: AdjustmentDraft; child: AdjustmentDraft } {
  if (!Number.isInteger(costShareBp) || costShareBp <= 0 || costShareBp >= 10_000) {
    throw new RangeError('The cost share must be between 0 and 10000 basis points');
  }
  if (!Number.isInteger(newQuantity) || newQuantity <= 0) {
    throw new RangeError('The new quantity must be a positive number of units');
  }
  const held = positionFromTrades(parentTrades.filter((t) => t.date < recordDate));
  if (held.quantity === 0) throw new RangeError('Nothing was held before the record date');
  const moved = safe(divRound(BigInt(held.cost) * BigInt(costShareBp), BP), 'Cost');
  const base = { date: recordDate, kind: 'adjustment', adjustmentKind: 'demerger' } as const;
  return {
    parent: { ...base, quantity: 0, amount: -moved },
    child: { ...base, quantity: newQuantity, amount: moved },
  };
}

// ── Portfolio ──────────────────────────────────────────────────────────────────────────────────

export interface FolioInput {
  folioId: string;
  platform: string;
  status: FolioStatus;
  trades: readonly TradeInput[];
}

export interface InstrumentInput {
  instrumentId: string;
  type: InstrumentType;
  name: string;
  sector: string | null;
  currency: string;
  /** The latest price (`PRICE_SCALE`), or null if there is none. */
  price: number | null;
  folios: readonly FolioInput[];
}

export interface FolioHolding {
  folioId: string;
  platform: string;
  status: FolioStatus;
  position: Position;
  valuation: Valuation;
}

export interface Shares {
  /** Of the asset type's total (equity or MF), current value and invested. */
  currentOfTypeBp: number | null;
  investedOfTypeBp: number | null;
  /** Of the whole portfolio. */
  currentOfPortfolioBp: number | null;
  investedOfPortfolioBp: number | null;
}

export interface Holding {
  instrumentId: string;
  type: InstrumentType;
  name: string;
  sector: string | null;
  currency: string;
  price: number | null;
  /** Some folio still takes new money (the sheet's rows that aren't greyed). */
  active: boolean;
  position: Position;
  valuation: Valuation;
  shares: Shares;
  folios: FolioHolding[];
}

export interface PortfolioTotals {
  invested: number;
  /** The sum of the values that are known. */
  currentValue: number;
  unrealizedPnl: number;
  growthBp: number | null;
  realizedPnl: number;
  charges: number;
  /** False when a held instrument has no price: current value and P&L leave it out. */
  complete: boolean;
}

export interface AllocationSlice {
  key: string;
  invested: number;
  currentValue: number;
  currentShareBp: number | null;
  investedShareBp: number | null;
}

export interface Portfolio {
  currency: string;
  holdings: Holding[];
  totals: Record<InstrumentType | 'all', PortfolioTotals>;
  /** Current value by asset type, and by sector (equity) or fund category (MF). */
  byType: AllocationSlice[];
  bySector: AllocationSlice[];
  /** Held instruments without a price. */
  missingPrices: string[];
  /** Instruments in another currency, left out of every figure (Phase 7 holds INR only). */
  otherCurrency: string[];
}

const emptyTotals = (): PortfolioTotals => ({
  invested: 0,
  currentValue: 0,
  unrealizedPnl: 0,
  growthBp: null,
  realizedPnl: 0,
  charges: 0,
  complete: true,
});

function addTo(t: PortfolioTotals, h: Holding) {
  t.invested += h.valuation.invested;
  t.realizedPnl += h.position.realizedPnl;
  t.charges += h.position.charges;
  if (h.valuation.currentValue === null) t.complete = false;
  else {
    t.currentValue += h.valuation.currentValue;
    t.unrealizedPnl += h.valuation.unrealizedPnl ?? 0;
  }
}

/**
 * The portfolio screen's figures (SPEC §6.6): each holding per folio and combined, totals for
 * equity, MF and everything, shares of the asset type and of the whole portfolio, and allocation
 * by type and sector. Holdings sold to zero stay listed (their realized P&L counts) with zero value.
 */
export function buildPortfolio(
  instruments: readonly InstrumentInput[],
  currency: string,
): Portfolio {
  const otherCurrency: string[] = [];
  const missingPrices: string[] = [];
  const holdings: Holding[] = [];
  for (const i of instruments) {
    if (i.currency !== currency) {
      otherCurrency.push(i.instrumentId);
      continue;
    }
    const folios: FolioHolding[] = i.folios.map((f) => {
      const position = positionFromTrades(f.trades);
      return {
        folioId: f.folioId,
        platform: f.platform,
        status: f.status,
        position,
        valuation: valuePosition(position, i.price, i.currency),
      };
    });
    const position = combinePositions(folios.map((f) => f.position));
    const valuation = valuePosition(position, i.price, i.currency);
    if (valuation.currentValue === null) missingPrices.push(i.instrumentId);
    holdings.push({
      instrumentId: i.instrumentId,
      type: i.type,
      name: i.name,
      sector: i.sector,
      currency: i.currency,
      price: i.price,
      active: folios.some((f) => f.status === 'active'),
      position,
      valuation,
      shares: {
        currentOfTypeBp: null,
        investedOfTypeBp: null,
        currentOfPortfolioBp: null,
        investedOfPortfolioBp: null,
      },
      folios,
    });
  }

  const totals = { equity: emptyTotals(), mf: emptyTotals(), all: emptyTotals() };
  for (const h of holdings) {
    addTo(totals[h.type], h);
    addTo(totals.all, h);
  }
  for (const t of Object.values(totals)) t.growthBp = shareBp(t.unrealizedPnl, t.invested);

  for (const h of holdings) {
    const value = h.valuation.currentValue;
    h.shares = {
      currentOfTypeBp: value === null ? null : shareBp(value, totals[h.type].currentValue),
      investedOfTypeBp: shareBp(h.valuation.invested, totals[h.type].invested),
      currentOfPortfolioBp: value === null ? null : shareBp(value, totals.all.currentValue),
      investedOfPortfolioBp: shareBp(h.valuation.invested, totals.all.invested),
    };
  }

  const slices = (keyOf: (h: Holding) => string): AllocationSlice[] => {
    const map = new Map<string, AllocationSlice>();
    for (const h of holdings) {
      const key = keyOf(h);
      const s = map.get(key) ?? {
        key,
        invested: 0,
        currentValue: 0,
        currentShareBp: null,
        investedShareBp: null,
      };
      s.invested += h.valuation.invested;
      s.currentValue += h.valuation.currentValue ?? 0;
      map.set(key, s);
    }
    const list = [...map.values()].filter((s) => s.invested !== 0 || s.currentValue !== 0);
    for (const s of list) {
      s.currentShareBp = shareBp(s.currentValue, totals.all.currentValue);
      s.investedShareBp = shareBp(s.invested, totals.all.invested);
    }
    return list.sort((a, b) => b.currentValue - a.currentValue || a.key.localeCompare(b.key));
  };

  return {
    currency,
    holdings,
    totals,
    byType: slices((h) => h.type),
    bySector: slices((h) => h.sector ?? 'Unclassified'),
    missingPrices,
    otherCurrency,
  };
}
