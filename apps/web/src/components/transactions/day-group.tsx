import type { LedgerTotals } from '@mm/core';
import { useId, type ReactNode } from 'react';
import { Card } from '@/components/ui/misc';
import { dayLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { dayTotal, type ListMeasure } from '@/lib/transactions-list';
import { cn } from '@/lib/utils';

const TOTAL_PREFIX = { spent: 'spent', refund: 'refunded', income: 'income' } as const;

/**
 * One day of the list (UX_PLAN U9.2): a sticky header with the day and its net spending (or its
 * income for a list of income), then the day's rows in an inset card. The header stays outside
 * the card (sticky fails inside an `overflow` ancestor) and is opaque; on the phone it sticks
 * under the fixed bar.
 */
export function DayGroup({
  date,
  totals,
  measure,
  baseCurrency,
  phone,
  children,
}: {
  date: string;
  totals: LedgerTotals;
  measure: ListMeasure;
  baseCurrency: string;
  phone: boolean;
  children: ReactNode;
}) {
  const money = useMoney();
  const id = useId();
  const total = dayTotal(totals, measure, baseCurrency);
  return (
    <section aria-labelledby={id}>
      <div
        data-testid="day-header"
        data-date={date}
        className={cn(
          'sticky z-10 flex items-baseline justify-between gap-3 bg-background px-3 pt-2 pb-1.5',
          phone ? 'top-[calc(env(safe-area-inset-top)+3rem)]' : 'top-0',
        )}
      >
        <h2 id={id} className="text-footnote font-semibold text-muted-foreground uppercase">
          {dayLabel(date)}
        </h2>
        {total ? (
          <span
            data-testid="day-total"
            className={cn(
              'text-footnote font-semibold whitespace-nowrap tabular-nums',
              total.tone === 'spent' ? 'text-muted-foreground' : 'text-income-strong',
            )}
          >
            <span className="sr-only">{TOTAL_PREFIX[total.tone]} </span>
            {total.tone === 'spent' ? '−' : '+'}
            {money(total.amount, baseCurrency, { whole: true })}
          </span>
        ) : null}
      </div>
      <Card className="p-1">{children}</Card>
    </section>
  );
}
