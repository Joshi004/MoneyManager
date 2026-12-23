import type { Category } from '@mm/core';
import { SearchXIcon } from 'lucide-react';
import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import {
  FORM_HEADER,
  FORM_PANEL,
  INLINE_HEADER,
  InlineClose,
  TransactionForm,
} from '@/components/transaction-form/transaction-form';
import { useFormTransaction } from '@/components/transaction-form/use-form-transaction';
import {
  PanelContent,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { ApiError, useInstruments, useTransactions, type AccountWithBalance } from '@/data';

interface PaneProps {
  /** The transaction in `?txn=`. */
  id: string;
  accounts: AccountWithBalance[];
  categories: Category[];
  /** Saved or deleted: the page closes the pane (no question asked). */
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * What the pane shows: the Edit form once the transaction has loaded, else loading, an error, or
 * "no longer exists" (a stale link). `header` draws the title for the states without the form.
 */
function PaneBody({
  id,
  accounts,
  categories,
  onDone,
  onDirtyChange,
  chrome,
  titleId,
  onClose,
  header,
}: PaneProps & {
  chrome: 'inline' | 'panel';
  titleId?: string;
  onClose?: () => void;
  header: (title: string) => ReactNode;
}) {
  const { query: existing, data } = useFormTransaction(id);
  // Recently used categories come from the latest transactions, as in the Edit panel.
  const recent = useTransactions({ limit: 50 });
  const instruments = useInstruments();
  const amountRef = useRef<HTMLInputElement>(null);

  const gone =
    existing.isLoadingError && existing.error instanceof ApiError && existing.error.status === 404;
  // Deleted or discarded: a sheet already on its way out keeps showing its form.
  if (existing.isLoadingError && (!data || (gone && chrome === 'inline'))) {
    return (
      <>
        {header(gone ? 'Not found' : 'Edit transaction')}
        <div className="px-6 pb-6">
          {gone ? (
            <EmptyState
              icon={<SearchXIcon className="size-6" />}
              title="This transaction no longer exists"
            />
          ) : (
            <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />
          )}
        </div>
      </>
    );
  }
  if (!data) {
    return (
      <>
        {header('Edit transaction')}
        <div className="px-6 pb-6">
          <LoadingList rows={5} />
        </div>
      </>
    );
  }
  return (
    <TransactionForm
      key={data.id}
      chrome={chrome}
      titleId={titleId}
      onClose={onClose}
      data={{
        existing: data,
        inbox: undefined,
        accounts,
        categories,
        instruments: instruments.data ?? [],
      }}
      sourceMessages={data.sourceMessages ?? []}
      recentCategoryIds={(recent.data ?? []).map((t) => t.categoryId)}
      amountRef={amountRef}
      onDone={onDone}
      onDirtyChange={onDirtyChange}
    />
  );
}

/**
 * The Mac's pane beside the Transactions table (UX_PLAN U9.5, SPEC §6.2 v0.39): the Edit form in
 * the page rather than in a panel over it, as in the Inbox (U8.7), so the list and its keys stay
 * usable. Sticky, scrolling inside; named by its title ("Edit expense").
 */
export function TransactionPane({ onClose, ...props }: PaneProps & { onClose: () => void }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-testid="transaction-pane"
      data-panel="inline"
      className="group/panel sticky top-4 flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col self-start overflow-hidden rounded-2xl border bg-card"
    >
      <PaneBody
        {...props}
        chrome="inline"
        titleId={titleId}
        onClose={onClose}
        header={(title) => (
          <header className={INLINE_HEADER}>
            <h2 id={titleId} className="flex-1 text-title">
              {title}
            </h2>
            <InlineClose onClose={onClose} />
          </header>
        )}
      />
    </section>
  );
}

/**
 * `?txn=` on a phone or tablet (a shared link, or a window narrowed with the pane open): the same
 * form in U7's sheet or dialog. The URL is its history entry, so the panel adds none; closing it
 * removes `txn` once it has slid out.
 */
export function TransactionPaneSheet({ onClosed, ...props }: PaneProps & { onClosed: () => void }) {
  const [open, setOpen] = useState(true);
  const [dirty, setDirty] = useState(false);
  const { onDirtyChange } = props;
  const onDirty = useCallback(
    (d: boolean) => {
      setDirty(d);
      onDirtyChange(d);
    },
    [onDirtyChange],
  );
  return (
    <ResponsivePanel
      open={open}
      onOpenChange={(o) => {
        if (!o) setOpen(false);
      }}
      dirty={dirty}
      desktop="side"
      history={false}
      onClosed={onClosed}
    >
      <PanelContent className={FORM_PANEL}>
        <PaneBody
          {...props}
          chrome="panel"
          onDone={() => setOpen(false)}
          onDirtyChange={onDirty}
          header={(title) => (
            <PanelHeader className={FORM_HEADER}>
              <PanelTitle className="text-title">{title}</PanelTitle>
            </PanelHeader>
          )}
        />
      </PanelContent>
    </ResponsivePanel>
  );
}
