import { formatMoney, type FormatMoneyOptions } from '@mm/core';
import { useCallback } from 'react';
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
