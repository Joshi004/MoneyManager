import { accountsSummary } from '@mm/core';
import { ChevronDownIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Outlet, useMatch, useNavigate, useSearchParams } from 'react-router';
import { AccountCard } from '@/components/account-card';
import { AccountForm } from '@/components/lazy-panels';
import { GroupSubtotal } from '@/components/accounts/group-subtotal';
import { OwedRows } from '@/components/accounts/owed-rows';
import { Money } from '@/components/money';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList } from '@/components/ui/grouped-list';
import { WealthSegments } from '@/components/wealth-segments';
import { useAccounts, useSettings, type AccountWithBalance } from '@/data';
import { groupAccounts } from '@/lib/accounts';
import { ACCOUNT_GROUP_LABEL } from '@/lib/labels';
import { useLayout } from '@/lib/layout';
import { useAccountKeys } from '@/lib/use-account-keys';
import { afterPanelEntry } from '@/lib/use-back-to-close';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

/**
 * Accounts (SPEC §6.1 v0.40, UX_PLAN U10.2–U10.3): the summary line "Cash · Card debt", then the
 * accounts grouped by type, each group with its subtotal in the base currency (the card group as
 * "Outstanding"), each account a card row opening its page; settled Owed balances (v0.63) and
 * closed accounts are collapsed.
 * `?new=1` opens Add account.
 *
 * The route `accounts` renders `AccountsLayout` over its two children, the list (index) and an
 * account's page (`:id`). Phones and tablets show one at a time (the account page is pushed); the
 * Mac shows the list on the left and the selected account on the right, the list staying mounted
 * (and scrolled) while the selection changes.
 */
export function AccountsLayout() {
  const { layout } = useLayout();
  return layout === 'desktop' ? <AccountsTwoPane /> : <Outlet />;
}

/** `/accounts`: the list on phones and tablets; on the Mac, the right pane with nothing chosen. */
export function AccountsPage() {
  const { layout } = useLayout();
  if (layout === 'desktop') {
    return (
      <EmptyState icon={<WalletIcon className="size-6" />} title="No account selected">
        Choose an account to see its balance, trend and transactions.
      </EmptyState>
    );
  }
  return <AccountsListPage />;
}

/** `?new=1`: Add account, open over the list (and over an account's page on the Mac). */
function useCreating() {
  const [params, update] = useUrlParams();
  const creating = params.get('new') === '1';
  const setCreating = (open: boolean) => update((p) => setOrDelete(p, 'new', open ? '1' : null));
  return [creating, setCreating] as const;
}

function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <PlusIcon /> Add
    </Button>
  );
}

function AccountsListPage() {
  const [creating, setCreating] = useCreating();
  return (
    <div>
      <LargeTitleHeader
        title="Accounts"
        actions={<AddButton onClick={() => setCreating(true)} />}
      />
      <WealthSegments />
      <AccountsBody selectedId={null} onAdd={() => setCreating(true)} />
      <AccountForm open={creating} onOpenChange={setCreating} />
    </div>
  );
}

/**
 * The Mac (UX_PLAN U10.3, decision 8): the list in a sticky pane of its own scroll, the account
 * (or "No account selected") beside it. A row click pushes `/accounts/:id`; `j`/`k` and ↑/↓
 * replace it, so Back leaves the walk through the list in one step. A new account is selected.
 */
function AccountsTwoPane() {
  const accounts = useAccounts();
  const navigate = useNavigate();
  const match = useMatch('/accounts/:id');
  const selectedId = match?.params.id ?? null;
  const [creating, setCreating] = useCreating();
  const listRef = useRef<HTMLDivElement>(null);
  useAccountKeys({
    listRef,
    selectedId,
    onSelect: (id) => void navigate(`/accounts/${id}`, { replace: true }),
  });
  const none = accounts.isSuccess && accounts.data.length === 0;

  return (
    <div>
      <LargeTitleHeader
        title="Accounts"
        actions={<AddButton onClick={() => setCreating(true)} />}
      />
      {none ? (
        <AccountsBody selectedId={null} onAdd={() => setCreating(true)} />
      ) : (
        <div className="grid grid-cols-[420px_minmax(0,1fr)] items-start gap-6">
          <div
            ref={listRef}
            data-testid="accounts-list-pane"
            className="sticky top-4 max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto overscroll-contain px-1 pt-1"
          >
            <AccountsBody selectedId={selectedId} onAdd={() => setCreating(true)} />
          </div>
          <div className="min-w-0 pt-1">
            <Outlet />
          </div>
        </div>
      )}
      <AccountForm
        open={creating}
        onOpenChange={setCreating}
        // Select the new account once Add's history entry is gone (Back then returns here).
        onSaved={(a) => afterPanelEntry(() => void navigate(`/accounts/${a.id}`))}
      />
    </div>
  );
}

/** The summary, the groups and the closed accounts; `selectedId` marks the account beside them. */
function AccountsBody({ selectedId, onAdd }: { selectedId: string | null; onAdd: () => void }) {
  const accounts = useAccounts();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const all = accounts.data ?? [];
  const active = all.filter((a) => a.status === 'active');
  const closed = groupAccounts(all.filter((a) => a.status === 'closed')).flatMap((g) => g.accounts);

  // The closed section opens by itself when the selected account is (or becomes) closed.
  const [closedOpen, setClosedOpen] = useState(false);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const selectedClosed = closed.some((a) => a.id === selectedId) ? selectedId : null;
  if (selectedClosed !== openedFor) {
    setOpenedFor(selectedClosed);
    if (selectedClosed !== null) setClosedOpen(true);
  }

  const row = (a: AccountWithBalance) => (
    <AccountCard
      key={a.id}
      account={a}
      base={base}
      to={`/accounts/${a.id}`}
      current={a.id === selectedId}
    />
  );

  useScrollToGroup(accounts.isSuccess);

  if (accounts.isPending) return <LoadingList />;
  if (accounts.isLoadingError)
    return <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />;
  if (all.length === 0)
    return (
      <EmptyState
        icon={<WalletIcon className="size-6" />}
        title="No accounts yet"
        action={
          <Button onClick={onAdd}>
            <PlusIcon /> Add account
          </Button>
        }
      >
        Add each bank account, credit card and wallet. Someone who owes you gets a balance under
        Owed with their first entry.
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-6 pb-4">
      <Summary accounts={active} base={base} />
      {active.length > 0 ? (
        groupAccounts(active).map((g) => (
          <GroupedList
            key={g.type}
            data-testid={`account-group-${g.type}`}
            className="scroll-mt-20"
            title={`${ACCOUNT_GROUP_LABEL[g.type]} (${g.accounts.length})`}
            action={<GroupSubtotal group={g} base={base} />}
          >
            {g.type === 'lent' ? (
              <OwedRows accounts={g.accounts} selectedId={selectedId} row={row} />
            ) : (
              g.accounts.map(row)
            )}
          </GroupedList>
        ))
      ) : (
        <EmptyState title="No active accounts" />
      )}
      {closed.length > 0 ? (
        <details
          className="group"
          data-testid="closed-accounts"
          open={closedOpen}
          onToggle={(e) => setClosedOpen(e.currentTarget.open)}
        >
          <summary
            data-base-ui-swipe-ignore
            className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 text-footnote font-medium text-muted-foreground uppercase outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:px-3 [&::-webkit-details-marker]:hidden"
          >
            Closed accounts ({closed.length})
            <ChevronDownIcon
              aria-hidden
              className="size-4 transition-transform duration-fast group-open:rotate-180"
            />
          </summary>
          <GroupedList className="mt-1.5">{closed.map(row)}</GroupedList>
        </details>
      ) : null}
    </div>
  );
}

/**
 * "Cash ₹8,42,000 · Card debt ₹38,500" (SPEC §6.1, v0.40): bank, wallet and cash accounts, and
 * what the cards owe, in the base currency; "≈" when a foreign account is in them, and a note
 * for accounts without a rate.
 */
function Summary({ accounts, base }: { accounts: AccountWithBalance[]; base: string }) {
  const s = accountsSummary(accounts, base);
  const hasCash = accounts.some((a) => ['bank', 'wallet', 'cash'].includes(a.type));
  const hasCards = accounts.some((a) => a.type === 'credit_card');
  if (!hasCash && !hasCards) return null;
  const approx = s.approximate ? '≈ ' : '';
  const n = s.unconverted.length;
  return (
    <div data-testid="accounts-summary" className="flex flex-col gap-0.5 px-4 pointer-fine:px-3">
      <p className="flex flex-wrap items-baseline gap-x-2 text-subhead text-muted-foreground">
        {hasCash ? (
          <span>
            Cash{' '}
            <span className="font-semibold text-foreground">
              {approx}
              <Money minor={s.cash} currency={base} />
            </span>
          </span>
        ) : null}
        {hasCash && hasCards ? <span aria-hidden>·</span> : null}
        {hasCards ? (
          <span>
            Card debt{' '}
            <span className="font-semibold text-foreground">
              {approx}
              <Money minor={s.cardDebt} currency={base} />
            </span>
          </span>
        ) : null}
      </p>
      {n > 0 ? (
        <p className="text-footnote text-muted-foreground">
          {n === 1
            ? '1 account has no exchange rate yet and isn’t counted.'
            : `${n} accounts have no exchange rate yet and aren’t counted.`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * `?group=<type>` (Net worth's class rows, UX_PLAN U11.3): once the list has loaded, scroll that
 * group into view, once per visit.
 */
function useScrollToGroup(ready: boolean) {
  const [params] = useSearchParams();
  const group = params.get('group');
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !group || done.current === group) return;
    done.current = group;
    document
      .querySelector(`[data-testid="account-group-${CSS.escape(group)}"]`)
      ?.scrollIntoView({ block: 'start' });
  }, [ready, group]);
}
