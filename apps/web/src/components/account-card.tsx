import { CheckIcon } from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { Money } from '@/components/money';
import { Row } from '@/components/ui/grouped-list';
import { useSettings, type AccountWithBalance } from '@/data';
import { accountAmount, accountDetail, cardAmount } from '@/lib/accounts';
import { heroLook } from '@/lib/institution-logo';
import { ACCOUNT_TYPE_LABEL } from '@/lib/labels';
import { cn } from '@/lib/utils';

/** What an account card draws: the list's accounts, or a picker's. */
export type CardAccount = Pick<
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
> & {
  cards?: AccountWithBalance['cards'];
  baseBalance?: number | null;
  closedOn?: string | null;
};

export type AccountCardDensity = 'row' | 'tile' | 'hero';

/**
 * One account, drawn the same way wherever accounts appear (UX_PLAN U10.1, SPEC §6.1 v0.40): its
 * logo, name, institution and last 4 digits, and its balance in its own currency with the
 * base-currency value under a foreign one; a credit card shows "Outstanding ₹X" (or "In credit"),
 * an Owed balance "Owes you AED 200.00", "You owe AED 50.00" or "Settled" (v0.63), without the
 * institution and digits it doesn't have.
 * - `row`: a `GroupedList` row (lists and pickers); `selected` draws a picker's check, `current`
 *   marks the account shown beside the list.
 * - `tile`: a bordered card for grids.
 * - `hero`: the top of the account's page, in the institution's colour (card-shaped for a credit
 *   card), or a plain card for cash, lent and other assets.
 * The logo is decorative: every accessible name comes from the visible text.
 */
export function AccountCard({
  account,
  density = 'row',
  base,
  to,
  onClick,
  selected,
  current,
  showType = false,
  bare,
  className,
}: {
  account: CardAccount;
  density?: AccountCardDensity;
  /** The base currency; the settings' when left out. */
  base?: string;
  to?: string;
  onClick?: () => void;
  /** A picker's check: true on the chosen account, false on the others (room kept). */
  selected?: boolean;
  current?: boolean;
  /** The type first in the second line (a picker's "Last used" row). */
  showType?: boolean;
  bare?: boolean;
  className?: string;
}) {
  const settings = useSettings();
  const baseCurrency = base ?? settings.data?.baseCurrency ?? 'INR';
  if (density === 'hero') return <HeroCard account={account} base={baseCurrency} />;
  if (density === 'tile') {
    return (
      <TileCard
        account={account}
        base={baseCurrency}
        to={to}
        onClick={onClick}
        className={className}
      />
    );
  }
  const closed = account.status === 'closed';
  return (
    <Row
      icon={<InstitutionLogo account={account} size={32} />}
      title={<span className={cn(closed && 'text-muted-foreground')}>{account.name}</span>}
      detail={accountDetail(account, { type: showType, base: baseCurrency }) || undefined}
      chevron={selected === undefined ? undefined : false}
      {...(to ? { to } : {})}
      {...(onClick ? { onClick } : {})}
      {...(current ? { current } : {})}
      {...(bare ? { bare } : {})}
      {...(className ? { className } : {})}
      value={
        <span className="flex items-center gap-2">
          <AccountAmount account={account} base={baseCurrency} muted={closed} />
          {selected === undefined ? null : selected ? (
            <CheckIcon aria-label="Selected" className="size-5 shrink-0 text-primary" />
          ) : (
            <span aria-hidden className="size-5 shrink-0" />
          )}
        </span>
      }
    />
  );
}

/**
 * The amount block: "Outstanding" over a card's figure, the native balance (a negative bank
 * balance in red), and "≈ ₹…" in the base currency under a foreign one ("No rate yet" without a
 * rate). Nothing for an account whose balance is hidden, nor for a settled Owed balance in a list.
 */
export function AccountAmount({
  account,
  base,
  size = 'row',
  muted = false,
  onBrand = false,
}: {
  account: CardAccount;
  base: string;
  size?: 'row' | 'tile' | 'hero';
  muted?: boolean;
  /** White text on the institution's colour (the hero). */
  onBrand?: boolean;
}) {
  if (account.hideBalance) return null;
  const amount = accountAmount(account);
  const isCard = account.type === 'credit_card';
  const owed = account.type === 'lent';
  const settled = owed && account.balance === 0;
  // A row and a tile have the word under the name (`accountDetail`): "Test Co, Owes you AED 200".
  if (settled && size !== 'hero') return null;
  const word = owed && size !== 'hero' ? null : amount.label;
  const foreign = account.currency !== base;
  const secondary = cn(
    size === 'hero' ? 'text-footnote' : 'text-caption',
    onBrand ? 'text-white' : 'text-muted-foreground',
  );
  return (
    <span
      data-testid="account-amount"
      className={cn(
        'flex min-w-0 flex-col leading-tight tabular-nums',
        size === 'hero' ? 'items-start' : 'items-end text-right',
      )}
    >
      {word ? (
        <span
          className={
            owed
              ? cn(settled ? 'text-large-title' : 'text-title', 'font-semibold tracking-tight')
              : secondary
          }
        >
          {word}
        </span>
      ) : null}
      {settled ? null : (
        <span
          className={cn(
            size === 'row' && 'font-medium',
            size === 'tile' && 'text-title font-semibold',
            size === 'hero' && 'text-large-title font-bold tracking-tight',
          )}
        >
          <Money
            minor={amount.minor}
            currency={account.currency}
            className={cn(
              muted && 'text-muted-foreground',
              !onBrand && !muted && amount.label === null && amount.minor < 0 && 'text-destructive',
            )}
          />
        </span>
      )}
      {foreign && !settled ? (
        <span className={secondary}>
          {account.baseBalance == null ? (
            'No rate yet'
          ) : (
            <>
              ≈{' '}
              <Money
                minor={
                  owed
                    ? Math.abs(account.baseBalance)
                    : cardAmount(isCard, account.baseBalance).minor
                }
                currency={base}
              />
            </>
          )}
        </span>
      ) : null}
    </span>
  );
}

const BADGE = 'shrink-0 rounded-full px-2 py-0.5 text-caption font-medium whitespace-nowrap';

function TileCard({
  account,
  base,
  to,
  onClick,
  className,
}: {
  account: CardAccount;
  base: string;
  to: string | undefined;
  onClick: (() => void) | undefined;
  className: string | undefined;
}) {
  const closed = account.status === 'closed';
  const detail = accountDetail(account, { base });
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <InstitutionLogo account={account} size={40} />
        <span className={cn(BADGE, 'bg-muted text-muted-foreground')}>
          {ACCOUNT_TYPE_LABEL[account.type]}
        </span>
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cn('truncate font-medium', closed && 'text-muted-foreground')}>
          {account.name}
        </span>
        {detail ? (
          <span className="truncate text-subhead text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      <span className="mt-auto flex">
        <AccountAmount account={account} base={base} size="tile" muted={closed} />
      </span>
    </>
  );
  const cls = cn(
    'flex min-h-40 min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 text-left text-card-foreground [&_[data-testid=account-amount]]:items-start [&_[data-testid=account-amount]]:text-left',
    (to ?? onClick) &&
      'cursor-pointer outline-none transition-colors duration-fast hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50',
    className,
  );
  if (to) {
    return (
      <Link to={to} className={cls} data-testid="account-tile">
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls} data-testid="account-tile">
        {body}
      </button>
    );
  }
  return (
    <div className={cls} data-testid="account-tile">
      {body}
    </div>
  );
}

function HeroCard({ account, base }: { account: CardAccount; base: string }) {
  const look = heroLook(account);
  const closed = account.status === 'closed';
  // A closed account's hero is neutral: the card colour, its logo, name and balance muted (U16).
  const brand = look.kind === 'brand' && !closed;
  const isCard = account.type === 'credit_card';
  const style: React.CSSProperties | undefined = brand
    ? { backgroundColor: look.color }
    : undefined;
  const badge = cn(
    BADGE,
    brand ? 'border border-white text-white' : 'bg-muted text-muted-foreground',
  );
  return (
    <div
      data-testid="account-hero"
      data-look={closed ? 'closed' : look.kind}
      style={style}
      className={cn(
        'flex w-full min-w-0 flex-col gap-4 rounded-3xl p-5 shadow-sm',
        brand ? 'text-white' : 'border bg-card text-card-foreground',
        isCard && 'aspect-[1.586] max-w-[360px] justify-between',
      )}
    >
      <div className="flex items-center gap-3">
        <InstitutionLogo
          account={account}
          size={40}
          className={cn(brand && 'rounded-xl ring-1 ring-white/70')}
        />
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-footnote font-semibold tracking-wider uppercase',
            !brand && 'text-muted-foreground',
          )}
        >
          {account.type === 'lent' ? null : account.institution?.trim()}
        </span>
        <span className={badge}>{ACCOUNT_TYPE_LABEL[account.type]}</span>
        {closed ? <span className={badge}>Closed</span> : null}
      </div>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span
          className={cn('truncate text-headline font-semibold', closed && 'text-muted-foreground')}
        >
          {account.name}
        </span>
        {account.last4 && account.type !== 'lent' ? (
          <span className={cn('shrink-0 tabular-nums', !brand && 'text-muted-foreground')}>
            ··{account.last4}
          </span>
        ) : null}
      </div>
      {account.hideBalance ? null : (
        <AccountAmount account={account} base={base} size="hero" onBrand={brand} muted={closed} />
      )}
    </div>
  );
}
