import { ArrowDownRightIcon, ArrowUpRightIcon } from 'lucide-react';
import type * as React from 'react';
import { Card } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

/**
 * A figure with its change against a reference ("+₹4,200 vs Nov"). The caller says whether the
 * change is good or bad (more spending is bad, more income good); the arrow shows the direction.
 */
export function StatTile({
  label,
  value,
  delta,
  direction,
  tone = 'neutral',
  className,
}: {
  label: React.ReactNode;
  /** Usually a `Money`. */
  value: React.ReactNode;
  /** The change line, e.g. "+₹4,200 vs Nov". */
  delta?: React.ReactNode;
  direction?: 'up' | 'down';
  tone?: 'good' | 'bad' | 'neutral';
  className?: string;
}) {
  const Arrow = direction === 'up' ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <Card className={cn('flex flex-col gap-1 p-4', className)}>
      <span className="text-footnote text-muted-foreground">{label}</span>
      <span className="text-title font-semibold">{value}</span>
      {delta ? (
        <span
          className={cn(
            'flex items-center gap-1 text-footnote',
            tone === 'good'
              ? 'text-income-strong'
              : tone === 'bad'
                ? 'text-over'
                : 'text-muted-foreground',
          )}
        >
          {direction ? <Arrow aria-hidden className="size-3.5 shrink-0" /> : null}
          {delta}
        </span>
      ) : null}
    </Card>
  );
}
