import { PlusIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { InboxBadge } from '@/components/inbox-badge';
import { SIDEBAR_GROUPS } from '@/lib/nav';
import { cn } from '@/lib/utils';

function isCurrent(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The desktop's navigation (UX_PLAN §5.3): **New** at the top, then the pages in groups:
 * the daily three, Wealth, Planning and Setup. Every page is one click away.
 */
export function Sidebar({ inboxCount }: { inboxCount: number }) {
  const { pathname } = useLocation();
  return (
    <aside className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-card px-3 py-4">
      <div className="flex items-center gap-2 px-2 text-lg font-semibold">
        <img src="/favicon.svg" alt="" className="size-7" /> MoneyManager
      </div>
      <Link
        to="/add"
        className="flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <PlusIcon className="size-4" aria-hidden />
        <span className="flex-1">New transaction</span>
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-4">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.label ?? 'daily'} className="flex flex-col gap-0.5">
            {group.label ? (
              <h2 className="px-3 pb-1 text-footnote font-medium tracking-wide text-muted-foreground uppercase">
                {group.label}
              </h2>
            ) : null}
            {group.pages.map(({ to, label, icon: Icon }) => {
              const current = isCurrent(to, pathname);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'flex h-9 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                    current && 'bg-accent font-medium text-accent-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  <span className="flex-1">{label}</span>
                  {to === '/inbox' ? <InboxBadge count={inboxCount} /> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
