import { cn } from '@/lib/utils';

/** The Inbox badge: how many items wait. Hidden at 0. */
export function InboxBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} waiting`}
      data-testid="inbox-badge"
      className={cn(
        'min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] leading-5 font-semibold text-primary-foreground',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
