import { barGeometry } from '@/lib/budget-bar';
import { cn } from '@/lib/utils';

/** U5's statuses that have a bar (a category without a limit shows none). */
export type BudgetStatus = 'ok' | 'pace' | 'over' | 'spent';

const WORD: Record<BudgetStatus, string> = {
  ok: 'On track',
  pace: 'Over pace',
  over: 'Over budget',
  // A Due-at-once limit (rent) once it's paid.
  spent: 'Spent',
};

const FILL: Record<BudgetStatus, string> = {
  ok: 'bg-income',
  pace: 'bg-warning-fill',
  over: 'bg-over',
  spent: 'bg-primary',
};

/**
 * Spending against a limit (UX_PLAN U3.3): a bar filled to spent ÷ limit, a tick where an even
 * pace would be by today, and the status as a word, so colour is never the only signal.
 * Display only: U5's core `budgetLine` works out the expected amount and the status.
 */
export function BudgetBar({
  spent,
  limit,
  expected,
  status,
  label,
  valueText,
  statusLabel,
  className,
}: {
  /** Minor units, like `limit` and `expected`. */
  spent: number;
  limit: number;
  expected?: number | null;
  status: BudgetStatus;
  /** What the bar measures, e.g. "Food". */
  label: string;
  /** The amounts in words for screen readers, e.g. "₹8,200 of ₹10,000". */
  valueText?: string;
  /** The status in more detail, e.g. "₹1,400 over" (Home); the status word by default. */
  statusLabel?: string | null;
  className?: string;
}) {
  const g = barGeometry(spent, limit, expected);
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(limit, 0)}
        aria-valuenow={Math.min(Math.max(spent, 0), Math.max(limit, 0))}
        aria-valuetext={valueText ? `${valueText}, ${WORD[status]}` : WORD[status]}
        className="relative h-2 rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-sheet', FILL[status])}
          style={{ width: `${g.fill}%` }}
        />
        {g.tick !== null ? (
          <div
            aria-hidden
            className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-foreground/70"
            style={{ left: `calc(${g.tick}% - 1px)` }}
          />
        ) : null}
      </div>
      <span
        className={cn(
          'text-footnote',
          status === 'over'
            ? 'font-medium text-over'
            : status === 'pace'
              ? 'font-medium text-warning'
              : 'text-muted-foreground',
        )}
      >
        {statusLabel ?? WORD[status]}
      </span>
    </div>
  );
}
