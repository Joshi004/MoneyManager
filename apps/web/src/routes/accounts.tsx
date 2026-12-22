import { accountsSummary } from '@mm/core';
import { ChevronDownIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { AccountCard } from '@/components/account-card';
import { AccountForm } from '@/components/accounts/account-form';
import { Money } from '@/components/money';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList } from '@/components/ui/grouped-list';
import { WealthSegments } from '@/components/wealth-segments';
import { useAccounts, useSettings, type AccountWithBalance } from '@/data';
import { groupAccounts, groupTotal, type AccountGroup } from '@/lib/accounts';
import { ACCOUNT_GROUP_LABEL } from '@/lib/labels';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

/**
 * Accounts (SPEC §6.1 v0.40, UX_PLAN U10.2): the summary line "Cash · Card debt", then the
 * accounts grouped by type, each group with its subtotal in the base currency (the card group as
 * "Outstanding"), each account a card row opening its page; closed ones in a collapsed section.
 * `?new=1` opens Add account.
 */
export function AccountsPage() {
  const accounts = useAccounts();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const [params, update] = useUrlParams();
  const creating = params.get('new') === '1';
  const setCreating = (open: boolean) => update((p) => setOrDelete(p, 'new', open ? '1' : null));

  const all = accounts.data ?? [];
  const active = all.filter((a) => a.status === 'active');
  const closed = groupAccounts(all.filter((a) => a.status === 'closed')).flatMap((g) => g.accounts);

  const row = (a: AccountWithBalance) => (
    <AccountCard key={a.id} account={a} base={base} to={`/accounts/${a.id}`} />
  );

  return (
    <div>
      <LargeTitleHeader
        title="Accounts"
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> Add
          </Button>
        }
      />
      <WealthSegments />

      {accounts.isPending ? (
        <LoadingList />
      ) : accounts.isLoadingError ? (
        <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="size-6" />}
          title="No accounts yet"
          action={
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> Add account
            </Button>
          }
        >
          Add each bank account, credit card and wallet, plus a "Lent" account for money friends owe
          you.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6 pb-4">
          <Summary accounts={active} base={base} />
          {active.length > 0 ? (
            groupAccounts(active).map((g) => (
              <GroupedList
                key={g.type}
                data-testid={`account-group-${g.type}`}
                title={`${ACCOUNT_GROUP_LABEL[g.type]} (${g.accounts.length})`}
                action={<GroupSubtotal group={g} base={base} />}
              >
                {g.accounts.map(row)}
              </GroupedList>
            ))
          ) : (
            <EmptyState title="No active accounts" />
          )}
          {closed.length > 0 ? (
            <details className="group" data-testid="closed-accounts">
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
      )}

      <AccountForm open={creating} onOpenChange={setCreating} />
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

/** A group's subtotal, read like its accounts: the card group as "Outstanding ₹…". */
function GroupSubtotal({ group, base }: { group: AccountGroup<AccountWithBalance>; base: string }) {
  const total = groupTotal(group);
  if (!total) return null;
  const foreign = group.accounts.some((a) => a.currency !== base && !a.hideBalance);
  return (
    <span data-testid="group-total" className="text-footnote text-muted-foreground tabular-nums">
      {total.label ? `${total.label} ` : ''}
      {foreign ? '≈ ' : ''}
      <Money minor={total.minor} currency={base} />
    </span>
  );
}
