import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/app-shell';
import { AccountsPage } from '@/routes/accounts';
import { CategoriesPage } from '@/routes/categories';
import { HomePage } from '@/routes/home';
import { MorePage } from '@/routes/more';
import { NotFoundPage } from '@/routes/not-found';
import { SettingsPage } from '@/routes/settings';
import { SystemStatusPage } from '@/routes/system-status';
import { TransactionFormPage } from '@/routes/transaction-form';
import { TransactionsPage } from '@/routes/transactions';

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'transactions', element: <TransactionsPage /> },
      { path: 'transactions/:id', element: <TransactionFormPage /> },
      { path: 'add', element: <TransactionFormPage /> },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'more', element: <MorePage /> },
      { path: 'more/categories', element: <CategoriesPage /> },
      { path: 'more/settings', element: <SettingsPage /> },
      { path: 'more/system', element: <SystemStatusPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
