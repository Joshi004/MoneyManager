import { PlusIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { InboxBadge } from '@/components/inbox-badge';
import { useKeyboardOpen } from '@/lib/keyboard-open';
import { isFullScreen, tabFor, tabHref, TABS } from '@/lib/nav';
import { useAnyPanelOpen } from '@/lib/overlay-open';
import { useRetap } from '@/lib/use-retap';
import { cn } from '@/lib/utils';

/** Whether the add button belongs on this page: not on the Add and Edit forms themselves. */
function showsAdd(pathname: string): boolean {
  return pathname !== '/add' && !pathname.startsWith('/transactions/');
}

/**
 * The phone's navigation (UX_PLAN §5.2, D1): a floating translucent tab bar with Home,
 * Transactions, Inbox, Wealth and More, and a round add button beside it at the trailing end
 * (thumb reach). Both step aside while a sheet or the keyboard is open. Each tab reopens the
 * page you were last on in it. A full-screen task (month close, UX_PLAN U14.5) has neither: the
 * page's location is read, so they stay away under a form opened over it.
 */
export function TabBar({ inboxCount }: { inboxCount: number }) {
  const { pathname } = useLocation();
  const current = tabFor(pathname);
  const retap = useRetap();
  const panelOpen = useAnyPanelOpen();
  const keyboardOpen = useKeyboardOpen();
  const hidden = panelOpen || keyboardOpen;
  if (isFullScreen(pathname)) return null;

  return (
    <div
      data-hidden={hidden || undefined}
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 z-40 [view-transition-name:tab-bar] flex items-center gap-2 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]',
        'transition-[opacity,translate] duration-fast ease-app',
        'data-hidden:invisible data-hidden:translate-y-4 data-hidden:opacity-0',
      )}
    >
      <nav
        aria-label="Main"
        className="pointer-events-auto flex-1 rounded-full border border-border/60 bg-card/85 shadow-popover backdrop-blur-xl backdrop-saturate-150"
      >
        <ul className="grid grid-cols-5">
          {TABS.map((tab) => {
            const active = current === tab.id;
            const Icon = tab.icon;
            return (
              <li key={tab.id}>
                <Link
                  to={active ? pathname : tabHref(tab)}
                  onClick={(e) => retap(tab, e)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted-foreground transition-colors select-none active:opacity-60',
                    active && 'text-primary',
                  )}
                >
                  <span className="relative">
                    <Icon className="size-6" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                    {tab.id === 'inbox' ? (
                      <InboxBadge count={inboxCount} className="absolute -top-1.5 left-3.5" />
                    ) : null}
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {showsAdd(pathname) ? (
        <Link
          to="/add"
          aria-label="Add transaction"
          className="pointer-events-auto flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-popover transition-transform select-none active:scale-95"
        >
          <PlusIcon className="size-7" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
