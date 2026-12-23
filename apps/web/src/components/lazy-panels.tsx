import { lazy, Suspense, useState, type ComponentProps } from 'react';
import type { AccountForm as AccountFormPanel } from '@/components/accounts/account-form';
import type { ResetBalanceSheet as ResetBalancePanel } from '@/components/accounts/update-value-sheet';
import type { BudgetLimitSheet as BudgetLimitPanel } from '@/components/budget-limit-sheet';

/**
 * Panels that the main chunk's pages open on demand, loaded in their own chunk the first time
 * they open (UX_PLAN U16.2: each kept out of the main chunk saves at least 5 kB). The service
 * worker precaches the chunks, so they open offline too. Once opened, a panel stays mounted, so
 * closing animates and an Add form keeps what it remembers between openings, as before.
 */
const LazyAccountForm = lazy(() =>
  import('@/components/accounts/account-form').then((m) => ({ default: m.AccountForm })),
);
const LazyResetBalanceSheet = lazy(() =>
  import('@/components/accounts/update-value-sheet').then((m) => ({
    default: m.ResetBalanceSheet,
  })),
);
const LazyBudgetLimitSheet = lazy(() =>
  import('@/components/budget-limit-sheet').then((m) => ({ default: m.BudgetLimitSheet })),
);

/** True from the first render where `open` is true. */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

/** `AccountForm` (Accounts' Add and an account's Edit), loaded when it first opens. */
export function AccountForm(props: ComponentProps<typeof AccountFormPanel>) {
  const opened = useOpenedOnce(props.open);
  return opened ? (
    <Suspense fallback={null}>
      <LazyAccountForm {...props} />
    </Suspense>
  ) : null;
}

/**
 * `ResetBalanceSheet` (an account's Reset balance or Update value), loaded when it first opens.
 * From another page, pass `prefill` with the date, balance and reason already known.
 */
export function ResetBalanceSheet(props: ComponentProps<typeof ResetBalancePanel>) {
  const opened = useOpenedOnce(props.open);
  return opened ? (
    <Suspense fallback={null}>
      <LazyResetBalanceSheet {...props} />
    </Suspense>
  ) : null;
}

/** `BudgetLimitSheet` (Home's Edit limit), loaded when it first opens. */
export function BudgetLimitSheet(props: ComponentProps<typeof BudgetLimitPanel>) {
  const opened = useOpenedOnce(props.category !== null);
  return opened ? (
    <Suspense fallback={null}>
      <LazyBudgetLimitSheet {...props} />
    </Suspense>
  ) : null;
}
