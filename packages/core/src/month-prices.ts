/**
 * Month-end prices (SPEC §6.4, v0.17/v0.21; PLAN 8.7c): the instruments held at a month's end,
 * each valued at its month-end price (pending fund units at cost), for the tally's Asset Value.
 */
import { z } from 'zod';
import { addMonths, lastDayOfMonth, monthOf } from './dates';
import {
  quantityValue,
  type InstrumentType,
  type MonthEndRef,
  type PriceFallback,
} from './investments';
import { IdSchema } from './schemas';

/**
 * Where a month-end price came from; `current` = the current price, for a month not ended. For a
 * month not ended, a held instrument without a current price counts at the Investments page's
 * estimate (v0.42): `month_end` = its latest stored month-end price, `cost` = at cost (no price).
 */
export type MonthPriceSource = 'fetched' | 'latest' | 'owner' | 'current' | 'month_end' | 'cost';

/** An instrument held at a month's end, with its month-end price. */
export interface MonthHolding {
  instrumentId: string;
  name: string;
  type: InstrumentType;
  /** Units held at the month's end (× 1000). */
  quantity: number;
  /** Pending fund buys, at cost (minor units): valued at cost, no price needed. */
  pendingCost: number;
  /** × 10⁴; null when there is none yet. */
  price: number | null;
  priceDate: string | null;
  source: MonthPriceSource | null;
  /** Units × price + pending cost; null when units are held without a price. */
  value: number | null;
}

/** A holding's value at its month-end price (null when units are held without one). */
export function monthHoldingValue(
  h: Pick<MonthHolding, 'quantity' | 'pendingCost' | 'price'>,
  currency: string,
): number | null {
  if (h.quantity === 0) return h.pendingCost;
  if (h.price === null) return null;
  return quantityValue(h.quantity, h.price, currency) + h.pendingCost;
}

/** The holdings' total value, and the names of those still without a price (counted as 0). */
export function valueMonthHoldings(holdings: readonly MonthHolding[]): {
  value: number;
  missingPrices: string[];
} {
  let value = 0;
  const missingPrices: string[] = [];
  for (const h of holdings) {
    if (h.value === null) missingPrices.push(h.name);
    else value += h.value;
  }
  return { value, missingPrices };
}

/**
 * `POST /api/months/:month/prices/fetch?type=&skip=`: one type per request, like Update prices.
 * `skip` = how many of the type the earlier calls failed to price (they stay missing, first in
 * the list), so each call moves on to the next ones.
 */
export const MonthPriceFetchQuerySchema = z.object({
  type: z.enum(['equity', 'mf']),
  skip: z.coerce.number().int().min(0).max(10_000).default(0),
});

/** What one month-end price fetch did. */
export interface MonthPriceFetch {
  /** Prices found for the month's last days. */
  fetched: number;
  /** Prices taken from the current price instead (the source had none). */
  latest: number;
  /** Instruments still without a price after this batch: the owner enters them. */
  failed: string[];
  /** Instruments of this type still missing and not tried yet: call again with a larger `skip`. */
  remaining: number;
}

/** `PUT /api/months/:month/prices`: the owner's month-end prices (× 10⁴). */
export const MonthPricesSchema = z.object({
  prices: z
    .array(
      z.object({
        instrumentId: IdSchema,
        price: z.int().positive({ message: 'Enter a price above 0' }),
      }),
    )
    .min(1)
    .max(500),
});
export type MonthPricesInput = z.input<typeof MonthPricesSchema>;

/**
 * The month-end "since month-end" is measured from (SPEC v0.42): the last ended month when any
 * month-end price is stored for it, else the month before it, else none. `today` is India's date.
 */
export function referenceMonthEnd(
  today: string,
  hasStoredPrices: (month: string) => boolean,
): MonthEndRef | null {
  const last = addMonths(monthOf(today), -1);
  for (const month of [last, addMonths(last, -1)]) {
    if (hasStoredPrices(month)) return { month, date: lastDayOfMonth(month) };
  }
  return null;
}

/**
 * An instrument's price at the reference month-end: its stored month-end price, else its current
 * price when that is dated on or before the month-end (nothing moved it since), else null.
 */
export function priceAtMonthEnd(
  stored: number | null | undefined,
  current: { price: number; date: string } | null | undefined,
  monthEndDate: string,
): number | null {
  if (stored != null) return stored;
  return current && current.date <= monthEndDate ? current.price : null;
}

/** A stored month-end price as the fallback for a missing current price (its date, else the month's last day). */
export function monthEndFallback(row: {
  month: string;
  price: number;
  priceDate: string | null;
}): PriceFallback {
  return { price: row.price, date: row.priceDate ?? lastDayOfMonth(row.month), month: row.month };
}
