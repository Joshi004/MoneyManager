import { ChevronDownIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A collapsible section whose summary says what's inside ("Cards, holder names, notes").
 * Native `<details>`: keyboard, screen readers and find-in-page work without script.
 */
export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'details'>, 'title'> & {
  title: React.ReactNode;
  /** What the section holds, shown under the title. */
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className={cn('group rounded-2xl bg-card', className)} {...props}>
      {/* Base UI's swipe-to-dismiss doesn't count <summary> as interactive: a press on it inside
          a sheet would start a drag and capture the pointer, so the click never toggled it. */}
      <summary
        data-base-ui-swipe-ignore
        className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:min-h-9 [&::-webkit-details-marker]:hidden"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{title}</span>
          {summary ? (
            <span className="truncate text-subhead text-muted-foreground">{summary}</span>
          ) : null}
        </span>
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
