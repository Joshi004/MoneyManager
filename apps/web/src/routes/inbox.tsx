/**
 * The Inbox (SPEC §6.7, UX_PLAN U8): each item is one money movement built from captured bank
 * messages, shown as the ledger row it will become. Nothing reaches the ledger until the owner
 * confirms it: one at a time, or every ready item at once (D9), each with Undo.
 *
 * Phones and tablets: tapping an item opens the Add form over the page. The Mac (U8.7): the list
 * on the left, the selected item's form on the right (`?item=`), and keys: j/k or the arrows
 * move, Enter confirms, I ignores, ⌘Z undoes. The open form is the item: Confirm on its card saves
 * the form, and its changes survive what is done to other items (SPEC §6.7, v0.62).
 *
 * Confirming an item that may already be recorded asks first: Merge, Add anyway or Cancel.
 */
import {
  INBOX_BATCH_MAX,
  todayLocal,
  type IgnoreReason,
  type InboxDraft,
  type RawMessage,
  type SourceMessage,
  type Transaction,
} from '@mm/core';
import {
  itemStatus,
  localDate,
  mergeCandidates,
  type InboxItem,
  type ItemStatus,
} from '@mm/parsers';
import { CheckCheckIcon, ClipboardPasteIcon, FileSpreadsheetIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { BulkConfirmSheet } from '@/components/inbox/bulk-confirm-sheet';
import { InboxItemCard } from '@/components/inbox/inbox-item-card';
import { PaneLeaveGuard } from '@/components/pane-leave-guard';
import { InboxPane } from '@/components/inbox/inbox-pane';
import { OtherMessages } from '@/components/inbox/other-messages';
import { MergeSheet } from '@/components/inbox/merge-sheet';
import { undoLast, useInboxActions } from '@/components/inbox/use-inbox-actions';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  useAccounts,
  useCategories,
  useFindDuplicates,
  useInboxItems,
  useLockedMonths,
  useTransactions,
} from '@/data';
import type { InboxFormState } from '@/routes/transaction-form';
import { dayLabel, formatDateTime } from '@/lib/dates';
import { inboxKeyFor, isTypingTarget } from '@/lib/hotkeys';
import { itemEvent, unparsedEvent } from '@/lib/inbox';
import { CHANNEL_LABEL } from '@/lib/channel-label';
import { groupByDay, ignoreEvent, keyAfter, selectedIndex, stepKey } from '@/lib/inbox-ui';
import { useLayout } from '@/lib/layout';
import { useAnyPanelOpen } from '@/lib/overlay-open';
import { afterPanelEntry } from '@/lib/use-back-to-close';

const DAY = 86_400_000;

const toSource = (m: RawMessage): SourceMessage => ({
  id: m.id,
  body: m.body,
  sender: m.sender,
  channel: m.channel,
  receivedAt: m.receivedAt,
});

interface Row {
  key: string;
  item: InboxItem;
  /** The item's draft with the owner's picks on its card. */
  draft: InboxDraft;
  candidates: Transaction[];
  status: ItemStatus;
}

/** The item in the form (U8.3): its draft with the card's picks, and its messages. */
function formState(r: Row): InboxFormState['inbox'] {
  return {
    messageIds: r.item.messageIds,
    draft: r.draft,
    text: r.item.messages.map((m) => m.body).join('\n\n'),
    event: itemEvent(r.item),
    messages: r.item.messages.map(toSource),
  };
}

export function InboxPage() {
  const { view, latest, isLoading, error, retry } = useInboxItems();
  const accounts = useAccounts();
  const categories = useCategories();
  const isLocked = useLockedMonths();
  const actions = useInboxActions();
  const navigate = useNavigate();
  const { layout } = useLayout();
  const desktop = layout === 'desktop';
  const [params, setParams] = useSearchParams();
  // The owner's picks on the cards (a category, an account), by item.
  const [picks, setPicks] = useState<Record<string, Partial<InboxDraft>>>({});
  const [bulkOpen, setBulkOpen] = useState(false);

  const items = useMemo(() => (view?.items ?? []).filter((i) => i.messageIds.length > 0), [view]);
  // Existing transactions an item may already be: around the items' dates.
  const range = useMemo(() => {
    const dates = items.map((i) => i.draft.date).sort();
    if (dates.length === 0) return null;
    const shift = (d: string, days: number) =>
      new Date(Date.parse(`${d}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
    return { from: shift(dates[0]!, -2), to: shift(dates[dates.length - 1]!, 2) };
  }, [items]);
  const nearby = useTransactions(
    { from: range?.from, to: range?.to, limit: 1000 },
    { enabled: range !== null },
  );

  const accountList = useMemo(() => accounts.data ?? [], [accounts.data]);
  const rows = useMemo((): Row[] => {
    const currencyOf = (id: string) => accountList.find((a) => a.id === id)?.currency;
    return items.map((item) => {
      const draft: InboxDraft = { ...item.draft, ...picks[item.key] };
      const candidates = mergeCandidates({ draft }, nearby.data ?? []);
      const status = itemStatus(item, draft, {
        candidates: candidates.length,
        currencyOf,
        isLocked,
      });
      return { key: item.key, item, draft, candidates, status };
    });
  }, [items, picks, nearby.data, accountList, isLocked]);
  // Day groups, newest first; j and k follow the same order.
  const groups = useMemo(() => groupByDay(rows), [rows]);
  const keys = useMemo(() => groups.flatMap((g) => g.items.map((r) => r.key)), [groups]);

  // The Mac's selection (U8.7): `?item=`, else the item now where the last selected one was.
  const [anchor, setAnchor] = useState(0);
  const index = desktop ? selectedIndex(keys, params.get('item'), anchor) : -1;
  if (index >= 0 && index !== anchor) setAnchor(index);
  const selected = index >= 0 ? rows.find((r) => r.key === keys[index]) : undefined;
  const selectedKey = selected?.key;
  // The item whose form has unsaved changes. They aren't in its row, so it leaves the batch until
  // it's confirmed there.
  const [dirtyKey, setDirtyKey] = useState<string | null>(null);
  const editedKey = dirtyKey === selectedKey ? selectedKey : undefined;
  const ready = rows.filter((r) => r.status.ready && r.key !== editedKey);
  const batch = ready.slice(0, INBOX_BATCH_MAX);
  // An item to switch to once the owner agrees to discard the pane's changes.
  const [switchTo, setSwitchTo] = useState<string | null>(null);
  const paneRef = useRef<HTMLElement>(null);
  // The item whose row takes the focus once it is selected: moved to by key, or after an action.
  // `focusAsked` runs the effect also when the list has already moved on to it by itself.
  const focusNext = useRef<string | null>(null);
  const [focusAsked, setFocusAsked] = useState(0);
  function focusWhenSelected(key: string | null) {
    focusNext.current = key;
    setFocusAsked((n) => n + 1);
  }

  function select(key: string | null) {
    setDirtyKey(null);
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (key) next.set('item', key);
        else next.delete('item');
        return next;
      },
      { replace: true },
    );
  }
  function requestSelect(key: string) {
    if (key === selectedKey) return;
    if (editedKey !== undefined) setSwitchTo(key);
    else select(key);
  }
  // After Confirm, Merge or Ignore of the selected item: on to the next one, unless the owner has
  // opened another meanwhile (it may have changes by now).
  function advanceFrom(key: string) {
    if (!desktop || key !== selectedKey) return;
    if (new URLSearchParams(window.location.search).get('item') !== params.get('item')) return;
    const next = keyAfter(keys, key);
    // Once the question that led here has left the history (it is still closing).
    afterPanelEntry(() => {
      focusWhenSelected(next);
      select(next);
    });
  }

  // A form with changes keeps its item by name: a new message above it, or another item confirmed,
  // must not open a different one in its place.
  const pinned = params.get('item') === selectedKey;
  const pinSelected = useEffectEvent((key: string) => {
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set('item', key);
        return next;
      },
      { replace: true },
    );
  });
  useEffect(() => {
    if (editedKey !== undefined && !pinned) pinSelected(editedKey);
  }, [editedKey, pinned]);

  const findDuplicates = useFindDuplicates();
  // The item whose Confirm is looking for duplicates, and what it found: the owner then chooses.
  const [checkingKey, setCheckingKey] = useState<string | null>(null);
  const checking = useRef(false);
  const [asked, setAsked] = useState<{ row: Row; matches: Transaction[] } | null>(null);
  const [askOpen, setAskOpen] = useState(false);

  const submitPane = () => paneRef.current?.querySelector('form')?.requestSubmit();

  async function confirmRow(r: Row) {
    // The item open in the form: what the form shows, with its checks.
    if (r.key === selectedKey) {
      submitPane();
      return;
    }
    if (checking.current) return;
    checking.current = true;
    setCheckingKey(r.key);
    try {
      const [matches = []] = await findDuplicates([r.draft]);
      if (matches.length > 0) {
        setAsked({ row: r, matches });
        setAskOpen(true);
        return;
      }
    } finally {
      checking.current = false;
      setCheckingKey(null);
    }
    record(r);
  }
  function mergeRow(r: Row, transactionId: string, done?: () => void) {
    void actions
      .merge({
        messageIds: r.item.messageIds,
        draft: r.draft,
        event: itemEvent(r.item),
        transactionId,
      })
      .then((ok) => {
        if (!ok) return;
        done?.();
        advanceFrom(r.key);
      });
  }
  function record(r: Row) {
    void actions
      .confirm({ messageIds: r.item.messageIds, draft: r.draft, event: itemEvent(r.item) })
      .then((ok) => {
        if (ok) advanceFrom(r.key);
      });
  }
  function ignoreRow(r: Row, reason: IgnoreReason | null) {
    void actions.ignore(r.item.messageIds, ignoreEvent(itemEvent(r.item), reason)).then((ok) => {
      if (ok) advanceFrom(r.key);
    });
  }

  // Phones and tablets: the Add form over the Inbox, filled in.
  function open(r: Row) {
    if (desktop) {
      requestSelect(r.key);
      return;
    }
    const state: InboxFormState = { inbox: formState(r) };
    void navigate('/add', { state });
  }

  // The keys (U8.7): not while typing, nor with a sheet, menu or dialog open.
  const panelOpen = useAnyPanelOpen();
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat || e.isComposing) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')) return;
    const key = inboxKeyFor(
      e,
      isTypingTarget(target),
      panelOpen || switchTo !== null || checkingKey !== null,
    );
    if (key === null) return;
    if (key === 'undo') {
      if (undoLast()) e.preventDefault();
      return;
    }
    if (!desktop || !selected) return;
    if (key === 'next' || key === 'previous') {
      // An arrow stays with a control that uses it (the type's segments).
      if (e.key.startsWith('Arrow') && target?.closest('input, [role=radiogroup]')) return;
      e.preventDefault();
      const next = stepKey(keys, selected.key, key === 'next' ? 1 : -1);
      if (next !== null && next !== selected.key) {
        focusWhenSelected(next);
        requestSelect(next);
      }
    } else if (key === 'confirm') {
      // Enter on a button or link presses it; on the list's row, or nowhere, it confirms the
      // item as the pane shows it.
      const control = target?.closest('button, a, summary, [role=button], [role=radio]');
      if (control && !control.matches('[data-testid="inbox-row"]')) return;
      e.preventDefault();
      submitPane();
    } else {
      e.preventDefault();
      ignoreRow(selected, null);
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  useEffect(() => {
    if (focusNext.current === null || focusNext.current !== selectedKey) return;
    focusNext.current = null;
    document
      .querySelector<HTMLElement>(
        '[data-testid="inbox-item"][data-selected] [data-testid="inbox-row"]',
      )
      ?.focus();
  }, [selectedKey, focusAsked]);

  async function confirmAll() {
    if (checking.current) return;
    checking.current = true;
    const found = await findDuplicates(batch.map((r) => r.draft)).finally(() => {
      checking.current = false;
    });
    // Recorded since the list was loaded: they leave the batch, and the owner sees what is left.
    const n = found.filter((matches) => matches.length > 0).length;
    if (n > 0) {
      toast(`${n} may already be recorded and left the list. Nothing is confirmed yet.`);
      if (n === batch.length) setBulkOpen(false);
      return;
    }
    const ok = await actions.confirmAll(
      batch.map((r) => ({
        messageIds: r.item.messageIds,
        draft: r.draft,
        event: itemEvent(r.item),
      })),
    );
    if (ok) setBulkOpen(false);
  }

  const header = (
    <LargeTitleHeader
      title="Inbox"
      actions={
        <span className="flex items-center gap-2">
          <Button
            asChild
            variant={desktop ? 'outline' : 'ghost'}
            size={desktop ? 'default' : 'icon'}
          >
            <Link to="/statements" aria-label="Import statement">
              <FileSpreadsheetIcon /> {desktop ? 'Import statement' : null}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/inbox/paste">
              <ClipboardPasteIcon /> Paste
            </Link>
          </Button>
        </span>
      }
    />
  );
  if (error) {
    return (
      <div>
        {header}
        <ErrorState error={error} onRetry={retry} />
      </div>
    );
  }
  if (isLoading || !view) {
    return (
      <div>
        {header}
        <LoadingList rows={4} />
      </div>
    );
  }
  const others = view.others;
  const otherIds = others.map((m) => m.id);

  const list = (
    <div className="min-w-0">
      {groups.map((g) => (
        <section key={g.date} aria-label={dayLabel(g.date)}>
          <h2 className="mt-5 mb-2 text-footnote font-semibold text-muted-foreground uppercase">
            {dayLabel(g.date)}
          </h2>
          <ul className="flex flex-col gap-3">
            {g.items.map((r) => (
              <InboxItemCard
                key={r.key}
                item={r.item}
                draft={r.draft}
                status={r.status}
                candidates={r.candidates}
                accounts={accountList}
                categories={categories.data ?? []}
                busy={actions.busy}
                selected={r.key === selectedKey}
                edited={r.key === editedKey}
                checking={r.key === checkingKey}
                onPick={(patch) => setPicks((p) => ({ ...p, [r.key]: { ...p[r.key], ...patch } }))}
                onConfirm={() => void confirmRow(r)}
                onIgnore={(reason) => ignoreRow(r, reason)}
                onOpen={() => open(r)}
                onMerge={(transactionId) => mergeRow(r, transactionId)}
              />
            ))}
          </ul>
        </section>
      ))}

      {others.length > 0 ? (
        <OtherMessages
          messages={others}
          busy={actions.busy}
          onAdd={(m) => {
            const draft = blankDraft(m);
            const state: InboxFormState = {
              inbox: {
                messageIds: [m.id],
                draft,
                text: m.body,
                event: unparsedEvent([m.id], draft),
                messages: [toSource(m)],
              },
            };
            void navigate('/add', { state });
          }}
          onIgnore={(m) => void actions.ignore([m.id], unparsedEvent([m.id]))}
          onIgnoreAll={() =>
            void actions.ignore(otherIds, unparsedEvent(otherIds), `${otherIds.length} ignored`)
          }
        />
      ) : null}
    </div>
  );

  return (
    <div>
      {header}
      {items.length === 0 && others.length === 0 ? (
        <EmptyState
          icon={<CheckCheckIcon className="size-6" />}
          title="All caught up"
          action={
            <Button asChild variant="outline">
              <Link to="/inbox/paste">Paste messages</Link>
            </Button>
          }
        >
          <span data-testid="inbox-latest">
            {latest
              ? `Last message ${formatDateTime(latest.receivedAt)} · ${CHANNEL_LABEL[latest.channel]}`
              : 'Paste bank SMS here: each money movement waits for you to confirm it.'}
          </span>
        </EmptyState>
      ) : null}

      {items.length > 0 ? (
        <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-1 text-subhead text-muted-foreground" data-testid="inbox-counts">
            {items.length} to review · {ready.length} ready
          </p>
          {batch.length > 0 ? (
            <Button size="sm" onClick={() => setBulkOpen(true)} disabled={actions.busy}>
              <CheckCheckIcon aria-hidden /> Confirm {batch.length} ready
            </Button>
          ) : null}
        </div>
      ) : null}

      {selected ? (
        // The Mac (U8.7): the list, and the selected item's form beside it.
        <div className="grid grid-cols-[420px_minmax(0,1fr)] items-start gap-6">
          {list}
          <div className="pt-5">
            <InboxPane
              key={`${selected.key}:${JSON.stringify(picks[selected.key] ?? {})}`}
              inbox={formState(selected)}
              accounts={accountList}
              categories={categories.data ?? []}
              paneRef={paneRef}
              onDone={() => advanceFrom(selected.key)}
              onDirtyChange={(dirty) => setDirtyKey(dirty ? selected.key : null)}
            />
          </div>
        </div>
      ) : (
        list
      )}

      <BulkConfirmSheet
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        items={batch}
        total={ready.length}
        accounts={accountList}
        categories={categories.data ?? []}
        busy={actions.busy}
        onConfirm={() => void confirmAll()}
      />
      {asked ? (
        <MergeSheet
          open={askOpen}
          onOpenChange={setAskOpen}
          draft={asked.row.draft}
          candidates={asked.matches}
          accounts={accountList}
          categories={categories.data ?? []}
          busy={actions.busy}
          onMerge={(id) => mergeRow(asked.row, id, () => setAskOpen(false))}
          onAddAnyway={() => {
            setAskOpen(false);
            record(asked.row);
          }}
        />
      ) : null}
      <Confirm
        open={switchTo !== null}
        onOpenChange={(o) => {
          if (!o) setSwitchTo(null);
        }}
        title="Discard changes?"
        description={ITEM_CHANGES_LOST}
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          select(switchTo);
          setSwitchTo(null);
        }}
      />
      {editedKey !== undefined ? (
        <PaneLeaveGuard path="/inbox" description={ITEM_CHANGES_LOST} />
      ) : null}
    </div>
  );
}

const ITEM_CHANGES_LOST = "What you've changed in this item will be lost.";

/** A blank draft for a message no template reads ("Add as transaction"). */
function blankDraft(m: RawMessage): InboxDraft {
  const offset = m.utcOffset ?? -new Date().getTimezoneOffset();
  return {
    type: 'expense',
    accountId: null,
    counterAccountId: null,
    amount: null,
    currency: 'INR',
    originalAmount: null,
    originalCurrency: null,
    categoryId: null,
    merchant: null,
    note: null,
    refNo: null,
    date: m.channel === 'paste' ? todayLocal() : localDate(Date.parse(m.receivedAt), offset),
    occurredAt: m.channel === 'paste' ? null : m.receivedAt,
    utcOffset: m.channel === 'paste' ? null : offset,
    latitude: m.latitude,
    longitude: m.longitude,
    folioId: null,
    quantity: null,
  };
}
