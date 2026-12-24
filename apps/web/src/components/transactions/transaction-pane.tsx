import { lazy, Suspense, type ComponentProps } from 'react';
import { ErrorState } from '@/components/states';
import type * as Pane from './transaction-pane-form';

/**
 * The transaction open beside the Transactions list (transaction-pane-form.tsx), in its own chunk:
 * the phone opens a row in the Edit panel instead, so it isn't in the main one (UX_PLAN U16.2).
 * routes/transactions.tsx loads it with the Mac's table, before a row is opened. When it can't
 * load, the list stays.
 */
const load = () => import('./transaction-pane-form');
const LazyPane = lazy(() =>
  load().then(
    (m) => ({ default: m.TransactionPane }),
    () => ({ default: PaneNotLoaded }),
  ),
);
const LazyPaneSheet = lazy(() =>
  load().then(
    (m) => ({ default: m.TransactionPaneSheet }),
    () => ({ default: PaneNotLoaded }),
  ),
);
function PaneNotLoaded() {
  return (
    <ErrorState
      error={new Error('The transaction couldn’t open here. Reload the app when you’re online.')}
    />
  );
}

/** On the Mac: in the page, beside the table. */
export function TransactionPane(props: ComponentProps<typeof Pane.TransactionPane>) {
  return (
    <Suspense fallback={null}>
      <LazyPane {...props} />
    </Suspense>
  );
}

/** On a phone or tablet (a shared link, or a window narrowed with the pane open): a sheet. */
export function TransactionPaneSheet(props: ComponentProps<typeof Pane.TransactionPaneSheet>) {
  return (
    <Suspense fallback={null}>
      <LazyPaneSheet {...props} />
    </Suspense>
  );
}
