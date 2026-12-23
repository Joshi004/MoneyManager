import { CloudOffIcon, WalletIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Link,
  NavigationType,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import {
  FORM_HEADER,
  FORM_PANEL,
  TransactionForm,
} from '@/components/transaction-form/transaction-form';
import { useFormTransaction } from '@/components/transaction-form/use-form-transaction';
import type { InboxFormState } from '@/components/transaction-form/use-transaction-form';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  PanelContent,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { useAccounts, useCategories, useInstruments, useOnline, useTransactions } from '@/data';
import { useFormOverPage } from '@/lib/form-background';
import { cn } from '@/lib/utils';

export type { InboxFormState };

function inboxState(state: unknown): InboxFormState['inbox'] | undefined {
  const inbox = (state as Partial<InboxFormState> | null)?.inbox;
  return inbox && Array.isArray(inbox.messageIds) && inbox.draft ? inbox : undefined;
}

/**
 * Add (/add) and Edit (/transactions/:id), PLAN 1.20 and UX_PLAN U7: a sheet over the page you
 * came from (a side panel on the desktop; app-shell.tsx keeps that page underneath). The route
 * is the history entry, so the panel adds none: Back leaves the route, asking first when there
 * are unsaved changes. Closing it any other way slides it out, then goes back.
 */
export function TransactionFormPage() {
  const { id } = useParams();
  const location = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const overPage = useFormOverPage();
  const inbox = id ? undefined : inboxState(location.state);
  const { query: existing, data: transaction } = useFormTransaction(id);
  const accounts = useAccounts();
  const categories = useCategories();
  // Recently used categories come from the latest transactions, across months.
  const recent = useTransactions({ limit: 50 });
  const instruments = useInstruments();

  const [open, setOpen] = useState(true);
  const [dirty, setDirty] = useState(false);
  // Set once the form is leaving on purpose (saved, deleted, discarded): Back doesn't ask then.
  const leaving = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);

  // Over a page, back to it (it stayed mounted with its state, e.g. the month-close checklist
  // after Find it, UX_PLAN U14). Opened directly (a reload), ?returnTo= says where to go.
  const returnTo = params.get('returnTo');
  // What had focus when the form opened (New, a row in a list): it gets focus
  // back once the form has closed and the page underneath is back, so the keyboard keeps its
  // place (U16.1). Nothing when the page itself had it.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null,
  );
  function goBack() {
    leaving.current = true;
    const done = inbox
      ? navigate('/inbox', { replace: true })
      : overPage
        ? navigate(-1)
        : returnTo?.startsWith('/')
          ? navigate(returnTo, { replace: true })
          : navigate('/');
    void Promise.resolve(done).then(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }
  function close() {
    leaving.current = true;
    setOpen(false);
  }

  // The browser's Back (or a swipe back) with unsaved changes asks first. A sheet opened from
  // the form (account, date, currency) pops its own entry for the same location when it
  // closes: that isn't leaving.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      dirty &&
      !leaving.current &&
      historyAction === NavigationType.Pop &&
      nextLocation.key !== currentLocation.key,
  );

  const title = id ? 'Edit transaction' : inbox ? 'Review message' : 'Add transaction';
  const online = useOnline();
  const queries = [accounts, categories, ...(id && !transaction ? [existing] : [])];
  const failed = queries.find((q) => q.isLoadingError);

  const header = (
    <PanelHeader className={FORM_HEADER}>
      <PanelTitle className="text-title">{title}</PanelTitle>
    </PanelHeader>
  );
  let content: React.ReactNode;
  if (!online && queries.some((q) => q.isPending && q.fetchStatus === 'paused')) {
    // Nothing on this device yet (the first launch): a skeleton would wait for ever.
    content = (
      <>
        {header}
        <div className="px-5 pb-6">
          <EmptyState
            icon={<CloudOffIcon className="size-6" />}
            title={
              accounts.data && categories.data
                ? 'This transaction loads when you’re back online'
                : 'Connect once to load your accounts'
            }
          >
            {accounts.data && categories.data
              ? null
              : 'After that you can add transactions without a connection.'}
          </EmptyState>
        </div>
      </>
    );
  } else if (failed) {
    content = (
      <>
        {header}
        <div className="px-5 pb-6">
          <ErrorState error={failed.error} onRetry={() => queries.forEach((q) => q.refetch())} />
        </div>
      </>
    );
  } else if (queries.some((q) => q.isPending)) {
    content = (
      <>
        {header}
        <div className="px-5 pb-6">
          <LoadingList rows={5} />
        </div>
      </>
    );
  } else if (!id && !(accounts.data ?? []).some((a) => a.status === 'active')) {
    content = (
      <>
        {header}
        <div className="px-5 pb-6">
          <EmptyState
            icon={<WalletIcon className="size-6" />}
            title="Add an account first"
            action={
              <Button asChild>
                <Link to="/accounts?new=1" replace>
                  Add account
                </Link>
              </Button>
            }
          >
            Transactions are recorded against an account, such as a bank account or a credit card.
          </EmptyState>
        </div>
      </>
    );
  } else {
    content = (
      <TransactionForm
        key={transaction?.id ?? inbox?.messageIds.join() ?? 'new'}
        data={{
          existing: transaction,
          inbox,
          accounts: accounts.data ?? [],
          categories: categories.data ?? [],
          instruments: instruments.data ?? [],
        }}
        sourceMessages={transaction?.sourceMessages ?? []}
        recentCategoryIds={(recent.data ?? []).map((t) => t.categoryId)}
        amountRef={amountRef}
        onDone={close}
        onDirtyChange={setDirty}
      />
    );
  }

  return (
    <>
      <ResponsivePanel
        open={open}
        onOpenChange={(o) => {
          if (!o) close();
        }}
        dirty={dirty}
        desktop="side"
        history={false}
        onClosed={goBack}
      >
        <PanelContent className={cn(FORM_PANEL)} {...(id ? {} : { initialFocus: amountRef })}>
          {content}
        </PanelContent>
      </ResponsivePanel>
      <Confirm
        open={blocker.state === 'blocked'}
        onOpenChange={(o) => {
          if (!o) blocker.reset?.();
        }}
        title="Discard changes?"
        description="What you've entered here will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          leaving.current = true;
          blocker.proceed?.();
        }}
      />
    </>
  );
}
