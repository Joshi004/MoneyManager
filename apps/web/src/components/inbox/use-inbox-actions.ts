/**
 * The Inbox's actions with their toasts (UX_PLAN U8, SPEC §6.7 v0.38): Confirm, Confirm all
 * ready, Merge and Ignore. Every Confirm and Ignore has Undo in its toast; the last one is also
 * kept for ⌘Z (`undoLast`). Free of `@mm/parsers`, so the Add/Edit form can use it too.
 *
 * The toasts' Undo uses `mutateAsync`: the card that started the action is gone by then, and a
 * mutation's per-call callbacks don't run once its component has unmounted.
 */
import type { InboxDraft, MessageEventIn } from '@mm/core';
import { toast } from 'sonner';
import {
  useConfirmInbox,
  useConfirmManyInbox,
  useIgnoreInbox,
  useMergeInbox,
  useRestoreInbox,
  useUnconfirmInbox,
} from '@/data';
import { draftToCreate, undoEvent } from '@/lib/inbox-ui';

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

// The last action that can be undone, for ⌘Z (Session C). Cleared once used.
let lastUndo: (() => void) | null = null;

/** Undo the last Confirm or Ignore, if it's still there; false when there's nothing to undo. */
export function undoLast(): boolean {
  const undo = lastUndo;
  lastUndo = null;
  undo?.();
  return undo !== null;
}

function toastWithUndo(text: string, undo: () => Promise<void>) {
  const run = () => {
    lastUndo = null;
    void undo();
  };
  lastUndo = run;
  toast.success(text, { action: { label: 'Undo', onClick: run } });
}

/** "Confirmed · Undo": Undo deletes exactly these transactions and returns their messages. */
export function useUndoConfirm() {
  const unconfirm = useUnconfirmInbox();
  return (transactionIds: string[], text: string) =>
    toastWithUndo(text, async () => {
      try {
        await unconfirm.mutateAsync(transactionIds);
        toast.success('Back in the Inbox');
      } catch (e) {
        toast.error(message(e, 'Could not undo'));
      }
    });
}

export interface ItemInput {
  messageIds: string[];
  /** The item's draft with the owner's picks. */
  draft: InboxDraft;
  /** The item's own proposal (itemEvent), for the decision log. */
  event?: MessageEventIn | undefined;
}

export function useInboxActions() {
  const confirmOne = useConfirmInbox();
  const confirmMany = useConfirmManyInbox();
  const mergeInto = useMergeInbox();
  const ignoreMessages = useIgnoreInbox();
  const restore = useRestoreInbox();
  const undoConfirm = useUndoConfirm();

  async function confirm({ messageIds, draft, event }: ItemInput): Promise<boolean> {
    try {
      const txn = await confirmOne.mutateAsync({
        messageIds,
        transaction: draftToCreate(draft),
        ...(event ? { event } : {}),
      });
      undoConfirm([txn.id], 'Confirmed');
      return true;
    } catch (e) {
      toast.error(message(e, 'Could not confirm'));
      return false;
    }
  }

  /** Confirm all ready (D9): at most 25, all or nothing, one Undo for all of them. */
  async function confirmAll(items: readonly ItemInput[]): Promise<boolean> {
    try {
      const { transactionIds } = await confirmMany.mutateAsync({
        items: items.map((i) => ({
          messageIds: i.messageIds,
          transaction: draftToCreate(i.draft),
          ...(i.event ? { event: i.event } : {}),
        })),
      });
      undoConfirm(transactionIds, `${transactionIds.length} confirmed`);
      return true;
    } catch (e) {
      toast.error(message(e, 'Could not confirm'));
      return false;
    }
  }

  /** Link the messages to an existing transaction; it gets their time and place if it has none. */
  async function merge(input: ItemInput & { transactionId: string }): Promise<boolean> {
    const { messageIds, draft, event, transactionId } = input;
    try {
      await mergeInto.mutateAsync({
        messageIds,
        transactionId,
        occurredAt: draft.occurredAt,
        utcOffset: draft.utcOffset,
        latitude: draft.latitude,
        longitude: draft.longitude,
        ...(event ? { event } : {}),
      });
      toast.success('Merged');
      return true;
    } catch (e) {
      toast.error(message(e, 'Could not merge'));
      return false;
    }
  }

  /** Ignore with Undo in the toast; both go to the decision log (U2). */
  async function ignore(
    messageIds: string[],
    event: MessageEventIn | undefined,
    text = 'Ignored',
  ): Promise<boolean> {
    try {
      await ignoreMessages.mutateAsync({ messageIds, ...(event ? { event } : {}) });
      toastWithUndo(text, async () => {
        try {
          await restore.mutateAsync({
            messageIds,
            ...(event ? { event: undoEvent(event) } : {}),
          });
        } catch (e) {
          toast.error(message(e, 'Could not undo'));
        }
      });
      return true;
    } catch (e) {
      toast.error(message(e, 'Could not ignore'));
      return false;
    }
  }

  return {
    confirm,
    confirmAll,
    merge,
    ignore,
    busy:
      confirmOne.isPending ||
      confirmMany.isPending ||
      mergeInto.isPending ||
      ignoreMessages.isPending,
  };
}
