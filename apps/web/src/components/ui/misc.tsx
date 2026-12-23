import type * as React from 'react';
import { cn } from '@/lib/utils';

/** A grouped surface: a white cell on the grey page (dark: a dark-grey cell on black). */
export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-transparent bg-card text-card-foreground pointer-fine:border-border',
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-md bg-muted motion-reduce:animate-none', className)}
      {...props}
    />
  );
}

export function Badge({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-xs font-medium whitespace-nowrap text-secondary-foreground',
        className,
      )}
      {...props}
    />
  );
}

/**
 * A page section's title (U16, decision 7): under a page's large title, a step down from it
 * (`text-title` on the phone, `text-headline` with a fine pointer). Grouped lists keep their
 * small muted heading (`GroupHeading`); cards their `CardTitle`.
 */
export function SectionTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return (
    <h2
      className={cn('text-title font-semibold pointer-fine:text-headline', className)}
      {...props}
    />
  );
}

/** A card's title: one size on every page (U16). */
export function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-headline font-semibold', className)} {...props} />;
}
