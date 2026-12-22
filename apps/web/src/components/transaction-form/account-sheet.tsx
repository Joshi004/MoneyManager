import { ChevronDownIcon } from 'lucide-react';
import { AccountCard, type CardAccount } from '@/components/account-card';
import { InstitutionLogo } from '@/components/institution-logo';
import { GroupedList } from '@/components/ui/grouped-list';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { useSettings } from '@/data';
import { groupAccounts } from '@/lib/accounts';
import { ACCOUNT_GROUP_LABEL } from '@/lib/labels';
import { accountName } from '@/lib/transaction-form';
import { cn } from '@/lib/utils';

type PickAccount = CardAccount;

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
 * (SPEC §6.1, v0.24), each an `AccountCard` row (U10.5): logo, institution and last 4 digits,
 * the balance ("Outstanding" on cards, "≈ ₹…" under a foreign one). A sheet on phones, a dialog
 * elsewhere.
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
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const last = accounts.find((a) => a.id === lastUsedId);
  const groups = groupAccounts(accounts.filter((a) => a.id !== last?.id));

  function pick(id: string) {
    onSelect(id);
    onOpenChange(false);
  }

  // The account cards of U10, with a check on the chosen one.
  const row = (a: PickAccount, showType = false) => (
    <AccountCard
      key={a.id}
      account={a}
      base={base}
      showType={showType}
      selected={a.id === value}
      onClick={() => pick(a.id)}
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
        {last ? <GroupedList title="Last used">{row(last, true)}</GroupedList> : null}
        {groups.map((g) => (
          <GroupedList key={g.type} title={ACCOUNT_GROUP_LABEL[g.type]}>
            {g.accounts.map((a) => row(a))}
          </GroupedList>
        ))}
      </PanelContent>
    </ResponsivePanel>
  );
}
