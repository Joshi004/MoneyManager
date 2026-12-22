import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { InstitutionLogo } from '@/components/institution-logo';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import type { AccountWithBalance } from '@/data';
import { groupAccounts } from '@/lib/accounts';
import { useMoney } from '@/lib/format';
import { ACCOUNT_GROUP_LABEL, ACCOUNT_TYPE_LABEL } from '@/lib/labels';
import { accountName } from '@/lib/transaction-form';
import { cn } from '@/lib/utils';

type PickAccount = Pick<
  AccountWithBalance,
  | 'id'
  | 'name'
  | 'type'
  | 'currency'
  | 'status'
  | 'hideBalance'
  | 'institution'
  | 'last4'
  | 'balance'
>;

/**
 * The account a transaction uses, as a chip: its logo and name (UX_PLAN U7). Its accessible name
 * says what it is and what's chosen ("Account: HDFC ··4321"); it opens the AccountSheet.
 */
export function AccountChip({
  label,
  account,
  onClick,
  invalid = false,
  describedBy,
  disabled,
}: {
  /** "Account", "From", "To", "Paid from" or "Received in". */
  label: string;
  account: PickAccount | undefined;
  onClick: () => void;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      aria-haspopup="dialog"
      className={cn(
        'flex h-11 max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-full border bg-card pr-3 pl-1.5 text-subhead outline-none transition-colors duration-fast hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 pointer-fine:h-9',
        !account && 'pl-3.5 text-muted-foreground',
        invalid && 'border-destructive',
      )}
    >
      {account ? <InstitutionLogo account={account} size={24} /> : null}
      <span className="flex min-w-0 flex-col items-start leading-tight">
        <span className="text-caption text-muted-foreground">
          {label}
          <span className="sr-only">:</span>
        </span>
        <span className="max-w-full truncate font-medium text-foreground">
          {account ? accountName(account) : 'Choose'}
        </span>
      </span>
      <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/**
 * Pick an account (UX_PLAN U7.2): the last one used first, then every account grouped by type
 * (SPEC §6.1, v0.24) with its logo, last 4 digits and balance. A sheet on phones, a dialog
 * elsewhere. U10 swaps the rows for its account cards.
 */
export function AccountSheet({
  open,
  onOpenChange,
  title,
  accounts,
  value,
  lastUsedId,
  onSelect,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Account", "From", "To"… */
  title: string;
  /** The accounts that can be picked (the form leaves out closed and hidden-balance ones). */
  accounts: readonly PickAccount[];
  value: string;
  lastUsedId?: string | null;
  onSelect: (id: string) => void;
  /** Once it has closed (the Transactions list applies its filter then, U9.3). */
  onClosed?: () => void;
}) {
  const money = useMoney();
  const last = accounts.find((a) => a.id === lastUsedId);
  const groups = groupAccounts(accounts.filter((a) => a.id !== last?.id));

  function pick(id: string) {
    onSelect(id);
    onOpenChange(false);
  }

  const row = (a: PickAccount) => (
    <Row
      key={a.id}
      icon={<InstitutionLogo account={a} size={32} />}
      title={a.name}
      detail={[
        a.last4 ? `··${a.last4}` : null,
        a.status === 'closed' ? 'Closed' : ACCOUNT_TYPE_LABEL[a.type],
        a.currency,
      ]
        .filter(Boolean)
        .join(' · ')}
      chevron={false}
      onClick={() => pick(a.id)}
      value={
        <span className="flex items-center gap-2">
          {a.hideBalance ? null : (
            <span className="text-subhead text-muted-foreground tabular-nums">
              {money(a.balance, a.currency)}
            </span>
          )}
          {a.id === value ? (
            <CheckIcon aria-label="Selected" className="size-5 text-primary" />
          ) : (
            <span aria-hidden className="size-5" />
          )}
        </span>
      }
    />
  );

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={onOpenChange}
      detents="medium-large"
      {...(onClosed ? { onClosed } : {})}
    >
      <PanelContent>
        <PanelHeader>
          <PanelTitle>{title}</PanelTitle>
          <PanelDescription className="sr-only">Pick the account.</PanelDescription>
        </PanelHeader>
        {accounts.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">No other account.</p>
        ) : null}
        {last ? <GroupedList title="Last used">{row(last)}</GroupedList> : null}
        {groups.map((g) => (
          <GroupedList key={g.type} title={ACCOUNT_GROUP_LABEL[g.type]}>
            {g.accounts.map(row)}
          </GroupedList>
        ))}
      </PanelContent>
    </ResponsivePanel>
  );
}
