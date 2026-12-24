import { lazy, Suspense, useState, type ComponentProps } from 'react';
import type { AccountForm as AccountFormPanel } from '@/components/accounts/account-form';
import type { ResetBalanceSheet as ResetBalancePanel } from '@/components/accounts/update-value-sheet';
import type { BudgetLimitSheet as BudgetLimitPanel } from '@/components/budget-limit-sheet';
import type { CategorySpendSheet as CategorySpendPanel } from '@/components/category-spend-sheet';
import type { CurrencySheet as CurrencyPanel } from '@/components/currency-sheet';
import type { CategoryFilterSheet as CategoryFilterPanel } from '@/components/transactions/category-filter-sheet';
import type { OptionSheet as OptionPanel } from '@/components/transactions/option-sheet';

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
const LazyCategorySpendSheet = lazy(() =>
  import('@/components/category-spend-sheet').then((m) => ({ default: m.CategorySpendSheet })),
);
const LazyCurrencySheet = lazy(() =>
  import('@/components/currency-sheet').then((m) => ({ default: m.CurrencySheet })),
);
const LazyCategoryFilterSheet = lazy(() =>
  import('@/components/transactions/category-filter-sheet').then((m) => ({
    default: m.CategoryFilterSheet,
  })),
);
const LazyOptionSheet = lazy(() =>
  import('@/components/transactions/option-sheet').then((m) => ({ default: m.OptionSheet })),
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

/** `CategorySpendSheet` (a category's month, from Home), loaded when it first opens. */
export function CategorySpendSheet(props: ComponentProps<typeof CategorySpendPanel>) {
  const opened = useOpenedOnce(props.line !== null);
  return opened ? (
    <Suspense fallback={null}>
      <LazyCategorySpendSheet {...props} />
    </Suspense>
  ) : null;
}

/** `CurrencySheet` (the form's amount currency), loaded when it first opens. */
export function CurrencySheet(props: ComponentProps<typeof CurrencyPanel>) {
  const opened = useOpenedOnce(props.open);
  return opened ? (
    <Suspense fallback={null}>
      <LazyCurrencySheet {...props} />
    </Suspense>
  ) : null;
}

/** `CategoryFilterSheet` (the Transactions list's Category chip), loaded when it first opens. */
export function CategoryFilterSheet(props: ComponentProps<typeof CategoryFilterPanel>) {
  const opened = useOpenedOnce(props.open);
  return opened ? (
    <Suspense fallback={null}>
      <LazyCategoryFilterSheet {...props} />
    </Suspense>
  ) : null;
}

/** `OptionSheet` (the Transactions list's Type and Label chips), loaded when it first opens. */
export function OptionSheet(props: ComponentProps<typeof OptionPanel>) {
  const opened = useOpenedOnce(props.open);
  return opened ? (
    <Suspense fallback={null}>
      <LazyOptionSheet {...props} />
    </Suspense>
  ) : null;
}
