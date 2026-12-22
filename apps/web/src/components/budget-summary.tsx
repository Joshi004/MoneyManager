import type { BudgetTotals } from '@mm/core';
import type { ReactNode } from 'react';
import { BudgetBar } from '@/components/budget-bar';
import { Card } from '@/components/ui/misc';
import { useWhole, valueText } from '@/lib/budget-text';

/**
 * The month's budget at a glance (Budgets, U5; Home, U6): spent against the total limit with the
 * pace tick, what's left and per day, over pace, and the spending without a limit. Without any
 * limit it shows `noLimits` (Home: the month's spending; Budgets: how to set one).
 *
 * The spent amount is `budget-spent` and the rest `unbudgeted`, so their sum is the month's
 * spending (E2E reads Home's total that way).
 */
export function BudgetSummary({
  totals,
  base,
  unconverted,
  noLimits,
  children,
}: {
  totals: BudgetTotals;
  base: string;
  unconverted: number;
  noLimits: ReactNode;
  /** Extra lines at the bottom, e.g. Home's "Set monthly limits". */
  children?: ReactNode;
}) {
  const whole = useWhole();
  const hasLimits = totals.status !== 'none';
  const overPace =
    totals.timing === 'current' && totals.status === 'pace' ? totals.spent - totals.expected : 0;
  return (
    <Card className="space-y-3 p-4" aria-label="This month's budget" data-testid="budget-summary">
      {hasLimits ? (
        <>
          <p className="text-headline">
            <span className="tabular-nums" data-testid="budget-spent">
              {whole(totals.spent, base)}
            </span>{' '}
            <span className="font-normal text-muted-foreground">
              spent of <span className="tabular-nums">{whole(totals.limit, base)}</span>
            </span>
          </p>
          <BudgetBar
            spent={totals.spent}
            limit={totals.limit}
            expected={totals.timing === 'current' ? totals.expected : null}
            status={totals.status === 'none' ? 'ok' : totals.status}
            label="All budgets"
            valueText={valueText(totals, base, whole)}
          />
          <p className="text-subhead tabular-nums" data-testid="budget-left">
            {totals.left < 0
              ? `${whole(-totals.left, base)} over`
              : `${whole(totals.left, base)} left`}
            {totals.timing === 'current' && totals.perDay !== null && totals.left > 0
              ? ` · ${whole(totals.perDay, base)}/day for ${totals.daysLeft} ${totals.daysLeft === 1 ? 'day' : 'days'}`
              : ''}
          </p>
          {overPace > 0 ? (
            <p
              className="text-subhead font-medium text-warning tabular-nums"
              data-testid="over-pace"
            >
              {whole(overPace, base)} over pace
            </p>
          ) : null}
          {totals.unbudgeted !== 0 ? (
            <p className="text-subhead text-muted-foreground tabular-nums" data-testid="unbudgeted">
              + <span data-testid="unbudgeted-amount">{whole(totals.unbudgeted, base)}</span>{' '}
              unbudgeted
            </p>
          ) : null}
        </>
      ) : (
        noLimits
      )}
      {unconverted > 0 ? (
        <p className="text-footnote text-muted-foreground">
          {unconverted} {unconverted === 1 ? 'transaction' : 'transactions'} in another currency
          {unconverted === 1 ? " isn't" : " aren't"} counted yet: they have no rate.
        </p>
      ) : null}
      {children}
    </Card>
  );
}
