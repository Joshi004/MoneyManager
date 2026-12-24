/**
 * What waits on this device (SPEC §7.4; Phase 13d): entries the server refused, with the reason and
 * what can be done, then those still to be sent, and Sync now. A sheet on the phone, a dialog on
 * the Mac. Opened from the banner, More and ⌘K; loaded the first time (app-status.tsx).
 */
import type { Category } from '@mm/core';
import {
  CircleCheckIcon,
  MessageSquareOffIcon,
  RefreshCwIcon,
  Trash2Icon,
  Undo2Icon,
} from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { TransactionRowView } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import {
  addAsNew,
  ApiError,
  currentOps,
  discardEntry,
  formatUpdatedAgo,
  retryEntry,
  useAccounts,
  useCategories,
  useInstruments,
  useMessages,
  useOutboxStatus,
  useRestoreInbox,
  useSessionExpired,
  useSyncStatus,
  withdrawEntry,
  type AccountWithBalance,
} from '@/data';
import { useMoney } from '@/lib/format';
import { reasonFor } from '@/lib/sync';
import { discardQuestion, messageText, syncItems, type SyncItem } from '@/lib/sync-items';
import { owedText, rowInstrument, rowParts } from '@/lib/transaction-row';
import { cn } from '@/lib/utils';

const KIND_TEXT: Record<SyncItem['kind'], string> = {
  create: 'New',
  update: 'Edited',
  delete: 'To be deleted',
  confirm: 'From a message',
  ignore: 'To be ignored',
};

export default function SyncSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { entries, sending } = useOutboxStatus();
  const { online, fetching, updatedAt, now, refresh } = useSyncStatus();
  const expired = useSessionExpired();
  const accounts = useAccounts().data ?? [];
  const categories = useCategories().data ?? [];
  const instruments = useInstruments().data;
  const messagesOf = useMessages();
  const restore = useRestoreInbox();
  const money = useMoney();
  const navigate = useNavigate();
  // The entry whose Retry (or other action) is running: it keeps its place in the list meanwhile.
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<SyncItem | null>(null);

  const items = syncItems(entries);
  const attention = items.filter((i) => i.refused !== null || i.id === busy);
  const waiting = items.filter((i) => !attention.includes(i));
  const unreachable = online && entries.some((op) => op.error?.code === 'NETWORK');
  const working = sending || fetching;

  /** "₹420 · Groceries", "AED 300.00 · Dinner · AED 200.00 owed by Test Co". */
  function nameOf({ row, kind, messageIds }: SyncItem): string {
    if (kind === 'ignore') return messageText(messagesOf(messageIds));
    if (!row) return 'this entry';
    const instrument = rowInstrument(row, instruments);
    const { title, owed } = rowParts(row, { accounts, categories, instrument });
    const parts = [money(row.amount, row.currency), title];
    return [...parts, ...(owed ? [owedText(owed, money)] : [])].join(' · ');
  }

  async function run(item: SyncItem, action: () => Promise<void>) {
    setBusy(item.id);
    try {
      await action();
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.message : "This device couldn't store the change. Try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  const retry = (item: SyncItem) =>
    run(item, async () => {
      const { opId } = item.refused!;
      await retryEntry(opId);
      const still = currentOps().find((op) => op.opId === opId && op.state === 'rejected');
      if (still) toast.error(reasonFor(still));
    });

  /** Drops an entry; an ignore the server already has is taken back there. */
  const drop = (item: SyncItem) =>
    run(item, async () => {
      if (item.kind !== 'ignore') await discardEntry(item.discard.opId);
      else if (!(await withdrawEntry(item.id))) {
        await restore.mutateAsync({ messageIds: item.messageIds });
      }
    });

  async function edit(item: SyncItem) {
    // Takes the sheet's place in history, so Back from the form returns to the page (as ⌘K does).
    await navigate(`/transactions/${item.id}`, { replace: true });
    onOpenChange(false);
  }

  const status = expired
    ? 'Log in again to send them.'
    : !online
      ? 'You’re offline. Entries are sent once you’re connected, while the app is open.'
      : unreachable
        ? 'The server can’t be reached. The app keeps trying while it is open.'
        : 'Entries are sent while the app is open.';

  const row = (item: SyncItem, onClick?: () => void) => (
    <EntryRow
      item={item}
      message={item.kind === 'ignore' ? messageText(messagesOf(item.messageIds)) : null}
      accounts={accounts}
      categories={categories}
      onClick={onClick}
    />
  );
  const question = asking && discardQuestion(asking, nameOf(asking));

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange}>
      <PanelContent className="gap-0 overflow-hidden p-0">
        <PanelHeader className="px-5 pt-7 pb-3">
          <PanelTitle>Sync</PanelTitle>
          <PanelDescription>
            {items.length > 0 || !online ? status : 'Everything is sent.'}
            {updatedAt === null ? null : ` Updated ${formatUpdatedAgo(updatedAt, now)}.`}
          </PanelDescription>
        </PanelHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5">
          {attention.length > 0 ? (
            <Group title="Needs attention" testId="sync-attention">
              {attention.map((item) => (
                <li key={item.id} className="px-1 py-1.5" data-testid="sync-entry">
                  {row(item)}
                  <div className="space-y-2.5 pr-2 pb-1.5 pl-15">
                    {item.refused ? (
                      <p className="text-sm font-medium text-destructive">
                        {reasonFor(item.refused)}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      {item.gone ? (
                        <Button
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void run(item, () => addAsNew(item.refused!.opId))}
                        >
                          Add as new
                        </Button>
                      ) : (
                        <>
                          {item.canEdit ? (
                            <Button
                              size="sm"
                              disabled={busy !== null}
                              onClick={() => void edit(item)}
                            >
                              Edit
                            </Button>
                          ) : null}
                          {item.canRetry ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy !== null}
                              onClick={() => void retry(item)}
                            >
                              {busy === item.id ? 'Sending…' : 'Retry'}
                            </Button>
                          ) : null}
                        </>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() =>
                          // Keeping a transaction or message loses nothing, so it isn't asked.
                          item.keeps ? void drop(item) : setAsking(item)
                        }
                      >
                        {!item.keeps
                          ? 'Discard'
                          : item.kind === 'delete'
                            ? 'Keep transaction'
                            : 'Keep in the Inbox'}
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </Group>
          ) : null}

          {waiting.length > 0 ? (
            <Group title="Waiting" testId="sync-waiting">
              {waiting.map((item) => (
                <li key={item.id} className="flex items-center gap-1 p-1" data-testid="sync-entry">
                  <div className="min-w-0 flex-1">
                    {row(item, item.canEdit ? () => void edit(item) : undefined)}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy !== null}
                    aria-label={`${
                      !item.keeps
                        ? 'Discard'
                        : item.kind === 'delete'
                          ? 'Keep'
                          : 'Keep in the Inbox:'
                    } ${nameOf(item)}`}
                    className="text-muted-foreground"
                    onClick={() => (item.keeps ? void drop(item) : setAsking(item))}
                  >
                    {item.keeps ? <Undo2Icon aria-hidden /> : <Trash2Icon aria-hidden />}
                  </Button>
                </li>
              ))}
            </Group>
          ) : null}

          {items.length === 0 ? (
            <p className="flex items-center gap-2 rounded-2xl bg-card p-4 text-sm in-data-panel:border">
              <CircleCheckIcon aria-hidden className="size-5 shrink-0 text-income-strong" />
              Nothing is waiting on this device.
            </p>
          ) : null}
        </div>

        <div className="border-t px-5 pt-3 pb-5 [[data-panel=sheet]_&]:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px)+3rem)]">
          <Button
            size="lg"
            className="w-full"
            disabled={!online || expired || working}
            onClick={() => void refresh()}
          >
            <RefreshCwIcon aria-hidden className={cn(working && 'animate-spin')} />
            {!online ? 'Offline' : working ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>

        <Confirm
          open={asking !== null}
          onOpenChange={(o) => {
            if (!o) setAsking(null);
          }}
          title={question?.title ?? ''}
          description={question?.description}
          confirmLabel="Discard"
          destructive
          onConfirm={() => {
            const item = asking;
            setAsking(null);
            if (item) void drop(item);
          }}
        />
      </PanelContent>
    </ResponsivePanel>
  );
}

function Group({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid={testId} className="space-y-1.5">
      <h3 id={id} className="px-2 text-footnote font-medium text-muted-foreground uppercase">
        {title}
      </h3>
      <ul role="list" className="divide-y rounded-2xl border bg-card">
        {children}
      </ul>
    </section>
  );
}

/** The entry as its list shows it, with its day and what it is (new, edited, to be deleted). */
function EntryRow({
  item,
  message,
  accounts,
  categories,
  onClick,
}: {
  item: SyncItem;
  /** An ignore: what its messages say. */
  message: string | null;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  onClick?: (() => void) | undefined;
}) {
  if (message !== null) {
    // Lined up with the transactions' rows: the icon's column, then the text.
    return (
      <div className="flex items-start gap-3 px-2 py-2">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <MessageSquareOffIcon aria-hidden className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm break-words">{message}</span>
          <span className="block text-footnote text-muted-foreground">{KIND_TEXT.ignore}</span>
        </span>
      </div>
    );
  }
  if (!item.row) {
    return <p className="px-2 py-2 text-sm font-medium">{KIND_TEXT[item.kind]}</p>;
  }
  return (
    <div>
      <TransactionRowView
        txn={item.row}
        accounts={accounts}
        categories={categories}
        entry={item.refused ? 'rejected' : 'waiting'}
        showDate
        {...(onClick ? { onClick } : {})}
      />
      <p className="px-2 pb-1 pl-15 text-footnote text-muted-foreground">{KIND_TEXT[item.kind]}</p>
    </div>
  );
}
