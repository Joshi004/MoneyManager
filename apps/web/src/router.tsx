import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from '@/components/app-shell';
import { AccountsPage } from '@/routes/accounts';
import { CategoriesPage } from '@/routes/categories';
import { HomePage } from '@/routes/home';
import { InboxPage } from '@/routes/inbox';
import { InboxPastePage } from '@/routes/inbox-paste';
import { CloseLastMonthRedirect, MonthClosePage } from '@/routes/month-close';
import { MonthPage, MonthsPage } from '@/routes/months';
import { MorePage } from '@/routes/more';
import { NotFoundPage } from '@/routes/not-found';
import { SettingsPage } from '@/routes/settings';
import { SystemStatusPage } from '@/routes/system-status';
import { TransactionFormPage } from '@/routes/transaction-form';
import { TransactionsPage } from '@/routes/transactions';

const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'transactions', element: <TransactionsPage /> },
      { path: 'transactions/:id', element: <TransactionFormPage /> },
      { path: 'add', element: <TransactionFormPage /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'inbox', element: <InboxPage /> },
      { path: 'inbox/paste', element: <InboxPastePage /> },
      { path: 'months', element: <MonthsPage /> },
      { path: 'months/close', element: <CloseLastMonthRedirect /> },
      { path: 'months/:month', element: <MonthPage /> },
      { path: 'months/:month/close', element: <MonthClosePage /> },
      {
        // Its own chunk: Recharts loads only when Reports opens (PLAN 6.5.1).
        path: 'reports',
        lazy: () => import('@/routes/reports').then((m) => ({ Component: m.ReportsPage })),
      },
      {
        path: 'portfolio',
        lazy: () => import('@/routes/portfolio').then((m) => ({ Component: m.PortfolioPage })),
      },
      {
        path: 'portfolio/kite',
        lazy: () => import('@/routes/kite-check').then((m) => ({ Component: m.KiteCheckPage })),
      },
      {
        path: 'portfolio/:id',
        lazy: () => import('@/routes/instrument').then((m) => ({ Component: m.InstrumentPage })),
      },
      { path: 'more', element: <MorePage /> },
      {
        path: 'more/backup',
        lazy: () => import('@/routes/backup').then((m) => ({ Component: m.BackupPage })),
      },
      { path: 'more/categories', element: <CategoriesPage /> },
      { path: 'more/settings', element: <SettingsPage /> },
      { path: 'more/system', element: <SystemStatusPage /> },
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
