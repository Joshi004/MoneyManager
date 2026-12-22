import type { CloseProgress, CloseSection } from '@mm/core';
import { clsx } from 'clsx';
import { CheckIcon } from 'lucide-react';
import { Link } from 'react-router';
import { closeHref, progressItems } from '@/lib/month-close';

/**
 * What's done and left in each section (UX_PLAN U14.2): "Balances 7/9 · Prices 12/14 · Gaps 1".
 * Each item links to its section (the URL is replaced) and says its state in words; a check
 * marks a finished one (not colour alone).
 */
export function CloseProgressBar({
  month,
  progress,
  onSelect,
}: {
  month: string;
  progress: CloseProgress;
  onSelect: (section: CloseSection) => void;
}) {
  return (
    <ul aria-label="Close progress" className="flex flex-wrap gap-2">
      {progressItems(progress).map((item) => (
        <li key={item.section}>
          <Link
            to={closeHref(month, item.section)}
            replace
            preventScrollReset
            onClick={() => onSelect(item.section)}
            className={clsx(
              'relative inline-flex h-9 items-center gap-1.5 rounded-full border bg-card px-3.5 text-subhead whitespace-nowrap outline-none',
              'transition-colors duration-fast hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent',
              "pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1 pointer-coarse:after:inset-x-0 pointer-coarse:after:content-['']",
              item.done && 'text-muted-foreground',
            )}
          >
            {item.done ? <CheckIcon aria-hidden className="size-4 text-income-strong" /> : null}
            {item.label}
            {item.count ? (
              <span className="font-semibold text-foreground tabular-nums">{item.count}</span>
            ) : null}
            <span className="sr-only">: {item.status}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
