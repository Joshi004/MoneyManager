/** Longer than this, an amount steps down one size so it stays on one line (`Money`). */
export const MONEY_LONG = 12;

/** Whether a formatted amount is long enough to show one size smaller. */
export function isLongMoney(text: string): boolean {
  return text.length > MONEY_LONG;
}
