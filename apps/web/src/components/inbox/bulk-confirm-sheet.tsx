import { INBOX_BATCH_MAX, type Category, type InboxDraft } from '@mm/core';
import { TransactionRowView } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import type { AccountWithBalance } from '@/data';
import { rowFromDraft } from '@/lib/inbox-ui';

/**
 * Confirm all ready (D9, SPEC §6.7 v0.38): the ready items as the rows they become, newest
 * first, at most 25; then one tap records them all, with one Undo.
 */
export function BulkConfirmSheet({
  open,
  onOpenChange,
  items,
  total,
  accounts,
  categories,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The ready items to record (the first 25). */
  items: readonly { key: string; draft: InboxDraft }[];
  /** How many are ready in all, to say when some wait for the next batch. */
  total: number;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  busy: boolean;
  onConfirm: () => void;
}) {
  const n = items.length;
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} detents="medium-large">
      <PanelContent>
        <PanelHeader>
          <PanelTitle>
            Confirm {n} ready {n === 1 ? 'item' : 'items'}
          </PanelTitle>
          <PanelDescription>
            {total > n
              ? `The newest ${INBOX_BATCH_MAX} of ${total}; the rest wait for the next batch. `
              : ''}
            Each is recorded as shown. Undo takes them all back to the Inbox.
          </PanelDescription>
        </PanelHeader>
        <ul className="flex flex-col divide-y rounded-2xl bg-muted/40">
          {items.map((i) => (
            <li key={i.key}>
              <TransactionRowView
                txn={rowFromDraft(i.draft, accounts)}
                accounts={accounts}
                categories={categories}
                testId="bulk-row"
              />
            </li>
          ))}
        </ul>
        <Button
          size="lg"
          className="w-full shrink-0"
          disabled={busy || n === 0}
          onClick={onConfirm}
        >
          {busy ? 'Confirming…' : `Confirm ${n}`}
        </Button>
      </PanelContent>
    </ResponsivePanel>
  );
}
