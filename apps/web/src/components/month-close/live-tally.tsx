import type { MonthTally } from '@mm/core';
import { LegacyCard, TallyCard } from '@/components/tally';
import { Disclosure } from '@/components/ui/disclosure';

/**
 * The month's tally as it stands (UX_PLAN U14.5): it follows every balance, price and gap saved.
 * The old sheet's figures fold away under it.
 */
export function LiveTally({ tally }: { tally: MonthTally }) {
  return (
    <div className="space-y-3">
      <TallyCard tally={tally} />
      <Disclosure
        className="pointer-fine:border"
        title="Sheet figures"
        summary="Total Cash, Total Reduction, Deficit, Asset Value"
      >
        <LegacyCard tally={tally} />
      </Disclosure>
    </div>
  );
}
