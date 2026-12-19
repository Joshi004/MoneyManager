/**
 * The stock check against Zerodha Kite (SPEC §6.6 "Stock check against Kite", v0.19: Kite is the
 * source of truth for quantities and costs). Pure functions: reading Kite's holdings answer, and
 * comparing it with the app's Zerodha folios. The API calls Kite and loads the app's trades.
 */
import { z } from 'zod';
import { divRound } from './fx';
import { formatQuantity } from './investment-transactions';
import {
  QUANTITY_SCALE,
  averagePrice,
  positionFromTrades,
  type InstrumentType,
  type TradeInput,
} from './investments';
import { minorUnits, toDecimalString } from './money';
import { formatPrice } from './portfolio-edit';
import { decimalToPrice } from './prices';
import { DateSchema } from './schemas';

/** One Zerodha holding, as the check page and the comparison use it. */
export const KiteHoldingSchema = z.object({
  symbol: z.string().min(1).max(40),
  isin: z.string().max(20).nullable(),
  exchange: z.string().max(10),
  /** `quantity` + `t1_quantity` (bought, not yet delivered), × 1000. */
  quantity: z.int().nonnegative(),
  /** That quantity × Kite's average price, minor units. */
  cost: z.int().nonnegative(),
  /** Kite's last price (`PRICE_SCALE`), when it gave one. */
  lastPrice: z.int().positive().nullable(),
});
export type KiteHolding = z.infer<typeof KiteHoldingSchema>;

/** What the callback hands to the check page (in the URL fragment) and the page sends back. */
export const KiteCheckSchema = z.object({
  /** The day of the check in India: Match Kite dates its corrections on it. */
  date: DateSchema,
  holdings: z.array(KiteHoldingSchema).max(1000),
  /** How many current prices Kite's last prices changed. */
  pricesUpdated: z.int().nonnegative(),
});
export type KiteCheck = z.infer<typeof KiteCheckSchema>;

/**
 * The date a Kite last price is for: today in India (UTC+5:30), or the Friday before on a
 * weekend, when the last price is Friday's. Exchange holidays aren't known, so a holiday's price
 * is dated that day; it is still the latest one.
 */
export function kitePriceDate(now: Date): string {
  const india = new Date(now.getTime() + INDIA_OFFSET_MS);
  const day = india.getUTCDay();
  const back = day === 6 ? 1 : day === 0 ? 2 : 0;
  return new Date(india.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

const INDIA_OFFSET_MS = 330 * 60_000;

/** Today in India: the date of a check's Match Kite corrections, weekend or not. */
export function indiaToday(now: Date): string {
  return new Date(now.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** A number as a plain decimal string (JSON numbers can print as 1e-7). */
function plainDecimal(n: number): string {
  const s = String(n);
  return /e/i.test(s) ? n.toFixed(12) : s;
}

/**
 * `shares` × Kite's average price, in minor units, rounded half up. The average is a JSON number
 * with up to six decimals; it is read as its decimal text, so no float arithmetic touches money.
 */
export function kiteCost(shares: number, averagePrice: number, currency: string): number {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(plainDecimal(averagePrice));
  if (!match || !Number.isInteger(shares) || shares < 0) return 0;
  const fraction = match[2] ?? '';
  const scaled = BigInt(`${match[1]}${fraction}`);
  const minor = 10n ** BigInt(minorUnits(currency));
  const value = divRound(BigInt(shares) * scaled * minor, 10n ** BigInt(fraction.length));
  return Number(value);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) ? v : 0);

/**
 * Kite's `GET /portfolio/holdings` rows → holdings. The quantity is `quantity` + `t1_quantity`
 * (owner, 2026-12-19). Rows without a symbol are skipped; Kite's holdings are in rupees.
 */
export function parseKiteHoldings(rows: readonly unknown[]): KiteHolding[] {
  const out: KiteHolding[] = [];
  for (const row of rows) {
    if (!isRecord(row) || typeof row.tradingsymbol !== 'string' || !row.tradingsymbol) continue;
    const shares = Math.max(0, whole(row.quantity) + whole(row.t1_quantity));
    const average = typeof row.average_price === 'number' ? row.average_price : 0;
    const last =
      typeof row.last_price === 'number' && row.last_price > 0
        ? decimalToPrice(plainDecimal(row.last_price))
        : null;
    out.push({
      symbol: row.tradingsymbol.toUpperCase(),
      isin: typeof row.isin === 'string' && row.isin ? row.isin : null,
      exchange: typeof row.exchange === 'string' ? row.exchange : '',
      quantity: shares * QUANTITY_SCALE,
      cost: average > 0 ? kiteCost(shares, average, 'INR') : 0,
      lastPrice: last,
    });
  }
  return out;
}

/** The app's side: an instrument with its folios and counted trades. */
export interface KiteAppInstrument {
  instrumentId: string;
  type: InstrumentType;
  name: string;
  symbol: string | null;
  isin: string | null;
  archived: boolean;
  folios: { folioId: string; platform: string; trades: readonly TradeInput[] }[];
}

/**
 * - `match`: same quantity and cost (within one minor unit: Kite's average has six decimals);
 * - `differs`: a plain difference (a missed or mistyped buy): Match Kite sets the folio to Kite's
 *   figures;
 * - `explained`: a demerged stock with Kite's quantity; its cost differs by design (SPEC v0.19);
 * - `agent`: a condition the app can't resolve, for an agent session (`/kite-fix`, SPEC v0.20).
 */
export type KiteCheckStatus = 'match' | 'differs' | 'explained' | 'agent';

/** What an agent session has to look at (SPEC v0.20). */
export type KiteCondition =
  | 'kite_only' // in Kite, not in the app: a demerger, IPO allotment or transfer in
  | 'app_only' // in the app, not in Kite: sold outside the app, merged, delisted, transferred
  | 'quantity_only' // the quantity changed, the cost didn't: a split or bonus
  | 'demerger_quantity' // a demerged stock whose quantity differs
  | 'sell' // a difference on a stock with a sell (SPEC Q12)
  | 'folios' // several Zerodha folios
  | 'platform'; // no Zerodha folio

export interface KiteCheckRow {
  symbol: string;
  name: string | null;
  instrumentId: string | null;
  /** The Zerodha folio Match Kite sets (null when there isn't exactly one). */
  folioId: string | null;
  isin: string | null;
  /** Kite's exchange (null for a stock Kite doesn't hold). */
  exchange: string | null;
  status: KiteCheckStatus;
  /** Set when `status` is `agent`. */
  condition: KiteCondition | null;
  kite: { quantity: number; cost: number } | null;
  app: { quantity: number; cost: number } | null;
}

const ZERODHA = /zerodha/i;
const STATUS_ORDER: Record<KiteCheckStatus, number> = {
  differs: 0,
  agent: 1,
  explained: 2,
  match: 3,
};

/** A split or bonus leaves the cost as it was: within ₹1 or 0.1%, as Kite's average is rounded. */
const sameCostAfterAction = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(100, Math.round(Math.abs(a) / 1000));

/**
 * Compares Kite's holdings with the app's Zerodha folios of stocks that aren't archived, by
 * symbol and then ISIN. Plain differences first, then what needs an agent, explained rows and
 * matches.
 */
export function compareWithKite(
  kite: readonly KiteHolding[],
  instruments: readonly KiteAppInstrument[],
): KiteCheckRow[] {
  const stocks = instruments.filter((i) => i.type === 'equity' && !i.archived);
  const bySymbol = new Map(stocks.filter((i) => i.symbol).map((i) => [i.symbol!.toUpperCase(), i]));
  const byIsin = new Map(stocks.filter((i) => i.isin).map((i) => [i.isin!, i]));
  const seen = new Set<string>();
  const rows: KiteCheckRow[] = [];

  const appSide = (i: KiteAppInstrument) => {
    const folios = i.folios.filter((f) => ZERODHA.test(f.platform));
    const trades = folios.flatMap((f) => f.trades);
    const positions = folios.map((f) => positionFromTrades(f.trades));
    return {
      folioId: folios.length === 1 ? folios[0]!.folioId : null,
      folios: folios.length,
      quantity: positions.reduce((s, p) => s + p.quantity, 0),
      cost: positions.reduce((s, p) => s + p.cost, 0),
      demerger: trades.some((t) => t.adjustmentKind === 'demerger'),
      sell: trades.some((t) => t.kind === 'sell'),
    };
  };

  for (const k of kite) {
    const inst = bySymbol.get(k.symbol) ?? (k.isin ? byIsin.get(k.isin) : undefined);
    const kiteSide = { quantity: k.quantity, cost: k.cost };
    if (!inst) {
      rows.push({
        symbol: k.symbol,
        name: null,
        instrumentId: null,
        folioId: null,
        isin: k.isin,
        exchange: k.exchange || null,
        status: 'agent',
        condition: 'kite_only',
        kite: kiteSide,
        app: null,
      });
      continue;
    }
    seen.add(inst.instrumentId);
    const a = appSide(inst);
    const sameQuantity = a.quantity === k.quantity;
    let status: KiteCheckStatus = 'match';
    let condition: KiteCondition | null = null;
    if (!sameQuantity || Math.abs(a.cost - k.cost) > 1) {
      if (a.folios > 1) condition = 'folios';
      else if (a.folios === 0) condition = 'platform';
      else if (a.demerger) condition = sameQuantity ? null : 'demerger_quantity';
      else if (a.sell) condition = 'sell';
      else if (!sameQuantity && sameCostAfterAction(a.cost, k.cost)) condition = 'quantity_only';
      status = condition ? 'agent' : a.demerger ? 'explained' : 'differs';
    }
    rows.push({
      symbol: inst.symbol ?? k.symbol,
      name: inst.name,
      instrumentId: inst.instrumentId,
      folioId: a.folioId,
      isin: k.isin ?? inst.isin,
      exchange: k.exchange || null,
      status,
      condition,
      kite: kiteSide,
      app: { quantity: a.quantity, cost: a.cost },
    });
  }

  for (const inst of stocks) {
    if (seen.has(inst.instrumentId)) continue;
    const a = appSide(inst);
    if (a.quantity === 0) continue;
    rows.push({
      symbol: inst.symbol ?? inst.name,
      name: inst.name,
      instrumentId: inst.instrumentId,
      folioId: a.folioId,
      isin: inst.isin,
      exchange: null,
      status: 'agent',
      condition: 'app_only',
      kite: null,
      app: { quantity: a.quantity, cost: a.cost },
    });
  }

  return rows.sort(
    (x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || x.symbol.localeCompare(y.symbol),
  );
}

/** `12000` and `24000` → "×2"; `3000` and `4000` → "×1.333". */
function ratio(from: number, to: number): string {
  return from > 0 ? `×${Number((to / from).toFixed(3))}` : '';
}

/** The condition of a row, in words, as the check page and the agent text show it. */
export function kiteConditionText(row: KiteCheckRow): string {
  const from = formatQuantity(row.app?.quantity ?? 0);
  const to = formatQuantity(row.kite?.quantity ?? 0);
  switch (row.condition) {
    case 'kite_only':
      return 'In Kite, not in the app: new in the Zerodha account. Likely a demerger, an IPO allotment or a transfer in.';
    case 'app_only':
      return 'In the app, not in Kite: gone from the Zerodha account. Sold outside the app, merged, delisted or transferred out.';
    case 'quantity_only':
      return `Quantity ${from} → ${to} (${ratio(row.app?.quantity ?? 0, row.kite?.quantity ?? 0)}) with the cost unchanged. Likely a split or a bonus.`;
    case 'demerger_quantity':
      return `A demerged stock (the app keeps the company's cost split) whose quantity differs: ${from} in the app, ${to} in Kite.`;
    case 'sell':
      return "Differs on a stock with a sell: Zerodha's average is first-in-first-out, the app's is the weighted average (SPEC Q12).";
    case 'folios':
      return 'More than one Zerodha folio in the app.';
    case 'platform':
      return 'No Zerodha folio in the app: the stock is held on another platform there.';
    case null:
      return row.status === 'explained'
        ? "Demerged: the app keeps the company's published cost split; Kite keeps the full cost."
        : '';
  }
}

function sideText(label: string, side: KiteCheckRow['kite']): string {
  if (!side) return `${label}: none`;
  const average = averagePrice(side.cost, side.quantity, 'INR');
  const avg = average === null ? '' : ` (avg ₹${formatPrice(average)})`;
  return `${label}: ${formatQuantity(side.quantity)} shares, cost ₹${toDecimalString(side.cost, 'INR')}${avg}`;
}

/**
 * Copy for the agent (SPEC v0.20): the check's date and every row that needs an agent session,
 * with its identifiers, both sides' figures and the condition, as plain text for `/kite-fix`.
 */
export function kiteAgentReport(date: string, rows: readonly KiteCheckRow[]): string {
  const items = rows.filter((r) => r.status === 'agent');
  const lines = [
    `Kite check of ${date}: ${items.length} ${items.length === 1 ? 'item needs' : 'items need'} an agent session (/kite-fix).`,
  ];
  items.forEach((r, n) => {
    const ids = [r.exchange, r.isin, r.instrumentId ? `instrument ${r.instrumentId}` : null]
      .filter(Boolean)
      .join(' · ');
    lines.push(
      '',
      `${n + 1}. ${r.symbol}${r.name ? ` (${r.name})` : ''}${ids ? ` [${ids}]` : ''}`,
      `   ${sideText('Kite', r.kite)}`,
      `   ${sideText('App', r.app)}`,
      `   ${kiteConditionText(r)}`,
    );
  });
  return lines.join('\n');
}
