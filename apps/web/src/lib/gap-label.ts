import type { TallyAccountRow } from '@mm/core';
import { useMoney } from '@/lib/format';

/** "₹500 unaccounted" or "₹300 more than expected", in the account's currency. */
export function useGapLabel() {
  const money = useMoney();
  return (row: Pick<TallyAccountRow, 'unaccounted' | 'currency'>) => {
    const gap = row.unaccounted;
    if (gap === null) return 'No actual balance yet';
    if (gap === 0) return 'Matches';
    return gap > 0
      ? `${money(gap, row.currency)} unaccounted`
      : `${money(-gap, row.currency)} more than expected`;
  };
}
