import { cn } from '@/lib/utils';
import type * as React from 'react';
import type { ChangeView } from '@/lib/stats-view';

const TONE = {
  good: 'text-income-strong',
  bad: 'text-over',
  neutral: 'text-muted-foreground',
} as const;

/**
 * "▲ 8 % vs previous 12 months": the arrow, a word for screen readers and the tone of the change
 * (good or bad for this figure), never colour alone.
 */
export function ChangeLine({
  change,
  against,
  className,
}: {
  change: ChangeView;
  /** "vs previous 12 months", "vs Jan 2019". */
  against: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={cn('text-footnote tabular-nums', TONE[change.tone], className)}>
      {change.arrow ? (
        <>
          <span aria-hidden>{change.arrow} </span>
          <span className="sr-only">{change.word} </span>
          {change.text}
        </>
      ) : (
        'No change'
      )}{' '}
      {against}
    </p>
  );
}
