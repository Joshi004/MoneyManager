/**
 * Investments and redemptions as transactions (SPEC §6.6 "Recording a buy or a sell", v0.12):
 * the trade each one creates, the oversell guard, booked profit in a period, and quantities as
 * text. Pure functions; the API writes the rows.
 */
import { averagePrice, positionFromTrades, QUANTITY_SCALE, type TradeInput } from './investments';
import type { TxnType } from './schemas';

/** The trade an investment (a buy) or a redemption (a sell) stores. */
export interface TransactionTrade {
  kind: 'buy' | 'sell';
  /** Units × 1000; null for a mutual-fund buy whose units are pending. */
  quantity: number | null;
  /** Per unit × 10⁴, derived from the amount; null while the units are pending. */
  price: number | null;
  /** A buy's cost (amount − charges) or a sell's proceeds (amount + charges). */
  amount: number;
  charges: number | null;
}

export function isTradeType(type: TxnType): type is 'investment' | 'redemption' {
  return type === 'investment' || type === 'redemption';
}

/**
 * The trade for an investment or redemption; null for other types. The transaction's amount is
 * the cash that moved, so charges come out of a buy's cost and are added back to a sell's proceeds.
 */
export function tradeForTransaction(
  t: { type: TxnType; amount: number; quantity: number | null; charges: number | null },
  currency: string,
): TransactionTrade | null {
  if (!isTradeType(t.type)) return null;
  const charges = t.charges ?? 0;
  const amount = t.type === 'investment' ? t.amount - charges : t.amount + charges;
  const price = t.quantity === null ? null : averagePrice(amount, t.quantity, currency);
  return {
    kind: t.type === 'investment' ? 'buy' : 'sell',
    quantity: t.quantity,
    // The column needs a price above zero, or none.
    price: price !== null && price > 0 ? price : null,
    amount,
    charges: t.charges,
  };
}

const oversells = (trades: readonly TradeInput[]) =>
  positionFromTrades(trades).issues.filter(
    (i) => i.code === 'oversold' || i.code === 'negative_quantity',
  ).length;

/**
 * True when changing a folio's trades from `before` to `after` sells units that aren't held at
 * the time: a sell larger than the holding, or a buy edited or deleted that a later sell needs.
 * Problems already in `before` (e.g. in imported data) don't block an unrelated change.
 */
export function addsOversell(before: readonly TradeInput[], after: readonly TradeInput[]): boolean {
  return oversells(after) > oversells(before);
}

/** Units held in a folio at the end of `date` (pending units aren't counted). */
export function quantityHeld(trades: readonly TradeInput[], date: string): number {
  return positionFromTrades(trades.filter((t) => t.date <= date)).quantity;
}

/**
 * Realized P&L of the sells dated `from`..`to` (both included), by the average-cost method:
 * the realized total up to `to` minus the realized total before `from`.
 */
export function realizedBetween(trades: readonly TradeInput[], from: string, to: string): number {
  const upTo = positionFromTrades(trades.filter((t) => t.date <= to)).realizedPnl;
  const before = positionFromTrades(trades.filter((t) => t.date < from)).realizedPnl;
  return upTo - before;
}

const QUANTITY_DECIMALS = String(QUANTITY_SCALE).length - 1;

/** "12.5" → 12500. Up to three decimals; anything else is an error message. */
export function parseQuantity(
  text: string,
): { ok: true; quantity: number } | { ok: false; error: string } {
  const value = text.trim().replace(/,/g, '');
  if (value === '') return { ok: false, error: 'Enter a quantity' };
  const match = /^(\d*)(?:\.(\d*))?$/.exec(value);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) {
    return { ok: false, error: 'Enter a number, like 10 or 12.345' };
  }
  const fraction = match[2] ?? '';
  if (fraction.length > QUANTITY_DECIMALS) {
    return { ok: false, error: `At most ${QUANTITY_DECIMALS} decimals` };
  }
  const quantity = Number(
    `${match[1] || '0'}${fraction.padEnd(QUANTITY_DECIMALS, '0')}`.replace(/^0+(?=\d)/, ''),
  );
  if (!Number.isSafeInteger(quantity)) return { ok: false, error: 'That quantity is too large' };
  if (quantity <= 0) return { ok: false, error: 'Enter a quantity above zero' };
  return { ok: true, quantity };
}

/** 12500 → "12.5"; 10000 → "10". */
export function formatQuantity(quantity: number): string {
  const sign = quantity < 0 ? '-' : '';
  const abs = Math.abs(quantity);
  const whole = Math.floor(abs / QUANTITY_SCALE);
  const fraction = String(abs % QUANTITY_SCALE)
    .padStart(QUANTITY_DECIMALS, '0')
    .replace(/0+$/, '');
  return `${sign}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** `GET /api/instruments`: each instrument with its folios and what each folio holds now. */
export interface InstrumentWithFolios {
  id: string;
  type: 'equity' | 'mf';
  name: string;
  symbol: string | null;
  amfiCode: string | null;
  sector: string | null;
  currency: string;
  archivedAt: string | null;
  folios: FolioWithHolding[];
}

export interface FolioWithHolding {
  id: string;
  platform: string;
  folioNumber: string | null;
  status: 'active' | 'inactive';
  /** Units held now (× 1000), pending units not included. */
  quantity: number;
  /** Cost of the units held, and of the buys whose units are pending. */
  cost: number;
  pendingCost: number;
  pendingBuys: number;
}
