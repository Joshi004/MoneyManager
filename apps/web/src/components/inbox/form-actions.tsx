import type { Category, InboxDraft, Transaction } from '@mm/core';
import { CopyIcon } from 'lucide-react';
import { useState } from 'react';
import type { InboxFormState } from '@/components/transaction-form/use-transaction-form';
import { Button } from '@/components/ui/button';
import type { AccountWithBalance } from '@/data';
import { ignoreEvent } from '@/lib/inbox-ui';
import { IgnoreButton } from './ignore-button';
import { MergeSheet } from './merge-sheet';
import { useInboxActions } from './use-inbox-actions';

/**
 * The Add form's footer for an Inbox item (UX_PLAN U8.3): Ignore (with its reasons) and, when the
 * item may already be recorded, Merge, beside Confirm. Both close the form when done. Also the
 * question Confirm asks about such an item (SPEC §6.7, v0.62).
 */
export function InboxFormActions({
  inbox,
  draft,
  candidates,
  asked,
  onCloseAsked,
  onAddAnyway,
  accounts,
  categories,
  disabled,
  onDone,
}: {
  inbox: InboxFormState['inbox'];
  /** The item as the form would save it. */
  draft: InboxDraft;
  /** Existing transactions it may already be. */
  candidates: readonly Transaction[];
  /** What Confirm found, and whether it is asking about it. */
  asked: { open: boolean; matches: readonly Transaction[] };
  onCloseAsked: () => void;
  onAddAnyway: () => void;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  disabled: boolean;
  onDone: () => void;
}) {
  const actions = useInboxActions();
  const [merging, setMerging] = useState(false);
  const busy = disabled || actions.busy;
  // Decided from the form: the event says the editor was open.
  const event = inbox.event ? { ...inbox.event, editorOpened: true } : undefined;

  function merge(transactionId: string, close: () => void) {
    void actions
      .merge({ messageIds: inbox.messageIds, draft: inbox.draft, event, transactionId })
      .then((ok) => {
        if (!ok) return;
        close();
        onDone();
      });
  }

  return (
    <div className="flex gap-2">
      <IgnoreButton
        size="default"
        disabled={busy}
        onIgnore={(reason) =>
          void actions
            .ignore(inbox.messageIds, event ? ignoreEvent(event, reason) : undefined)
            .then((ok) => {
              if (ok) onDone();
            })
        }
      />
      {candidates.length > 0 ? (
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            className="flex-1"
            onClick={() => setMerging(true)}
          >
            <CopyIcon aria-hidden /> Merge
          </Button>
          <MergeSheet
            open={merging}
            onOpenChange={setMerging}
            draft={draft}
            candidates={candidates}
            accounts={accounts}
            categories={categories}
            busy={busy}
            onMerge={(id) => merge(id, () => setMerging(false))}
          />
        </>
      ) : null}
      <MergeSheet
        open={asked.open}
        onOpenChange={(open) => {
          if (!open) onCloseAsked();
        }}
        draft={draft}
        candidates={asked.matches}
        accounts={accounts}
        categories={categories}
        busy={busy}
        onMerge={(id) => merge(id, onCloseAsked)}
        onAddAnyway={onAddAnyway}
      />
    </div>
  );
}
