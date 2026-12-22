import type { Category, InboxDraft, Transaction } from '@mm/core';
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
import { useLockedMonths } from '@/data';
import { mergeAdds, rowFromDraft } from '@/lib/inbox-ui';

/**
 * Merge, with both sides shown first (UX_PLAN U8.3): the message as it would be recorded, and
 * each existing transaction it may already be. The existing one keeps its amount and category.
 */
export function MergeSheet({
  open,
  onOpenChange,
  draft,
  candidates,
  accounts,
  categories,
  busy,
  onMerge,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: InboxDraft;
  candidates: readonly Transaction[];
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  busy: boolean;
  onMerge: (transactionId: string) => void;
}) {
  const isLocked = useLockedMonths();
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} detents="medium-large">
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Merge with an existing transaction?</PanelTitle>
          <PanelDescription>
            The message is linked to the transaction you already have, instead of adding another.
          </PanelDescription>
        </PanelHeader>
        <section className="flex flex-col gap-1">
          <h3 className="text-footnote font-medium text-muted-foreground uppercase">
            This message
          </h3>
          <div className="rounded-2xl bg-muted/60">
            <TransactionRowView
              txn={rowFromDraft(draft, accounts)}
              accounts={accounts}
              categories={categories}
              testId="merge-draft"
            />
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-footnote font-medium text-muted-foreground uppercase">
            Already recorded
          </h3>
          {candidates.map((t) => (
            <div
              key={t.id}
              className="flex flex-col gap-2 rounded-2xl border p-2"
              data-testid="merge-candidate"
            >
              <TransactionRowView
                txn={t}
                accounts={accounts}
                categories={categories}
                locked={isLocked(t.date)}
              />
              <div className="flex items-center gap-3 px-2 pb-1">
                <p className="flex-1 text-footnote text-muted-foreground">{mergeAdds(draft, t)}</p>
                <Button size="sm" disabled={busy} onClick={() => onMerge(t.id)}>
                  Merge
                </Button>
              </div>
            </div>
          ))}
        </section>
      </PanelContent>
    </ResponsivePanel>
  );
}
