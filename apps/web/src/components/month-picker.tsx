import { addMonths, currentMonth } from '@mm/core';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { monthLabel } from '@/lib/dates';

export function MonthPicker({
  month,
  onChange,
  detail,
}: {
  month: string;
  onChange: (month: string) => void;
  /** A second line for the current month, e.g. Home's "Day 21 of 31". */
  detail?: string;
}) {
  const isCurrent = month === currentMonth();
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border bg-card p-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous month"
        onClick={() => onChange(addMonths(month, -1))}
      >
        <ChevronLeftIcon className="size-5" />
      </Button>
      <button
        type="button"
        className="min-h-11 flex-1 cursor-pointer rounded-lg text-center font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => onChange(currentMonth())}
        title={isCurrent ? undefined : 'Back to this month'}
      >
        {monthLabel(month)}
        {isCurrent ? (
          detail ? (
            <span
              className="block text-xs font-normal text-muted-foreground"
              data-testid="month-day"
            >
              {detail}
            </span>
          ) : null
        ) : (
          <span className="block text-xs text-primary">Back to this month</span>
        )}
      </button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next month"
        onClick={() => onChange(addMonths(month, 1))}
      >
        <ChevronRightIcon className="size-5" />
      </Button>
    </div>
  );
}
