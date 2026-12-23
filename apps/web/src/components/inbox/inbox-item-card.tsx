import type { Category, IgnoreReason, InboxDraft, Transaction } from '@mm/core';
import type { InboxItem, ItemStatus } from '@mm/parsers';
import { ArchiveXIcon } from 'lucide-react';
import { useState } from 'react';
import { SwipeRow } from '@/components/swipe-row';
import { AccountSheet } from '@/components/transaction-form/account-sheet';
import { TransactionRowView } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import type { AccountWithBalance } from '@/data';
import { quickFixFor, rowFromDraft } from '@/lib/inbox-ui';
import { cn } from '@/lib/utils';
import { CategorySheet } from './category-sheet';
import { IgnoreButton } from './ignore-button';
import { MergeSheet } from './merge-sheet';
import { StatusChips } from './status-chips';

type Sheet = 'category' | 'account' | 'counterAccount' | 'merge' | null;

/**
 * One Inbox item (UX_PLAN U8.1–U8.4): the ledger row it will become, drawn by the ledger's own
 * renderer from the draft Confirm saves; chips for what's missing or unusual; Ignore and Confirm.
 * Tapping the row opens the Add form filled in (Review). One missing account or category is
 * fixed on the card through its sheet. Swiping the card away ignores it.
 */
export function InboxItemCard({
  item,
  draft,
  status,
  candidates,
  accounts,
  categories,
  busy,
  selected = false,
  edited = false,
  checking = false,
  onPick,
  onConfirm,
  onIgnore,
  onOpen,
  onMerge,
}: {
  item: Pick<InboxItem, 'digits' | 'messages' | 'suggestIgnore'>;
  /** The item's draft with the owner's picks on the card. */
  draft: InboxDraft;
  status: ItemStatus;
  /** Existing transactions it may already be (Possible duplicate). */
  candidates: readonly Transaction[];
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  busy: boolean;
  /** The item shown in the Mac's form pane (U8.7). */
  selected?: boolean;
  /** The form pane has unsaved changes to it: Confirm saves those, and nothing is fixed here. */
  edited?: boolean;
  /** Confirm is looking for duplicates. */
  checking?: boolean;
  onPick: (patch: Partial<InboxDraft>) => void;
  onConfirm: () => void;
  onIgnore: (reason: IgnoreReason | null) => void;
  onOpen: () => void;
  onMerge: (transactionId: string) => void;
}) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const fix = edited ? null : quickFixFor(status.missing);
  const row = rowFromDraft(draft, accounts);
  const pickable = accounts.filter((a) => a.status === 'active' && !a.hideBalance);
  const name = draft.merchant || (draft.type === 'transfer' ? 'transfer' : 'item');
  // Confirm needs nothing missing; a locked month can't take it. An edited form says so itself.
  const canConfirm = edited || (status.missing.length === 0 && !status.warnings.includes('locked'));

  return (
    <li
      className={cn(
        'overflow-hidden rounded-2xl bg-card pointer-fine:border',
        selected && 'ring-2 ring-primary',
      )}
      data-testid="inbox-item"
      data-ready={status.ready || undefined}
      data-selected={selected || undefined}
      aria-current={selected || undefined}
    >
      <SwipeRow
        label={name}
        fullSwipe
        menu={false}
        actions={[
          {
            label: 'Ignore',
            icon: <ArchiveXIcon />,
            destructive: true,
            onAction: () => onIgnore(null),
          },
        ]}
      >
        <div className="flex flex-col gap-1 bg-card px-1 pt-1 pb-3">
          <TransactionRowView
            txn={row}
            accounts={accounts}
            categories={categories}
            onClick={onOpen}
            testId="inbox-row"
          />
          <div className="flex flex-wrap items-center gap-2 px-2">
            <StatusChips
              item={item}
              status={status}
              quickFix={fix}
              edited={edited}
              onFix={fix ? () => setSheet(fix) : undefined}
              onMerge={candidates.length > 0 ? () => setSheet('merge') : undefined}
            />
            <div className="ml-auto flex shrink-0 gap-2">
              <IgnoreButton onIgnore={onIgnore} disabled={busy} primary={item.suggestIgnore} />
              {canConfirm || fix ? (
                <Button
                  size="sm"
                  disabled={busy || !canConfirm}
                  aria-busy={checking || undefined}
                  className="aria-busy:opacity-60"
                  variant={item.suggestIgnore ? 'outline' : 'default'}
                  onClick={onConfirm}
                >
                  Confirm
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={busy} onClick={onOpen}>
                  Review
                </Button>
              )}
            </div>
          </div>
        </div>
      </SwipeRow>

      <CategorySheet
        open={sheet === 'category'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        type={draft.type}
        categories={categories}
        value={draft.categoryId}
        onSelect={(categoryId) => onPick({ categoryId })}
      />
      <AccountSheet
        open={sheet === 'account' || sheet === 'counterAccount'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        title={sheet === 'counterAccount' ? 'To' : draft.type === 'transfer' ? 'From' : 'Account'}
        accounts={
          sheet === 'counterAccount' ? pickable.filter((a) => a.id !== draft.accountId) : pickable
        }
        value={(sheet === 'counterAccount' ? draft.counterAccountId : draft.accountId) ?? ''}
        onSelect={(id) => {
          onPick(sheet === 'counterAccount' ? { counterAccountId: id } : { accountId: id });
          setSheet(null);
        }}
      />
      {candidates.length > 0 ? (
        <MergeSheet
          open={sheet === 'merge'}
          onOpenChange={(open) => {
            if (!open) setSheet(null);
          }}
          draft={draft}
          candidates={candidates}
          accounts={accounts}
          categories={categories}
          busy={busy}
          onMerge={(id) => {
            setSheet(null);
            onMerge(id);
          }}
        />
      ) : null}
    </li>
  );
}
