/**
 * Month close as a checklist (SPEC §6.4 v0.45, UX_PLAN U14); the review of a locked month is in
 * `month-review.ts`.
 *
 * - `closeProgress`: what is done and what is left in each section of the checklist, and whether
 *   the checklist allows Lock (the server's rule plus "no gap left open").
 * - `marketGainWithPrices`: the month's market gain while month-end prices are being typed.
 *
 * Pure functions; amounts are minor units of the base currency unless a field says otherwise.
 */
import { monthHoldingValue, type MonthHolding } from './month-prices';
import { foreignCurrencies, type LiveMonthDetail, type MonthTally } from './tally';

// ── The checklist ───────────────────────────────────────────────────────────────────────────

/** A balance row: no actual balance yet, an actual equal to the expected one, or a difference. */
export type BalanceState = 'missing' | 'matched' | 'gap';

export type CloseSection = 'balances' | 'rates' | 'prices' | 'gaps';

export const CLOSE_SECTIONS: readonly CloseSection[] = ['balances', 'rates', 'prices', 'gaps'];

export interface CloseProgress {
  balances: { done: number; total: number; rows: { accountId: string; state: BalanceState }[] };
  /** Foreign currencies of the month's accounts; done = a month-end rate (and opening) is in. */
  rates: { done: number; total: number; missing: string[] };
  /** Instruments held at the month's end; `missing` = names without a month-end price. */
  prices: { done: number; total: number; missing: string[] };
  /** Accounts with an actual balance that differs from the expected one. */
  gaps: { open: number; accountIds: string[] };
  /** Foreign transactions in the month without a base amount. */
  unconverted: number;
  /** Missing balances + rates + prices + open gaps + 1 when some transactions lack a base amount. */
  remaining: number;
  /** The checklist's Lock: the server's rule (`canLock`) and no gap left open (SPEC v0.45). */
  canLock: boolean;
}

export type CloseProgressDetail = Pick<
  LiveMonthDetail,
  'status' | 'ended' | 'canLock' | 'tally' | 'rates' | 'holdings'
>;

/** What is done and left in each section of a month's checklist (SPEC §6.4 v0.45). */
export function closeProgress(detail: CloseProgressDetail): CloseProgress {
  const { tally } = detail;
  // The same rows the server asks balances for (`missingSnapshots`), plus any already entered.
  const rows = tally.accounts
    .filter((r) => r.openAtMonthEnd || r.actual !== null)
    .map((r) => {
      const state: BalanceState =
        r.actual === null ? 'missing' : r.unaccounted === 0 ? 'matched' : 'gap';
      return { accountId: r.accountId, state };
    });
  const balancesDone = rows.filter((r) => r.state !== 'missing').length;

  const currencies = foreignCurrencies(tally);
  const missingRates = new Set(tally.missingRates);
  const rateMissing = currencies.filter(
    (c) =>
      missingRates.has(c) ||
      (detail.rates.find((r) => r.currency === c)?.closingRate ?? null) === null,
  );

  const held = detail.holdings.filter((h) => h.quantity > 0);
  const priceMissing = held.filter((h) => h.price === null).map((h) => h.name);

  const gapIds = rows.filter((r) => r.state === 'gap').map((r) => r.accountId);
  const unconverted = tally.unconvertedCount;
  const remaining =
    rows.length -
    balancesDone +
    rateMissing.length +
    priceMissing.length +
    gapIds.length +
    (unconverted > 0 ? 1 : 0);

  return {
    balances: { done: balancesDone, total: rows.length, rows },
    rates: {
      done: currencies.length - rateMissing.length,
      total: currencies.length,
      missing: rateMissing,
    },
    prices: { done: held.length - priceMissing.length, total: held.length, missing: priceMissing },
    gaps: { open: gapIds.length, accountIds: gapIds },
    unconverted,
    remaining,
    canLock: detail.status === 'open' && detail.ended && detail.canLock && gapIds.length === 0,
  };
}

/**
 * The month's market gain with the prices being typed (instrument id → price × 10⁴): the stored
 * market gain plus, for each edited holding, its value at the typed price − its current value
 * (a holding without a value counts 0). Base-currency holdings, as the tally values them.
 */
export function marketGainWithPrices(
  tally: Pick<MonthTally, 'legacy'>,
  holdings: readonly MonthHolding[],
  edits: Readonly<Record<string, number>>,
  currency: string,
): number {
  let gain = tally.legacy.marketGain;
  for (const h of holdings) {
    const price = edits[h.instrumentId];
    if (price === undefined) continue;
    const typed = monthHoldingValue({ ...h, price }, currency) ?? 0;
    gain += typed - (h.value ?? 0);
  }
  return gain;
}
