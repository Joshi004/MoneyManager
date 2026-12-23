/**
 * The Inbox's actions with their toasts (UX_PLAN U8, SPEC §6.7 v0.38): Confirm, Confirm all
 * ready, Merge and Ignore. Every Confirm and Ignore has Undo in its toast; the last one is also
 * kept for ⌘Z (`undoLast`). Free of `@mm/parsers`, so the Add/Edit form can use it too.
 *
 * Confirm and Ignore also work offline (Phase 13e): they wait in the outbox, the toast says so, and
 * Undo then drops them here instead of asking the server. The rest needs a connection.
 *
 * The toasts' Undo uses `mutateAsync`: the card that started the action is gone by then, and a
 * mutation's per-call callbacks don't run once its component has unmounted.
 */
import type { InboxDraft, MessageEventIn } from '@mm/core';
import { toast } from 'sonner';
import {
  ApiError,
  useConfirmInbox,
  useConfirmManyInbox,
  useIgnoreInbox,
  useMergeInbox,
  useRestoreInbox,
  useUnconfirmInbox,
  withdrawEntry,
  type SaveResult,
} from '@/data';
import { draftToCreate, undoEvent } from '@/lib/inbox-ui';
import { hereText } from '@/lib/sync';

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

/** `done`, or where it is while it waits (`queued`), with Undo. */
function toastWithUndo(done: string, queued: boolean, undo: () => Promise<unknown>) {
  const run = () => {
    lastUndo = null;
    undo().then(
      () => toast.success('Back in the Inbox'),
      (e: unknown) => {
        // Without a connection nothing was undone: it can be tried again.
        const retry = e instanceof ApiError && e.status === 0;
        if (retry) lastUndo ??= run;
        toast.error(message(e, 'Could not undo'), {
          ...(retry ? { action: { label: 'Try again', onClick: run } } : {}),
        });
      },
    );
  };
  lastUndo = run;
  const action = { label: 'Undo', onClick: run };
  if (queued) toast(hereText(done), { action });
  else toast.success(done, { action });
}

/** "Confirmed · Undo": Undo deletes exactly that transaction and returns its messages. */
export function useConfirmedToast() {
  const unconfirm = useUnconfirmInbox();
  return ({ id, queued }: SaveResult) =>
    toastWithUndo('Confirmed', queued, async () => {
      if (!(await withdrawEntry(id))) await unconfirm.mutateAsync([id]);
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
  const unconfirm = useUnconfirmInbox();
  const confirmedToast = useConfirmedToast();

  async function confirm({ messageIds, draft, event }: ItemInput): Promise<boolean> {
    try {
      const saved = await confirmOne.mutateAsync({
        messageIds,
        transaction: draftToCreate(draft),
        ...(event ? { event } : {}),
      });
      confirmedToast(saved);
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
      toastWithUndo(`${transactionIds.length} confirmed`, false, () =>
        unconfirm.mutateAsync(transactionIds),
      );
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
      const { id, queued } = await ignoreMessages.mutateAsync({
        messageIds,
        ...(event ? { event } : {}),
      });
      toastWithUndo(text, queued, async () => {
        if (await withdrawEntry(id)) return;
        await restore.mutateAsync({
          messageIds,
          ...(event ? { event: undoEvent(event) } : {}),
        });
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
