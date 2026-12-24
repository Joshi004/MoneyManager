import type { Category, Transaction } from '@mm/core';
import {
  ArrowLeftRightIcon,
  CircleAlertIcon,
  ClockIcon,
  CoinsIcon,
  LockIcon,
  TrendingUpIcon,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { InstitutionLogo } from '@/components/institution-logo';
import {
  useEntryState,
  useInstruments,
  useLockedMonths,
  useTransaction,
  type AccountWithBalance,
} from '@/data';
import { dayLabel, eventTime } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import {
  opensId,
  owedText,
  rowInstrument,
  rowParts,
  secondaryText,
  type RowAccount,
  type RowTxn,
  type SubtitlePart,
} from '@/lib/transaction-row';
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
 * An account in a subtitle: its small logo and "HDFC ··4321", as inline text, so a long
 * subtitle ends in an ellipsis inside the name rather than dropping it whole.
 */
export function AccountName({ account }: { account: RowAccount | undefined }) {
  if (!account) return <>?</>;
  return (
    <span data-testid="row-account">
      <InstitutionLogo account={account} size={16} className="mr-1 align-[-3px]" />
      {accountName(account)}
    </span>
  );
}

function SubtitlePiece({ part }: { part: SubtitlePart }) {
  if (part.kind === 'text') return <>{part.text}</>;
  if (part.kind === 'account') return <AccountName account={part.account} />;
  return (
    <>
      <AccountName account={part.account} /> → <AccountName account={part.counter} />
    </>
  );
}

/**
 * The small icon after a row's title, one at a time: refused by the server, waiting on this
 * device (Phase 13d), or in a locked month.
 */
export function RowMark({
  entry,
  locked,
}: {
  entry?: 'waiting' | 'rejected' | null | undefined;
  locked: boolean;
}) {
  if (entry === 'rejected') {
    return (
      <CircleAlertIcon
        className="size-3.5 shrink-0 text-destructive"
        aria-label="Not recorded"
        data-testid="txn-rejected"
      />
    );
  }
  const Icon = entry ? ClockIcon : LockIcon;
  return entry || locked ? (
    <Icon
      className="size-3.5 shrink-0 text-muted-foreground"
      aria-label={entry ? 'Waiting to sync' : 'In a locked month'}
      data-testid={entry ? 'txn-waiting' : 'txn-locked'}
    />
  ) : null;
}

/**
 * A transaction as one row of the ledger (UX_PLAN U3.7, U9.1): icon, title, time · category ·
 * account, labels, and the amount; what it shows comes from `rowParts` (lib/transaction-row.ts).
 * One renderer for saved transactions and Inbox drafts (U8.1), so an item looks exactly like what
 * Confirm records. A link with `href`, a button with `onClick`, else a plain block. `showDate`
 * starts the subtitle with the date (the list sorted by amount has no day headers).
 */
export function TransactionRowView({
  txn,
  accounts,
  categories,
  locked = false,
  entry,
  showDate = false,
  pageAccountId,
  payment,
  subtitle,
  href,
  onClick,
  className,
  testId,
  txnId,
}: {
  txn: RowTxn;
  accounts: readonly RowAccount[];
  categories: readonly Category[];
  locked?: boolean;
  /** Waiting on this device, or refused by the server (`useEntryState`). */
  entry?: 'waiting' | 'rejected' | null;
  showDate?: boolean;
  /**
   * The account whose page lists the row: not repeated in the subtitle (U10.3). On an Owed balance
   * the row shows what the entry did to it (v0.63).
   */
  pageAccountId?: string | undefined;
  /** A linked entry's payment: how much it was in all. */
  payment?: Transaction | undefined;
  /** In place of the category, account and note (the statement review's rows). */
  subtitle?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
  testId?: string;
  /** A saved transaction's id (`data-txn-id`), for the list's keys (U9.5). */
  txnId?: string;
}) {
  const money = useMoney();
  // Investments, redemptions and dividends name their instrument (SPEC §6.6); a draft knows only
  // the folio.
  const instruments = useInstruments({
    enabled: txn.instrumentId !== null || txn.folioId !== null,
  });
  const instrument = rowInstrument(txn, instruments.data);
  const row = rowParts(txn, { accounts, categories, instrument, pageAccountId, payment });
  const TypeIcon = row.typeIcon ? TYPE_ICON[row.typeIcon] : null;
  const amount = row.amount ? money(row.amount.minor, row.amount.currency) : '?';
  const secondary = secondaryText(row.secondary, money);

  const body = (
    <>
      {TypeIcon ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <TypeIcon className="size-5" />
        </span>
      ) : (
        <CategoryIcon category={row.category} all={categories} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 truncate font-medium">
          <span className="truncate" data-testid="row-title">
            {row.title}
          </span>
          <RowMark entry={entry} locked={locked} />
        </span>
        <span className="block truncate text-sm text-muted-foreground" data-testid="row-subtitle">
          {showDate ? <span data-testid="txn-date">{dayLabel(txn.date)} · </span> : null}
          {txn.occurredAt ? (
            <span data-testid="txn-time">{eventTime(txn.occurredAt, txn.utcOffset)} · </span>
          ) : null}
          {subtitle ?? (
            <>
              {row.subtitle.map((p, i) => (
                <Fragment key={i}>
                  {i > 0 ? ' · ' : null}
                  <SubtitlePiece part={p} />
                </Fragment>
              ))}
              {row.note ? ` · ${row.note}` : ''}
            </>
          )}
        </span>
        {row.owed ? (
          <span className="block truncate text-sm text-muted-foreground" data-testid="row-owed">
            {owedText(row.owed, money)}
          </span>
        ) : null}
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
            row.tone === 'income' && 'text-income-strong',
            row.tone === 'muted' && 'text-muted-foreground',
          )}
          data-testid="row-amount"
        >
          {row.sign}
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
      <Link to={href} className={rowClass} data-testid={testId} data-txn-id={txnId}>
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

interface SavedRowProps {
  txn: Transaction;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  showDate?: boolean;
  pageAccountId?: string | undefined;
}

/**
 * A saved transaction's row: opens it for Edit. A linked entry (an owed part, on its Owed balance)
 * opens its payment, and says how much that was.
 */
export function TransactionRow(props: SavedRowProps) {
  return props.txn.partOfId ? <LinkedRow {...props} /> : <SavedRow {...props} />;
}

function LinkedRow(props: SavedRowProps) {
  const payment = useTransaction(opensId(props.txn)).data;
  return <SavedRow {...props} payment={payment} />;
}

function SavedRow({
  txn,
  payment,
  ...props
}: SavedRowProps & { payment?: Transaction | undefined }) {
  const id = opensId(txn);
  const locked = useLockedMonths()(txn.date);
  const entry = useEntryState(id);
  return (
    <TransactionRowView
      {...props}
      txn={txn}
      payment={payment}
      locked={locked}
      entry={entry}
      href={`/transactions/${id}`}
      testId="txn-row"
      txnId={id}
    />
  );
}
