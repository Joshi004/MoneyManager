import type { Category } from '@mm/core';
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
 * item may already be recorded, Merge, beside Confirm. Both close the form when done.
 */
export function InboxFormActions({
  inbox,
  accounts,
  categories,
  disabled,
  onDone,
}: {
  inbox: InboxFormState['inbox'];
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  disabled: boolean;
  onDone: () => void;
}) {
  const actions = useInboxActions();
  const [merging, setMerging] = useState(false);
  const candidates = inbox.candidates ?? [];
  const busy = disabled || actions.busy;
  // Decided from the form: the event says the editor was open.
  const event = inbox.event ? { ...inbox.event, editorOpened: true } : undefined;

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
            draft={inbox.draft}
            candidates={candidates}
            accounts={accounts}
            categories={categories}
            busy={busy}
            onMerge={(transactionId) =>
              void actions
                .merge({ messageIds: inbox.messageIds, draft: inbox.draft, event, transactionId })
                .then((ok) => {
                  if (ok) {
                    setMerging(false);
                    onDone();
                  }
                })
            }
          />
        </>
      ) : null}
    </div>
  );
}
