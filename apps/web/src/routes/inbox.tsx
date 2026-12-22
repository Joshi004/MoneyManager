/**
 * The Inbox (SPEC §6.7, UX_PLAN U8): each item is one money movement built from captured bank
 * messages, shown as the ledger row it will become. Nothing reaches the ledger until the owner
 * confirms it: one at a time, or every ready item at once (D9), each with Undo.
 */
import {
  INBOX_BATCH_MAX,
  todayLocal,
  type InboxDraft,
  type RawMessage,
  type SourceMessage,
} from '@mm/core';
import { itemStatus, localDate, mergeCandidates, type InboxItem } from '@mm/parsers';
import { CheckCheckIcon, ClipboardPasteIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BulkConfirmSheet } from '@/components/inbox/bulk-confirm-sheet';
import { InboxItemCard } from '@/components/inbox/inbox-item-card';
import { useInboxActions } from '@/components/inbox/use-inbox-actions';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import {
  useAccounts,
  useCategories,
  useInboxItems,
  useLockedMonths,
  useTransactions,
} from '@/data';
import type { InboxFormState } from '@/routes/transaction-form';
import { dayLabel, formatDateTime } from '@/lib/dates';
import { itemEvent, unparsedEvent } from '@/lib/inbox';
import { CHANNEL_LABEL, groupByDay, ignoreEvent } from '@/lib/inbox-ui';

const DAY = 86_400_000;

const toSource = (m: RawMessage): SourceMessage => ({
  id: m.id,
  body: m.body,
  sender: m.sender,
  channel: m.channel,
  receivedAt: m.receivedAt,
});

export function InboxPage() {
  const { view, latest, isLoading, error } = useInboxItems();
  const accounts = useAccounts();
  const categories = useCategories();
  const isLocked = useLockedMonths();
  const actions = useInboxActions();
  const navigate = useNavigate();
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
  const rows = useMemo(() => {
    const currencyOf = (id: string) => accountList.find((a) => a.id === id)?.currency;
    return items.map((item) => {
      const draft: InboxDraft = { ...item.draft, ...picks[item.key] };
      const candidates = mergeCandidates(item, nearby.data ?? []);
      const status = itemStatus(item, draft, {
        candidates: candidates.length,
        currencyOf,
        isLocked,
      });
      return { key: item.key, item, draft, candidates, status };
    });
  }, [items, picks, nearby.data, accountList, isLocked]);
  const ready = rows.filter((r) => r.status.ready);
  const batch = ready.slice(0, INBOX_BATCH_MAX);

  function open(
    item: InboxItem,
    draft: InboxDraft,
    candidates: InboxFormState['inbox']['candidates'],
  ) {
    // The form starts from the card's picks; the event keeps the item's own proposal.
    const state: InboxFormState = {
      inbox: {
        messageIds: item.messageIds,
        draft,
        text: item.messages.map((m) => m.body).join('\n\n'),
        event: itemEvent(item),
        messages: item.messages.map(toSource),
        candidates,
      },
    };
    void navigate('/add', { state });
  }

  async function confirmAll() {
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
        <Button asChild variant="outline">
          <Link to="/inbox/paste">
            <ClipboardPasteIcon /> Paste
          </Link>
        </Button>
      }
    />
  );
  if (error) {
    return (
      <div>
        {header}
        <ErrorState error={error} />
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

      {groupByDay(rows).map((g) => (
        <section key={g.date} aria-label={dayLabel(g.date)}>
          <h2 className="mt-5 mb-2 text-footnote font-semibold tracking-wide text-muted-foreground uppercase">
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
                onPick={(patch) => setPicks((p) => ({ ...p, [r.key]: { ...p[r.key], ...patch } }))}
                onConfirm={() =>
                  void actions.confirm({
                    messageIds: r.item.messageIds,
                    draft: r.draft,
                    event: itemEvent(r.item),
                  })
                }
                onIgnore={(reason) =>
                  void actions.ignore(r.item.messageIds, ignoreEvent(itemEvent(r.item), reason))
                }
                onOpen={() => open(r.item, r.draft, r.candidates)}
                onMerge={(transactionId) =>
                  void actions.merge({
                    messageIds: r.item.messageIds,
                    draft: r.draft,
                    event: itemEvent(r.item),
                    transactionId,
                  })
                }
              />
            ))}
          </ul>
        </section>
      ))}

      {others.length > 0 ? <OtherMessages messages={others} /> : null}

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
    </div>
  );
}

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

/** Messages no template reads: promos, OTPs and new formats (SPEC §6.7). Restyled in U8.8. */
function OtherMessages({ messages }: { messages: RawMessage[] }) {
  const navigate = useNavigate();
  const actions = useInboxActions();
  const [open, setOpen] = useState(false);
  const ids = messages.map((m) => m.id);
  return (
    <section>
      <SectionTitle
        action={
          <Button
            variant="ghost"
            size="sm"
            disabled={actions.busy}
            onClick={() => void actions.ignore(ids, unparsedEvent(ids), `${ids.length} ignored`)}
          >
            Ignore all
          </Button>
        }
      >
        <button
          type="button"
          className="min-h-11 cursor-pointer"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          Other messages ({messages.length})
        </button>
      </SectionTitle>
      {open ? (
        <Card className="divide-y">
          {messages.map((m) => (
            <div key={m.id} className="space-y-2 p-3" data-testid="inbox-other">
              <p className="text-xs whitespace-pre-wrap text-muted-foreground">{m.body}</p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11"
                  onClick={() => {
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
                >
                  Add as transaction
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11"
                  disabled={actions.busy}
                  onClick={() => void actions.ignore([m.id], unparsedEvent([m.id]))}
                >
                  Ignore
                </Button>
              </div>
            </div>
          ))}
        </Card>
      ) : null}
    </section>
  );
}
