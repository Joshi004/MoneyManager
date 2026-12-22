/**
 * Editing the portfolio (SPEC §6.6 "Portfolio screen", v0.13): prices as text, trades entered
 * without a transaction (opening, split or bonus, correction), the locked-month check on trade
 * changes, and the rules for instruments. Pure functions; the API loads rows and writes them.
 */
import { lastDayOfMonth } from './dates';
import { validationError } from './errors';
import {
  EQUITY_SECTORS,
  PRICE_SCALE,
  QUANTITY_SCALE,
  positionFromTrades,
  quantityValue,
  realizedBetween,
  type AdjustmentKind,
  type Holding,
  type InstrumentType,
  type MonthEndRef,
  type Portfolio,
  type PortfolioPeriods,
  type PriceSource,
  type TradeInput,
  type TradeKind,
} from './investments';
import { formatQuantity } from './investment-transactions';
import { toDecimalString } from './money';
import type { ManualTradeInput, TxnStatus } from './schemas';

const PRICE_DECIMALS = String(PRICE_SCALE).length - 1;

/** "1234.5" → 12_345_000. Up to four decimals, above zero; anything else is an error message. */
export function parsePrice(
  text: string,
): { ok: true; price: number } | { ok: false; error: string } {
  const value = text.trim().replace(/,/g, '');
  if (value === '') return { ok: false, error: 'Enter a price' };
  const match = /^(\d*)(?:\.(\d*))?$/.exec(value);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) {
    return { ok: false, error: 'Enter a number, like 1234.5' };
  }
  const fraction = match[2] ?? '';
  if (fraction.length > PRICE_DECIMALS) {
    return { ok: false, error: `At most ${PRICE_DECIMALS} decimals` };
  }
  const price = Number(
    `${match[1] || '0'}${fraction.padEnd(PRICE_DECIMALS, '0')}`.replace(/^0+(?=\d)/, ''),
  );
  if (!Number.isSafeInteger(price)) return { ok: false, error: 'That price is too large' };
  if (price <= 0) return { ok: false, error: 'Enter a price above zero' };
  return { ok: true, price };
}

/** 12_345_000 → "1234.50": at least two decimals, at most four, no grouping (for inputs). */
export function formatPrice(price: number): string {
  const whole = Math.floor(price / PRICE_SCALE);
  const fraction = String(price % PRICE_SCALE)
    .padStart(PRICE_DECIMALS, '0')
    .replace(/0+$/, '')
    .padEnd(2, '0');
  return `${whole}.${fraction}`;
}

/** Units are whole shares for a stock; a fund's units go to three decimals. */
const unitStep = (type: InstrumentType) => (type === 'equity' ? QUANTITY_SCALE : 1);

/**
 * The quantity change of a split or bonus on `date` (SPEC v0.13), for the units held before
 * that date (a split on the ex-date applies before that day's buys). A split `from → to` turns
 * every `from` units into `to` (1 → 5; a reverse split 5 → 1 lowers the quantity); a bonus
 * `from : to` gives `from` new units for every `to` held (1 : 1 doubles the holding). Fractions
 * are dropped (paid in cash by the company). The cost doesn't change.
 */
export function ratioAdjustment(
  trades: readonly TradeInput[],
  date: string,
  kind: 'split' | 'bonus',
  ratioFrom: number,
  ratioTo: number,
  type: InstrumentType,
): { held: number; quantity: number } {
  const held = positionFromTrades(trades.filter((t) => t.date < date)).quantity;
  if (held === 0) throw validationError(`Nothing was held before ${date}`, 'date');
  const step = BigInt(unitStep(type));
  const floorTo = (n: bigint) => (n / step) * step;
  const after =
    kind === 'split'
      ? floorTo((BigInt(held) * BigInt(ratioTo)) / BigInt(ratioFrom))
      : BigInt(held) + floorTo((BigInt(held) * BigInt(ratioFrom)) / BigInt(ratioTo));
  const quantity = Number(after) - held;
  if (!Number.isSafeInteger(quantity)) throw validationError('That ratio is too large', 'ratioTo');
  if (quantity === 0) throw validationError('That ratio changes nothing', 'ratioTo');
  return { held, quantity };
}

/** A split's or bonus's note starts with its ratio, e.g. "Split 1 → 5 · from the AGM". */
export function ratioNote(
  kind: 'split' | 'bonus',
  ratioFrom: number,
  ratioTo: number,
  note: string | null,
): string {
  const ratio =
    kind === 'split' ? `Split ${ratioFrom} → ${ratioTo}` : `Bonus ${ratioFrom} : ${ratioTo}`;
  return note ? `${ratio} · ${note}` : ratio;
}

/** The ratio and the owner's note back from a split's or bonus's note (null if it has none). */
export function parseRatioNote(
  notes: string | null,
): { ratioFrom: number; ratioTo: number; note: string } | null {
  const m = /^(?:Split (\d+) → (\d+)|Bonus (\d+) : (\d+))(?: · (.*))?$/s.exec(notes ?? '');
  if (!m) return null;
  return {
    ratioFrom: Number(m[1] ?? m[3]),
    ratioTo: Number(m[2] ?? m[4]),
    note: m[5] ?? '',
  };
}

/** A trade without a transaction, as stored. */
export interface ManualTradeRow {
  kind: 'opening' | 'adjustment';
  adjustmentKind: 'split' | 'bonus' | 'correction' | 'demerger' | null;
  quantity: number;
  price: number | null;
  amount: number;
  notes: string | null;
}

/**
 * The row for a trade entered without a transaction. `others` are the folio's other counted
 * trades (for a split or bonus, which applies to the units held). Throws a validation error.
 */
export function manualTradeRow(
  input: ManualTradeInput,
  others: readonly TradeInput[],
  instrument: { type: InstrumentType; currency: string },
): ManualTradeRow {
  const notes = input.notes ?? null;
  switch (input.kind) {
    case 'opening':
      return {
        kind: 'opening',
        adjustmentKind: null,
        quantity: input.quantity,
        price: input.price,
        amount: quantityValue(input.quantity, input.price, instrument.currency),
        notes,
      };
    case 'split':
    case 'bonus': {
      const { quantity } = ratioAdjustment(
        others,
        input.date,
        input.kind,
        input.ratioFrom,
        input.ratioTo,
        instrument.type,
      );
      return {
        kind: 'adjustment',
        adjustmentKind: input.kind,
        quantity,
        price: null,
        amount: 0,
        notes: ratioNote(input.kind, input.ratioFrom, input.ratioTo, notes),
      };
    }
    case 'correction':
      if (input.quantity === 0 && input.amount === 0) {
        throw validationError('Change the quantity, the cost or both', 'quantity');
      }
      return {
        kind: 'adjustment',
        adjustmentKind: input.demerger ? 'demerger' : 'correction',
        quantity: input.quantity,
        price: null,
        amount: input.amount,
        notes,
      };
    case 'set': {
      const change = holdingChange(others, input.date, input.quantity, input.cost);
      const target = `Set to ${formatQuantity(input.quantity)}, cost ${toDecimalString(input.cost, instrument.currency)}`;
      return {
        kind: 'adjustment',
        adjustmentKind: 'correction',
        ...change,
        price: null,
        notes: notes ? `${target} · ${notes}` : target,
      };
    }
  }
}

/**
 * The change of quantity and cost that brings a folio to `quantity` and `cost` on `date`, from
 * its trades up to that date (SPEC v0.14, Phase 8.6). Throws when nothing would change, or when
 * nothing held would keep a cost.
 */
export function holdingChange(
  trades: readonly TradeInput[],
  date: string,
  quantity: number,
  cost: number,
): { quantity: number; amount: number } {
  if (quantity === 0 && cost !== 0) {
    throw validationError('With nothing held, the cost must be 0', 'cost');
  }
  const held = positionFromTrades(trades.filter((t) => t.date <= date));
  const change = { quantity: quantity - held.quantity, amount: cost - held.cost };
  if (change.quantity === 0 && change.amount === 0) {
    throw validationError(`The holding already has this quantity and cost on ${date}`, 'quantity');
  }
  return change;
}

/**
 * The first locked month whose booked profit (SPEC §6.6) differs between a folio's trades
 * `before` and `after` a change, or null. `lockedMonths` are the months locked after a close in
 * the app (`YYYY-MM`); imported months keep the sheet's figures and aren't passed in.
 */
export function bookedProfitAffected(
  before: readonly TradeInput[],
  after: readonly TradeInput[],
  lockedMonths: readonly string[],
): string | null {
  for (const month of [...lockedMonths].sort()) {
    const from = `${month}-01`;
    const to = lastDayOfMonth(month);
    if (realizedBetween(before, from, to) !== realizedBetween(after, from, to)) return month;
  }
  return null;
}

/** Instrument rules beyond the schema: identifiers and sectors by type. */
export function validateInstrument(draft: {
  type: InstrumentType;
  symbol: string | null;
  amfiCode: string | null;
  sector: string | null;
}): void {
  if (draft.type === 'equity') {
    if (!draft.symbol) throw validationError('Enter the NSE symbol', 'symbol');
    if (!draft.sector || !(EQUITY_SECTORS as readonly string[]).includes(draft.sector)) {
      throw validationError('Choose a sector', 'sector');
    }
  } else {
    if (!draft.amfiCode) throw validationError('Enter the AMFI scheme code', 'amfiCode');
    if (!draft.sector) throw validationError('Enter the fund category', 'sector');
  }
}

// ── API responses (Phase 7.7) ───────────────────────────────────────────────────────────────────

/** An instrument's current price: the last known one (SPEC v0.17). */
export interface PriceView {
  date: string;
  /** × 10⁴ */
  price: number;
  source: PriceSource;
}

/** What the portfolio list shows beyond the calculated holding. */
export interface HoldingMeta {
  symbol: string | null;
  amfiCode: string | null;
  archived: boolean;
  priceDate: string | null;
  priceSource: PriceSource | null;
  /** Dividends received (confirmed income linked to it), in the base currency. */
  dividends: number;
}

/** `GET /api/portfolio`. */
export interface PortfolioView extends Omit<Portfolio, 'holdings'> {
  holdings: (Holding & HoldingMeta)[];
}

/** Where a trade came from: the import, an investment or redemption, or the portfolio screen. */
export type TradeSource = 'imported' | 'transaction' | 'manual';

export interface TradeView {
  id: string;
  folioId: string;
  date: string;
  kind: TradeKind;
  adjustmentKind: AdjustmentKind | null;
  quantity: number | null;
  price: number | null;
  amount: number;
  charges: number | null;
  notes: string | null;
  source: TradeSource;
  transactionId: string | null;
  transactionStatus: TxnStatus | null;
  /** Counts in the holding: imported or manual, or its transaction is confirmed. */
  counted: boolean;
}

export interface DividendView {
  id: string;
  date: string;
  amount: number;
  currency: string;
  accountName: string;
  status: TxnStatus;
}

/** `GET /api/instruments/:id`. */
export interface InstrumentDetail {
  instrument: {
    id: string;
    type: InstrumentType;
    name: string;
    symbol: string | null;
    amfiCode: string | null;
    isin: string | null;
    sector: string | null;
    currency: string;
    notes: string | null;
    archivedAt: string | null;
    imported: boolean;
  };
  /** Combined over its folios; `folios` carry each folio's own figures. */
  holding: Holding;
  folioNumbers: Record<string, string | null>;
  price: PriceView | null;
  trades: TradeView[];
  dividends: DividendView[];
  /** Confirmed dividends, in the instrument's currency. */
  dividendsTotal: number;
  /**
   * Its stored month-end prices (SPEC v0.42), the last `MONTH_END_PRICES_SHOWN` months that have
   * one, oldest first. Months imported from the sheet have none.
   */
  monthEndPrices: MonthEndPriceView[];
  /** The portfolio's reference month-end ("since 30 Nov"); null without one (SPEC v0.42). */
  monthEnd: MonthEndRef | null;
  /** The periods of `holding.realizedFy`/`realizedYtd` ("FY 2026–27", "2026"). */
  periods: PortfolioPeriods | null;
}

/** How many stored month-end prices an instrument's page shows. */
export const MONTH_END_PRICES_SHOWN = 24;

/** A stored month-end price (`month_prices`). */
export interface MonthEndPriceView {
  /** `YYYY-MM` */
  month: string;
  /** × 10⁴ */
  price: number;
  /** The date the price is for; null when the owner entered it. */
  priceDate: string | null;
  source: 'fetched' | 'latest' | 'owner';
}
