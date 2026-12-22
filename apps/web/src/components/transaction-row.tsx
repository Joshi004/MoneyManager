import {
  UNCATEGORIZED_ID,
  formatQuantity,
  isTradeType,
  type Category,
  type Transaction,
} from '@mm/core';
import { ArrowLeftRightIcon, CoinsIcon, LockIcon, TrendingUpIcon } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { InstitutionLogo } from '@/components/institution-logo';
import { useInstruments, useLockedMonths, type AccountWithBalance } from '@/data';
import { categoryPath } from '@/lib/categories';
import { eventTime } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { transferLabel } from '@/lib/labels';
import { accountName } from '@/lib/transaction-form';
import { cn } from '@/lib/utils';

/**
 * Rows that move money between your own accounts or holdings keep a type icon; the others lead
 * with their category's icon (UX_PLAN.md U3.7).
 */
const TYPE_ICON = {
  transfer: ArrowLeftRightIcon,
  investment: TrendingUpIcon,
  redemption: CoinsIcon,
} as const;

/**
 * What a row shows: a saved transaction, or an Inbox draft as Confirm will save it (UX_PLAN
 * U8.1, `rowFromDraft` in lib/inbox-ui.ts). `amount` is null for a draft that only knows a
 * foreign amount: the row shows that one, marked "est.".
 */
export type RowTxn = Pick<
  Transaction,
  | 'type'
  | 'date'
  | 'accountId'
  | 'counterAccountId'
  | 'currency'
  | 'counterAmount'
  | 'categoryId'
  | 'merchant'
  | 'note'
  | 'occurredAt'
  | 'utcOffset'
  | 'originalAmount'
  | 'originalCurrency'
  | 'amountIsEstimate'
  | 'instrumentId'
  | 'folioId'
  | 'quantity'
  | 'labels'
  | 'source'
> & { amount: number | null };

type RowAccount = Pick<
  AccountWithBalance,
  'id' | 'name' | 'last4' | 'type' | 'institution' | 'currency'
>;

/**
 * An account in a subtitle: its small logo and "HDFC ··4321", as inline text, so a long
 * subtitle ends in an ellipsis inside the name rather than dropping it whole.
 */
function AccountName({ account }: { account: RowAccount | undefined }) {
  if (!account) return <>?</>;
  return (
    <span data-testid="row-account">
      <InstitutionLogo account={account} size={16} className="mr-1 align-[-3px]" />
      {accountName(account)}
    </span>
  );
}

/**
 * A transaction as one row of the ledger (UX_PLAN U3.7): icon, title, time · category · account,
 * labels, and the amount. One renderer for saved transactions and Inbox drafts (U8.1), so an
 * item looks exactly like what Confirm records. A link with `href`, a button with `onClick`,
 * else a plain block.
 */
export function TransactionRowView({
  txn,
  accounts,
  categories,
  locked = false,
  href,
  onClick,
  className,
  testId,
}: {
  txn: RowTxn;
  accounts: readonly RowAccount[];
  categories: readonly Category[];
  locked?: boolean;
  href?: string;
  onClick?: () => void;
  className?: string;
  testId?: string;
}) {
  const money = useMoney();
  const account = accounts.find((a) => a.id === txn.accountId);
  const counter = accounts.find((a) => a.id === txn.counterAccountId);
  const TypeIcon =
    txn.type === 'transfer' || txn.type === 'investment' || txn.type === 'redemption'
      ? TYPE_ICON[txn.type]
      : null;
  const category = categories.find((c) => c.id === (txn.categoryId ?? UNCATEGORIZED_ID));
  const isTransfer = txn.type === 'transfer';
  const isTrade = isTradeType(txn.type);
  // Investments, redemptions and dividends name their instrument (SPEC §6.6); a draft knows only
  // the folio.
  const instruments = useInstruments({
    enabled: txn.instrumentId !== null || txn.folioId !== null,
  });
  const instrument = instruments.data?.find(
    (i) =>
      i.id === txn.instrumentId ||
      (txn.folioId !== null && i.folios.some((f) => f.id === txn.folioId)),
  );
  const folio = instrument?.folios.find((f) => f.id === txn.folioId);

  const title = isTransfer
    ? transferLabel(account?.type, counter?.type)
    : isTrade
      ? (instrument?.name ?? (txn.type === 'investment' ? 'Investment' : 'Redemption'))
      : txn.merchant || categoryPath(categories, txn.categoryId) || 'Uncategorized';
  const accountPart = <AccountName account={account} />;
  const subtitle: ReactNode[] = isTransfer
    ? [
        <Fragment key="t">
          {accountPart} → <AccountName account={counter} />
        </Fragment>,
      ]
    : isTrade
      ? [txn.type === 'investment' ? 'Buy' : 'Sell', folio?.platform, account ? accountPart : null]
      : [
          txn.merchant ? categoryPath(categories, txn.categoryId) : null,
          instrument?.name,
          account ? accountPart : null,
          txn.type === 'refund' ? 'Refund' : null,
        ];
  const parts = subtitle.filter((p) => p !== null && p !== undefined && p !== '');

  // R22: income green, expenses default text, transfers muted; refunds read as money back.
  // Investments and redemptions move money between your own holdings: muted, like transfers.
  const muted = isTransfer || isTrade;
  const positive = txn.type === 'income' || txn.type === 'refund';
  // A draft with only a foreign amount shows that one until the form converts it.
  const onlyForeign = txn.amount === null && txn.originalAmount !== null && txn.originalCurrency;
  const amount =
    txn.amount !== null
      ? money(txn.amount, txn.currency)
      : onlyForeign
        ? money(txn.originalAmount!, txn.originalCurrency!)
        : '?';
  // Second line under the amount: what the merchant charged (a foreign spend), or what arrived
  // (a cross-currency transfer).
  const secondary = onlyForeign
    ? 'est.'
    : txn.originalAmount !== null && txn.originalCurrency
      ? `${txn.originalCurrency} ${money(txn.originalAmount, txn.originalCurrency, { symbol: false, alwaysShowDecimals: true })}${txn.amountIsEstimate ? ' · est.' : ''}`
      : isTransfer && counter && counter.currency !== txn.currency && txn.counterAmount !== null
        ? `→ ${money(txn.counterAmount, counter.currency)}`
        : isTrade
          ? txn.quantity === null
            ? 'units pending'
            : `${formatQuantity(txn.quantity)} ${instrument?.type === 'equity' ? 'shares' : 'units'}`
          : null;

  const body = (
    <>
      {TypeIcon ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <TypeIcon className="size-5" />
        </span>
      ) : (
        <CategoryIcon category={category} all={categories} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 truncate font-medium">
          <span className="truncate" data-testid="row-title">
            {title}
          </span>
          {locked ? (
            <LockIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label="In a locked month"
              data-testid="txn-locked"
            />
          ) : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground" data-testid="row-subtitle">
          {txn.occurredAt ? (
            <span data-testid="txn-time">{eventTime(txn.occurredAt, txn.utcOffset)} · </span>
          ) : null}
          {parts.map((p, i) => (
            <Fragment key={i}>
              {i > 0 ? ' · ' : null}
              {p}
            </Fragment>
          ))}
          {txn.note ? ` · ${txn.note}` : ''}
        </span>
        {txn.labels.length > 0 || txn.source === 'import' ? (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {txn.source === 'import' ? (
              <span
                className="rounded bg-secondary px-1.5 text-xs text-muted-foreground"
                data-testid="txn-imported"
              >
                Imported
              </span>
            ) : null}
            {txn.labels.map((l) => (
              <span
                key={l.id}
                className="rounded-full border px-2 text-xs text-muted-foreground"
                data-testid="txn-label"
              >
                {l.name}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span
          className={cn(
            'block font-medium',
            positive && 'text-income-strong',
            muted && 'text-muted-foreground',
          )}
          data-testid="row-amount"
        >
          {positive ? '+' : muted ? '' : '−'}
          {amount}
        </span>
        {secondary ? (
          <span className="block text-xs text-muted-foreground" data-testid="txn-secondary">
            {secondary}
          </span>
        ) : null}
      </span>
    </>
  );

  const rowClass = cn(
    'flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left',
    (href || onClick) &&
      'cursor-pointer outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50',
    className,
  );
  if (href) {
    return (
      <Link to={href} className={rowClass} data-testid={testId}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={rowClass} data-testid={testId}>
        {body}
      </button>
    );
  }
  return (
    <div className={rowClass} data-testid={testId}>
      {body}
    </div>
  );
}

/** A saved transaction's row: opens it for Edit. */
export function TransactionRow({
  txn,
  accounts,
  categories,
}: {
  txn: Transaction;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
}) {
  const locked = useLockedMonths()(txn.date);
  return (
    <TransactionRowView
      txn={txn}
      accounts={accounts}
      categories={categories}
      locked={locked}
      href={`/transactions/${txn.id}`}
    />
  );
}
