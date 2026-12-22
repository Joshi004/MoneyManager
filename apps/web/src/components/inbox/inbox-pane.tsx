import type { Category } from '@mm/core';
import { useId, useRef, type RefObject } from 'react';
import { TransactionForm } from '@/components/transaction-form/transaction-form';
import type { InboxFormState } from '@/components/transaction-form/use-transaction-form';
import { useInstruments, useTransactions, type AccountWithBalance } from '@/data';

/**
 * The Mac's right pane (UX_PLAN U8.7, SPEC §6.7 v0.38): the selected item in the Add/Edit form,
 * in the page beside the list rather than in a panel over it, so the list and its keys stay
 * usable. Its messages show at the top (From message, open); Ignore, Merge and Confirm at the
 * bottom. The caller keys it by item, so each item starts from its own draft.
 */
export function InboxPane({
  inbox,
  accounts,
  categories,
  paneRef,
  onDone,
  onDirtyChange,
}: {
  inbox: InboxFormState['inbox'];
  accounts: AccountWithBalance[];
  categories: Category[];
  /** The pane, so Enter on the list can submit its form. */
  paneRef?: RefObject<HTMLElement | null>;
  /** Confirmed, merged or ignored: the caller moves to the next item. */
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const titleId = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const instruments = useInstruments();
  // Recently used categories come from the latest transactions, as in the Add form.
  const recent = useTransactions({ limit: 50 });
  return (
    <section
      ref={paneRef}
      aria-labelledby={titleId}
      data-testid="inbox-pane"
      data-panel="inline"
      className="group/panel sticky top-4 flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col overflow-hidden rounded-2xl border bg-card"
    >
      <TransactionForm
        chrome="inline"
        titleId={titleId}
        data={{
          existing: undefined,
          inbox,
          accounts,
          categories,
          instruments: instruments.data ?? [],
        }}
        sourceMessages={[]}
        recentCategoryIds={(recent.data ?? []).map((t) => t.categoryId)}
        amountRef={amountRef}
        onDone={onDone}
        onDirtyChange={onDirtyChange}
      />
    </section>
  );
}
