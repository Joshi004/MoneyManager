import type { ComponentType } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from '@/components/app-shell';
import { RedirectPrefix } from '@/components/redirect-prefix';
import { currentLayout } from '@/lib/layout';
import { isOverlay, isSameMasterDetail } from '@/lib/nav';
import { AccountPage } from '@/routes/account';
import { AccountsLayout, AccountsPage } from '@/routes/accounts';
import { HomePage } from '@/routes/home';
import { MorePage } from '@/routes/more';
import { NotFoundPage } from '@/routes/not-found';
import { TransactionFormPage } from '@/routes/transaction-form';
import { TransactionsPage } from '@/routes/transactions';

/**
 * A route whose page loads in its own chunk the first time it opens (UX_PLAN U4.9). Only the
 * daily pages (Home, Transactions, Add and Edit, Accounts and an account's page, More) are in
 * the main chunk; the service worker precaches the rest, so they open offline too.
 */
function lazyPage<M>(
  load: () => Promise<M>,
  pick: (m: M) => ComponentType,
): Pick<RouteObject, 'lazy'> {
  return { lazy: () => load().then((m) => ({ Component: pick(m) })) };
}

const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'transactions', element: <TransactionsPage /> },
      { path: 'transactions/:id', element: <TransactionFormPage /> },
      { path: 'add', element: <TransactionFormPage /> },
      // The Inbox loads @mm/parsers, so it has its own chunk (UX_PLAN U4.9).
      {
        path: 'inbox',
        ...lazyPage(
          () => import('@/routes/inbox'),
          (m) => m.InboxPage,
        ),
      },
      {
        path: 'inbox/paste',
        ...lazyPage(
          () => import('@/routes/inbox-paste'),
          (m) => m.InboxPastePage,
        ),
      },

      // Wealth (UX_PLAN §5.2): Net worth · Accounts · Investments.
      {
        path: 'net-worth',
        ...lazyPage(
          () => import('@/routes/net-worth'),
          (m) => m.NetWorthPage,
        ),
      },
      // One layout over the list and an account's page: the Mac shows them side by side and
      // keeps the list mounted while the selection changes (UX_PLAN U10.3).
      {
        path: 'accounts',
        element: <AccountsLayout />,
        children: [
          { index: true, element: <AccountsPage /> },
          { path: ':id', element: <AccountPage /> },
        ],
      },
      {
        path: 'investments',
        ...lazyPage(
          () => import('@/routes/investments'),
          (m) => m.InvestmentsPage,
        ),
      },
      {
        path: 'investments/kite',
        ...lazyPage(
          () => import('@/routes/kite-check'),
          (m) => m.KiteCheckPage,
        ),
      },
      {
        path: 'investments/:id',
        ...lazyPage(
          () => import('@/routes/instrument'),
          (m) => m.InstrumentPage,
        ),
      },

      {
        path: 'budgets',
        ...lazyPage(
          () => import('@/routes/budgets'),
          (m) => m.BudgetsPage,
        ),
      },
      // Recharts loads only when Stats opens (PLAN 6.5.1).
      {
        path: 'stats',
        ...lazyPage(
          () => import('@/routes/stats'),
          (m) => m.StatsPage,
        ),
      },
      {
        path: 'months',
        ...lazyPage(
          () => import('@/routes/months'),
          (m) => m.MonthsPage,
        ),
      },
      {
        path: 'months/close',
        ...lazyPage(
          () => import('@/routes/month-close'),
          (m) => m.CloseLastMonthRedirect,
        ),
      },
      {
        path: 'months/:month',
        ...lazyPage(
          () => import('@/routes/months'),
          (m) => m.MonthPage,
        ),
      },
      {
        path: 'months/:month/close',
        ...lazyPage(
          () => import('@/routes/month-close'),
          (m) => m.MonthClosePage,
        ),
      },
      // The statement parsers, and SheetJS once a file is picked, stay out of the main chunk.
      {
        path: 'statements',
        ...lazyPage(
          () => import('@/routes/statements'),
          (m) => m.StatementsPage,
        ),
      },
      { path: 'more', element: <MorePage /> },
      {
        path: 'more/backup',
        ...lazyPage(
          () => import('@/routes/backup'),
          (m) => m.BackupPage,
        ),
      },
      {
        path: 'more/categories',
        ...lazyPage(
          () => import('@/routes/categories'),
          (m) => m.CategoriesPage,
        ),
      },
      {
        path: 'more/settings',
        ...lazyPage(
          () => import('@/routes/settings'),
          (m) => m.SettingsPage,
        ),
      },
      {
        path: 'more/system',
        ...lazyPage(
          () => import('@/routes/system-status'),
          (m) => m.SystemStatusPage,
        ),
      },

      // Renamed pages: the old addresses keep working, for good (UX_PLAN §5.4, R2).
      { path: 'reports/*', element: <RedirectPrefix from="/reports" to="/stats" /> },
      { path: 'portfolio/*', element: <RedirectPrefix from="/portfolio" to="/investments" /> },

      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

// The component gallery: development builds only, so it never ships (UX_PLAN U3.8).
if (import.meta.env.DEV) {
  routes.unshift({
    path: '/dev/gallery',
    lazy: () => import('@/dev/gallery').then((m) => ({ Component: m.GalleryPage })),
  });
}

export const router = createBrowserRouter(routes);

// Page transitions (UX_PLAN U4.5): every navigation runs in a view transition of the whole
// screen. The router then also animates going back between the same two pages (history.go and
// the browser's Back); components/page-transition.tsx picks the direction. Same as adding
// `viewTransition` to every Link and navigate() call.
//
// Except into and out of Add, Edit and Paste (U7.4, U8.8): they slide in as a sheet over the
// page, which stays where it is, so the whole screen doesn't move. And on the Mac between the
// Accounts list and an account (U10.3): the list stays beside the account, only the pane changes.
const navigateImpl = router.navigate.bind(router);
router.navigate = ((
  to: Parameters<typeof navigateImpl>[0],
  opts?: Parameters<typeof navigateImpl>[1],
) => {
  if (typeof to === 'number') return navigateImpl(to);
  const target =
    typeof to === 'string'
      ? new URL(to, window.location.href).pathname
      : (to?.pathname ?? router.state.location.pathname);
  const from = router.state.location.pathname;
  const still =
    isOverlay(target) ||
    isOverlay(from) ||
    (isSameMasterDetail(from, target) && currentLayout() === 'desktop');
  return navigateImpl(to, { ...opts, viewTransition: opts?.viewTransition ?? !still });
}) as typeof router.navigate;
