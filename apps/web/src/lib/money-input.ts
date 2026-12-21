import { formatMoney, parseAmount, type DigitGrouping } from '@mm/core';

/**
 * What a money field shows when it loses focus: the amount with digit grouping ("1,23,456.50"),
 * or the text unchanged when it isn't a valid amount (the form's validation explains why).
 * Integer minor units throughout (R13); nothing is rounded.
 */
export function groupAmountInput(
  text: string,
  currency: string,
  grouping: DigitGrouping,
  allowNegative = false,
): string {
  if (text.trim() === '') return '';
  const parsed = parseAmount(text, currency, { allowNegative, allowZero: true });
  if (!parsed.ok) return text;
  return formatMoney(parsed.minor, currency, {
    grouping,
    symbol: false,
    alwaysShowDecimals: /\.\d/.test(text),
  });
}

/** What a money field shows while it's being edited: the digits without grouping. */
export function ungroupAmountInput(text: string): string {
  return text.replace(/[,\s\u00a0\u202f_]/g, '');
}
