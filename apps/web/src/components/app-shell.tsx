import {
  BriefcaseIcon,
  HomeIcon,
  InboxIcon,
  LineChartIcon,
  ListIcon,
  MoreHorizontalIcon,
  PlusIcon,
  WalletIcon,
} from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { SessionExpiredBanner, UpdateAvailableBanner } from '@/components/app-status';
import { Toaster } from '@/components/ui/sonner';
import { useInboxCount } from '@/data';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', label: 'Home', icon: HomeIcon, end: true },
  { to: '/transactions', label: 'Transactions', icon: ListIcon, end: false },
  { to: '/add', label: 'Add', icon: PlusIcon, end: false, primary: true },
  { to: '/inbox', label: 'Inbox', icon: InboxIcon, end: false },
  { to: '/more', label: 'More', icon: MoreHorizontalIcon, end: false },
] as const;

/** Sidebar-only items (wide screens); on phones they're under More. */
const SIDEBAR_EXTRA = [
  { to: '/accounts', label: 'Accounts', icon: WalletIcon },
  { to: '/portfolio', label: 'Portfolio', icon: BriefcaseIcon },
  { to: '/reports', label: 'Reports', icon: LineChartIcon },
] as const;

/** Mobile-first layout: bottom tab bar on phones, sidebar on wide screens (PLAN 1.18). */
export function AppShell() {
  const { pathname } = useLocation();
  const inboxCount = useInboxCount();
  const badge = (to: string) =>
    to === '/inbox' && inboxCount > 0 ? (
      <span
        aria-label={`${inboxCount} waiting`}
        data-testid="inbox-badge"
        className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] leading-5 font-semibold text-primary-foreground"
      >
        {inboxCount > 99 ? '99+' : inboxCount}
      </span>
    ) : null;
  // "Transactions" stays highlighted while editing one (/transactions/:id).
  const isActive = (to: string, end: boolean, active: boolean) =>
    active || (!end && to !== '/' && pathname.startsWith(`${to}/`));

  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 border-r bg-card p-4 md:flex">
        <div className="mb-4 flex items-center gap-2 px-2 text-lg font-semibold">
          <img src="/favicon.svg" alt="" className="size-7" /> MoneyManager
        </div>
        {NAV.map(({ to, label, icon: Icon, end, ...rest }) =>
          'primary' in rest ? (
            <NavLink
              key={to}
              to={to}
              className="mb-2 flex h-11 items-center gap-3 rounded-lg bg-primary px-3 font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Icon className="size-5" /> Add transaction
            </NavLink>
          ) : (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive: a }) =>
                cn(
                  'flex h-11 items-center gap-3 rounded-lg px-3 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  isActive(to, end, a) && 'bg-accent font-medium text-accent-foreground',
                )
              }
            >
              <Icon className="size-5" /> <span className="flex-1">{label}</span>
              {badge(to)}
            </NavLink>
          ),
        )}
        {SIDEBAR_EXTRA.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive: a }) =>
              cn(
                'flex h-11 items-center gap-3 rounded-lg px-3 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                a && 'bg-accent font-medium text-accent-foreground',
              )
            }
          >
            <Icon className="size-5" /> {label}
          </NavLink>
        ))}
      </aside>

      <main
        className={cn(
          'mx-auto w-full px-4 pt-safe pb-28 md:px-8 md:pb-10',
          // The holdings table has the sheet's eleven columns.
          pathname === '/portfolio' ? 'max-w-6xl' : 'max-w-3xl',
        )}
      >
        <Outlet />
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-safe backdrop-blur md:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.map(({ to, label, icon: Icon, end, ...rest }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                aria-label={label}
                className={({ isActive: a }) =>
                  cn(
                    'flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] text-muted-foreground',
                    isActive(to, end, a) && !('primary' in rest) && 'text-primary',
                  )
                }
              >
                {'primary' in rest ? (
                  <span className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                    <Icon className="size-6" />
                  </span>
                ) : (
                  <>
                    <span className="relative">
                      <Icon className="size-6" />
                      <span className="absolute -top-1.5 left-3.5">{badge(to)}</span>
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <SessionExpiredBanner />
      <UpdateAvailableBanner />
      <Toaster />
    </div>
  );
}
