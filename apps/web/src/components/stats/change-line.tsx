import { clsx } from 'clsx';
import type * as React from 'react';
import type { ChangeView } from '@/lib/stats-view';

const TONE = {
  good: 'text-income-strong',
  bad: 'text-over',
  neutral: 'text-muted-foreground',
} as const;

/**
 * "▲ 8 % vs previous 12 months": the arrow, a word for screen readers and the tone of the change
 * (good or bad for this figure), never colour alone. (`clsx`, not `cn`: tailwind-merge would drop
 * the text size beside the colour.)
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
    <p className={clsx('text-footnote tabular-nums', TONE[change.tone], className)}>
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
