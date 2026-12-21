/**
 * The Inbox (SPEC §6.7, Phase 9b): each card is one money movement built from captured bank
 * messages. Nothing reaches the ledger until the owner confirms it.
 */
import {
  todayLocal,
  type Category,
  type MessageEventIn,
  type RawMessage,
  type TransactionCreate,
} from '@mm/core';
import {
  localDate,
  mergeCandidates,
  missingFields,
  type InboxDraft,
  type InboxItem,
  type MergeCandidate,
} from '@mm/parsers';
import { ClipboardPasteIcon, InboxIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AccountOptions } from '@/components/account-options';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Label, NativeSelect } from '@/components/ui/input';
import { Badge, Card } from '@/components/ui/misc';
import {
  useAccounts,
  useCategories,
  useConfirmInbox,
  useIgnoreInbox,
  useInboxItems,
  useMergeInbox,
  useRestoreInbox,
  useTransactions,
  type AccountWithBalance,
} from '@/data';
import type { InboxFormState } from '@/routes/transaction-form';
import { categoriesForPicker, categoryPath } from '@/lib/categories';
import { dayLabel, eventTime } from '@/lib/dates';
import { itemEvent, undoEvent, unparsedEvent } from '@/lib/inbox';
import { useMoney } from '@/lib/format';
import { TXN_TYPE_LABEL } from '@/lib/labels';
import { cn } from '@/lib/utils';

const DAY = 86_400_000;

export function InboxPage() {
  const { view, isLoading, error } = useInboxItems();
  const accounts = useAccounts();
  const categories = useCategories();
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
          icon={<InboxIcon className="size-6" />}
          title="Nothing to review"
          action={
            <Button asChild>
              <Link to="/inbox/paste">Paste messages</Link>
            </Button>
          }
        >
          Paste bank SMS here: each money movement waits for you to confirm it.
        </EmptyState>
      ) : null}
      <div className="space-y-3">
        {items.map((item) => (
          <ItemCard
            key={item.key}
            item={item}
            accounts={accounts.data ?? []}
            categories={categories.data ?? []}
            candidates={mergeCandidates(item, nearby.data ?? [])}
          />
        ))}
      </div>
      {others.length > 0 ? <OtherMessages messages={others} /> : null}
    </div>
  );
}

/** The draft as a transaction to create, with the owner's picks. */
function toCreate(d: InboxDraft): TransactionCreate {
  return {
    type: d.type,
    date: d.date,
    accountId: d.accountId!,
    counterAccountId: d.type === 'transfer' ? d.counterAccountId : null,
    amount: d.amount!,
    originalAmount: d.originalAmount,
    originalCurrency: d.originalCurrency,
    categoryId: ['expense', 'income', 'refund'].includes(d.type) ? d.categoryId : null,
    merchant: d.type === 'transfer' ? null : d.merchant,
    note: d.note,
    refNo: d.refNo,
    occurredAt: d.occurredAt,
    utcOffset: d.utcOffset,
    latitude: d.latitude,
    longitude: d.longitude,
    folioId: d.folioId,
    quantity: d.quantity,
  };
}

/** Ignore with Undo in the toast; both are recorded in the decision log (U2). */
function useIgnoreWithUndo() {
  const ignore = useIgnoreInbox();
  const restore = useRestoreInbox();
  return {
    pending: ignore.isPending,
    run: async (ids: string[], event: MessageEventIn, what = 'Ignored') => {
      try {
        await ignore.mutateAsync({ messageIds: ids, event });
        toast.success(what, {
          action: {
            label: 'Undo',
            onClick: () =>
              restore.mutate(
                { messageIds: ids, event: undoEvent(event) },
                {
                  onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not undo'),
                },
              ),
          },
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not ignore');
      }
    },
  };
}

function ItemCard({
  item,
  accounts,
  categories,
  candidates,
}: {
  item: InboxItem;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  candidates: MergeCandidate[];
}) {
  const money = useMoney();
  const navigate = useNavigate();
  const confirm = useConfirmInbox();
  const merge = useMergeInbox();
  const ignore = useIgnoreWithUndo();
  const [open, setOpen] = useState(false);
  // The owner's picks for what the draft lacks.
  const [picks, setPicks] = useState<Partial<InboxDraft>>({});
  const draft: InboxDraft = { ...item.draft, ...picks };
  const missing = missingFields(draft);
  const active = accounts.filter((a) => a.status === 'active' && !a.hideBalance);
  const account = accounts.find((a) => a.id === draft.accountId);
  const counter = accounts.find((a) => a.id === draft.counterAccountId);
  const busy = confirm.isPending || merge.isPending || ignore.pending;
  const text = item.messages.map((m) => m.body).join('\n\n');

  const amount =
    draft.amount !== null
      ? money(draft.amount, account?.currency ?? draft.currency)
      : draft.originalAmount !== null && draft.originalCurrency
        ? money(draft.originalAmount, draft.originalCurrency)
        : '?';
  const title =
    draft.type === 'transfer'
      ? `${account?.name ?? '?'} → ${counter?.name ?? '?'}`
      : draft.merchant || categoryPath(categories, draft.categoryId) || TXN_TYPE_LABEL[draft.type];

  async function doConfirm() {
    try {
      await confirm.mutateAsync({
        messageIds: item.messageIds,
        transaction: toCreate(draft),
        event: itemEvent(item),
      });
      toast.success('Confirmed');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not confirm');
    }
  }
  async function doMerge(transactionId: string) {
    try {
      await merge.mutateAsync({
        messageIds: item.messageIds,
        transactionId,
        occurredAt: draft.occurredAt,
        utcOffset: draft.utcOffset,
        latitude: draft.latitude,
        longitude: draft.longitude,
        event: itemEvent(item),
      });
      toast.success('Merged');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not merge');
    }
  }
  function edit() {
    // The form starts from the card's picks; the event keeps the item's own proposal.
    const state: InboxFormState = {
      inbox: { messageIds: item.messageIds, draft, text, event: itemEvent(item) },
    };
    navigate('/add', { state });
  }

  const picker = (key: 'accountId' | 'counterAccountId', label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${item.key}-${key}`}>{label}</Label>
      <NativeSelect
        id={`${item.key}-${key}`}
        value={draft[key] ?? ''}
        onChange={(e) => setPicks((p) => ({ ...p, [key]: e.target.value || null }))}
      >
        <option value="">Choose an account</option>
        <AccountOptions
          accounts={active.filter((a) =>
            key === 'counterAccountId' ? a.id !== draft.accountId : true,
          )}
          label={(a) => (a.last4 ? `${a.name} ··${a.last4}` : a.name)}
        />
      </NativeSelect>
    </div>
  );
  const categoryPicker = missing.includes('category') ? (
    <CategorySelect
      id={`${item.key}-category`}
      type={draft.type}
      categories={categories}
      value={draft.categoryId}
      onChange={(categoryId) => setPicks((p) => ({ ...p, categoryId }))}
    />
  ) : null;

  return (
    <Card className="space-y-3 p-4" data-testid="inbox-item">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium" data-testid="inbox-title">
            {title}
          </div>
          <div className="text-sm text-muted-foreground" data-testid="inbox-when">
            {TXN_TYPE_LABEL[draft.type]} · {dayLabel(draft.date)}
            {draft.occurredAt ? ` ${eventTime(draft.occurredAt, draft.utcOffset)}` : ''}
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 text-right font-semibold tabular-nums',
            (draft.type === 'income' || draft.type === 'refund') && 'text-income-strong',
            (draft.type === 'transfer' || draft.type === 'investment') && 'text-muted-foreground',
          )}
          data-testid="inbox-amount"
        >
          {amount}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {item.flag === 'not_yours' ? (
          <Badge className="bg-destructive/10 text-destructive" data-testid="inbox-flag">
            Not your account ··{item.digits}
          </Badge>
        ) : item.flag === 'card_closed' ? (
          <Badge className="bg-destructive/10 text-destructive" data-testid="inbox-flag">
            Card ··{item.digits} is closed
          </Badge>
        ) : null}
        {account && draft.type !== 'transfer' ? <Badge>{account.name}</Badge> : null}
        {item.recordedAs ? <Badge>Partly recorded</Badge> : null}
        {item.messages.length > 1 ? <Badge>{item.messages.length} messages</Badge> : null}
      </div>
      {item.why ? <p className="text-sm text-muted-foreground">{item.why}</p> : null}
      {item.suggestIgnore ? (
        <p className="text-sm text-muted-foreground">Probably nothing to record.</p>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'block w-full cursor-pointer rounded-md bg-muted/50 p-2 text-left text-xs whitespace-pre-wrap text-muted-foreground',
          !open && 'line-clamp-2',
        )}
        aria-expanded={open}
        data-testid="inbox-text"
      >
        {text}
      </button>

      {missing.includes('account') || missing.includes('counterAccount') || categoryPicker ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {missing.includes('account') || picks.accountId !== undefined
            ? picker('accountId', draft.type === 'transfer' ? 'From' : 'Account')
            : null}
          {missing.includes('counterAccount') || picks.counterAccountId !== undefined
            ? picker('counterAccountId', 'To')
            : null}
          {categoryPicker}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          onClick={doConfirm}
          disabled={busy || missing.length > 0}
          variant={item.suggestIgnore ? 'outline' : 'default'}
        >
          Confirm
        </Button>
        <Button variant="outline" onClick={edit} disabled={busy}>
          Edit
        </Button>
        {candidates.map((t) => (
          <Button key={t.id} variant="outline" onClick={() => doMerge(t.id)} disabled={busy}>
            Merge with {t.merchant || 'entry'} of {dayLabel(t.date)}
          </Button>
        ))}
        <Button
          variant={item.suggestIgnore ? 'default' : 'ghost'}
          onClick={() => ignore.run(item.messageIds, itemEvent(item))}
          disabled={busy}
        >
          Ignore
        </Button>
      </div>
    </Card>
  );
}

function CategorySelect({
  id,
  type,
  categories,
  value,
  onChange,
}: {
  id: string;
  type: InboxDraft['type'];
  categories: readonly Category[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { groups } = categoriesForPicker(categories, type, []);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Category</Label>
      <NativeSelect id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose a category</option>
        {groups.map((g) => (
          <optgroup key={g.parent.id} label={g.parent.name}>
            <option value={g.parent.id}>{g.parent.name}</option>
            {g.children.map((c) => (
              <option key={c.id} value={c.id}>
                {g.parent.name} › {c.name}
              </option>
            ))}
          </optgroup>
        ))}
      </NativeSelect>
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

/** Messages no template reads: promos, OTPs and new formats (SPEC §6.7). */
function OtherMessages({ messages }: { messages: RawMessage[] }) {
  const navigate = useNavigate();
  const ignore = useIgnoreWithUndo();
  const [open, setOpen] = useState(false);
  const ids = messages.map((m) => m.id);
  return (
    <section>
      <SectionTitle
        action={
          <Button
            variant="ghost"
            size="sm"
            disabled={ignore.pending}
            onClick={() => ignore.run(ids, unparsedEvent(ids), `${ids.length} ignored`)}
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
                      },
                    };
                    navigate('/add', { state });
                  }}
                >
                  Add as transaction
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11"
                  disabled={ignore.pending}
                  onClick={() => ignore.run([m.id], unparsedEvent([m.id]))}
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
