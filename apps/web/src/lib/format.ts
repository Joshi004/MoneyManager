import { PRICE_SCALE, QUANTITY_SCALE, formatMoney, type FormatMoneyOptions } from '@mm/core';
import { useCallback, useMemo } from 'react';
import { useSettings } from '@/data';

/** Money formatter that follows the digit-grouping setting. */
export function useMoney() {
  const { data } = useSettings();
  const grouping = data?.digitGrouping ?? 'international';
  return useCallback(
    (minor: number, currency: string, options: Omit<FormatMoneyOptions, 'grouping'> = {}) =>
      formatMoney(minor, currency, { grouping, ...options }),
    [grouping],
  );
}

/**
 * Prices (× 10⁴, two to four decimals: NAVs have four) and quantities (× 1000, up to three
 * decimals) for display, following the digit-grouping setting. Display only: the float division
 * here is never used in maths.
 */
export function useUnits() {
  const { data } = useSettings();
  const locale = data?.digitGrouping === 'indian' ? 'en-IN' : 'en-US';
  return useMemo(() => {
    const qty = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
    const prices = new Map<string, Intl.NumberFormat>();
    return {
      price: (price: number, currency: string) => {
        let f = prices.get(currency);
        if (!f) {
          f = new Intl.NumberFormat(locale, {
            style: 'currency',
            currency,
            currencyDisplay: 'narrowSymbol',
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
          });
          prices.set(currency, f);
        }
        return f.format(price / PRICE_SCALE);
      },
      quantity: (quantity: number) => qty.format(quantity / QUANTITY_SCALE),
    };
  }, [locale]);
}
