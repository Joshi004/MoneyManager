import { minorUnits } from '@mm/core';

/** Longer than this, an amount steps down one size so it stays on one line (`Money`). */
export const MONEY_LONG = 12;

/** Whether a formatted amount is long enough to show one size smaller. */
export function isLongMoney(text: string): boolean {
  return text.length > MONEY_LONG;
}

/**
 * Whether an amount shows as 0 in whole units (under half a unit: ₹0.40 → "₹0"). Such an amount
 * gets no sign and a day header no total, never "−₹0" (U16, decision 8).
 */
export function wholeIsZero(minor: number, currency: string): boolean {
  return Math.abs(minor) * 2 < 10 ** minorUnits(currency);
}

export interface PercentOptions {
  /** 0: "34 %" (rows and summaries); 1: "34.5 %" where a decimal matters. Default 0. */
  decimals?: 0 | 1;
  /** Drop a trailing ".0" ("31 %" rather than "31.0 %"). */
  trim?: boolean;
  /** "+" before a positive value (negatives always carry "-"). */
  signed?: boolean;
}

/**
 * A share or change in basis points as text, the one percent format (U1's number policy, U16
 * decision 9): 3,450 → "34 %" or "34.5 %", a space before "%". A positive value that rounds to
 * nothing reads "<1 %" ("<0.1 %" with a decimal), so a sliver never shows as 0.
 */
export function percentText(bp: number, options: PercentOptions = {}): string {
  const { decimals = 0, trim = false, signed = false } = options;
  let text = (Math.abs(bp) / 100).toFixed(decimals);
  if (trim) text = text.replace(/\.0$/, '');
  if (Number(text) === 0) return bp > 0 ? (decimals ? '<0.1 %' : '<1 %') : `${text} %`;
  return `${bp < 0 ? '-' : signed ? '+' : ''}${text} %`;
}
