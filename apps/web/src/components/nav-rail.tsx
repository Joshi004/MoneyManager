import { PlusIcon, SearchIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { InboxBadge } from '@/components/inbox-badge';
import { tabFor, tabHref, TABS } from '@/lib/nav';
import { useRetap } from '@/lib/use-retap';
import { cn } from '@/lib/utils';

/**
 * The tablet's navigation (UX_PLAN §5.1, U4.6), 640–1023 px: a 72 px icon rail with the add
 * button on top, the phone's five destinations (same memory and re-tap) and Search (⌘K) at the
 * bottom.
 */
export function NavRail({ inboxCount, onSearch }: { inboxCount: number; onSearch: () => void }) {
  const { pathname } = useLocation();
  const current = tabFor(pathname);
  const retap = useRetap();
  return (
    <div
      data-testid="nav-rail"
      className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col items-center gap-4 border-r bg-card pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),0.75rem)] [view-transition-name:nav-rail]"
    >
      <Link
        to="/add"
        aria-label="Add transaction"
        className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95"
      >
        <PlusIcon className="size-6" aria-hidden />
      </Link>
      <nav aria-label="Main" className="w-full">
        <ul className="flex flex-col gap-1">
          {TABS.map((tab) => {
            const active = current === tab.id;
            const Icon = tab.icon;
            return (
              <li key={tab.id}>
                <Link
                  to={active ? pathname : tabHref(tab)}
                  onClick={(e) => retap(tab, e)}
                  aria-label={tab.label}
                  aria-current={active ? 'page' : undefined}
                  className="group flex flex-col items-center gap-1 py-1 text-[11px] font-medium text-muted-foreground aria-[current=page]:text-foreground"
                >
                  <span
                    className={cn(
                      'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors group-hover:bg-accent',
                      active && 'bg-accent text-primary',
                    )}
                  >
                    <Icon className="size-5" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                    {tab.id === 'inbox' ? (
                      <InboxBadge count={inboxCount} className="absolute -top-1 right-2" />
                    ) : null}
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <button
        type="button"
        onClick={onSearch}
        aria-label="Search"
        aria-keyshortcuts="Meta+K Control+K"
        className="mt-auto flex size-11 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <SearchIcon className="size-5" aria-hidden />
      </button>
    </div>
  );
}
