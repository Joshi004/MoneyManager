import type { Category, Transaction } from '@mm/core';
import { ArrowDownIcon, ArrowLeftRightIcon, CoinsIcon, TrendingUpIcon } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { Link, type To } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { AccountName, RowMark } from '@/components/transaction-row';
import { useEntryState, useInstruments, useTransaction, type AccountWithBalance } from '@/data';
import { dayLabel, eventTime } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { opensId, owedText, rowInstrument, rowParts, secondaryText } from '@/lib/transaction-row';
import { dayTotal, type LedgerDay, type ListMeasure, type ListSort } from '@/lib/transactions-list';
import { cn } from '@/lib/utils';

const TYPE_ICON = {
  transfer: ArrowLeftRightIcon,
  investment: TrendingUpIcon,
  redemption: CoinsIcon,
} as const;

const TOTAL_PREFIX = { spent: 'spent', refund: 'refunded', income: 'income' } as const;

// The columns: when · description · category · account · amount. The table is its own
// container: with the pane open it is narrower, and Account, then Category, step aside.
const GRID =
  'grid grid-cols-[auto_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] @max-[760px]:grid-cols-[auto_minmax(0,2fr)_minmax(0,1.2fr)_auto] @max-[560px]:grid-cols-[auto_minmax(0,1fr)_auto]';
const SPAN = 'col-span-full grid grid-cols-subgrid';
const CELL = 'min-w-0 px-2';
const ACCOUNT_CELL = '@max-[760px]:hidden';
const CATEGORY_CELL = '@max-[560px]:hidden';

export interface LedgerRowLinks {
  /** Where a row's link goes: the list with `txn=<id>`. */
  to: (id: string) => To;
  /** Opening a row from the list: push (the first), or replace (switching the open pane). */
  replace: boolean;
  state: unknown;
  /** A plain click on a row; call `preventDefault` to stop it (unsaved changes in the pane). */
  onClick: (e: MouseEvent, id: string) => void;
}

/**
 * The Mac's ledger (UX_PLAN U9.5, decision 10): a grid of row links, not a `<table>` (a `<tr>`
 * can't be a link). Each row is one link laid out on the grid's columns (subgrid), so middle-click,
 * Enter and focus work and a screen reader reads a row as one item. Sorted by date it keeps the
 * day groups with their sticky headers and totals; sorted by amount it is flat and the first
 * column shows each row's date. The column headers **Date** and **Amount** sort.
 */
export function LedgerTable({
  days,
  flat,
  sort,
  onSort,
  measure,
  baseCurrency,
  accounts,
  categories,
  isLocked,
  selectedId,
  links,
  pageAccountId,
}: {
  days: LedgerDay<Transaction>[];
  /** The list sorted by amount (used when `sort` is `amount`). */
  flat: Transaction[];
  sort: ListSort;
  onSort: (sort: ListSort) => void;
  measure: ListMeasure;
  baseCurrency: string;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  isLocked: (date: string) => boolean;
  selectedId: string;
  links: LedgerRowLinks;
  /** The Owed balance the list is filtered by: rows show what each entry did to it (v0.63). */
  pageAccountId?: string | undefined;
}) {
  const row = (t: Transaction, showDate: boolean) => {
    const props: LedgerRowProps = {
      txn: t,
      accounts,
      categories,
      locked: isLocked(t.date),
      showDate,
      selected: opensId(t) === selectedId,
      links,
      pageAccountId,
    };
    return t.partOfId ? (
      <LinkedLedgerRow key={t.id} {...props} />
    ) : (
      <LedgerRow key={t.id} {...props} />
    );
  };
  return (
    <div className="@container" data-testid="ledger-table">
      <div className={cn(GRID, 'rounded-2xl border bg-card pb-1 text-sm')}>
        <div
          className={cn(
            SPAN,
            'sticky top-0 z-20 h-9 items-center rounded-t-2xl border-b bg-card text-footnote font-medium text-muted-foreground',
          )}
        >
          <div className={cn(CELL, 'pl-4')}>
            <SortButton active={sort === 'date'} onClick={() => onSort('date')}>
              Date
            </SortButton>
          </div>
          <div className={cn(CELL, 'pl-[3.125rem]')}>Description</div>
          <div className={cn(CELL, CATEGORY_CELL)}>Category</div>
          <div className={cn(CELL, ACCOUNT_CELL)}>Account</div>
          <div className={cn(CELL, 'pr-4 text-right')}>
            <SortButton active={sort === 'amount'} onClick={() => onSort('amount')} end>
              Amount
            </SortButton>
          </div>
        </div>
        {sort === 'amount' ? (
          <div className={SPAN} aria-label="Transactions by amount" role="group">
            {flat.map((t) => row(t, true))}
          </div>
        ) : (
          days.map((day) => (
            <LedgerDayGroup key={day.date} day={day} measure={measure} baseCurrency={baseCurrency}>
              {day.txns.map((t) => row(t, false))}
            </LedgerDayGroup>
          ))
        )}
      </div>
    </div>
  );
}

function SortButton({
  active,
  onClick,
  end = false,
  children,
}: {
  active: boolean;
  onClick: () => void;
  end?: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        '-mx-1.5 inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active && 'text-foreground',
        end && 'flex-row-reverse',
      )}
    >
      {children}
      <ArrowDownIcon aria-hidden className={cn('size-3.5', !active && 'invisible')} />
    </button>
  );
}

/** A day of the table: its sticky header (under the column headers) with the day's total. */
function LedgerDayGroup({
  day,
  measure,
  baseCurrency,
  children,
}: {
  day: LedgerDay<Transaction>;
  measure: ListMeasure;
  baseCurrency: string;
  children: React.ReactNode;
}) {
  const money = useMoney();
  const id = useId();
  const total = dayTotal(day.totals, measure, baseCurrency);
  return (
    <section aria-labelledby={id} className={SPAN}>
      <div
        data-testid="day-header"
        data-date={day.date}
        className="sticky top-9 z-10 col-span-full flex items-baseline justify-between gap-3 border-b bg-muted px-4 pt-2 pb-1.5 dark:bg-secondary"
      >
        <h2 id={id} className="text-footnote font-semibold text-muted-foreground uppercase">
          {dayLabel(day.date)}
        </h2>
        {total ? (
          <span
            data-testid="day-total"
            className={cn(
              'text-footnote font-semibold whitespace-nowrap tabular-nums',
              total.tone === 'spent' ? 'text-muted-foreground' : 'text-income-strong',
            )}
          >
            <span className="sr-only">{TOTAL_PREFIX[total.tone]} </span>
            {total.tone === 'spent' ? '−' : '+'}
            {money(total.amount, baseCurrency, { whole: true })}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

interface LedgerRowProps {
  txn: Transaction;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  locked: boolean;
  showDate: boolean;
  selected: boolean;
  links: LedgerRowLinks;
  pageAccountId: string | undefined;
  /** A linked entry's payment: how much it was in all. */
  payment?: Transaction | undefined;
}

function LinkedLedgerRow(props: LedgerRowProps) {
  const payment = useTransaction(opensId(props.txn)).data;
  return <LedgerRow {...props} payment={payment} />;
}

/**
 * One row: a link to the list with `txn=<id>` (the pane opens beside the table; a linked entry
 * opens its payment). The cells read `rowParts` (lib/transaction-row.ts), as the phone's row does,
 * and keep its test ids.
 */
function LedgerRow({
  txn,
  accounts,
  categories,
  locked,
  showDate,
  selected,
  links,
  pageAccountId,
  payment,
}: LedgerRowProps) {
  const money = useMoney();
  const id = opensId(txn);
  const entry = useEntryState(id);
  const instruments = useInstruments({
    enabled: txn.instrumentId !== null || txn.folioId !== null,
  });
  const instrument = rowInstrument(txn, instruments.data);
  const row = rowParts(txn, { accounts, categories, instrument, pageAccountId, payment });
  const TypeIcon = row.typeIcon ? TYPE_ICON[row.typeIcon] : null;
  const amount = row.amount ? money(row.amount.minor, row.amount.currency) : '?';
  const secondary = secondaryText(row.secondary, money);
  const time = txn.occurredAt ? eventTime(txn.occurredAt, txn.utcOffset) : null;
  // A dividend names the instrument that paid it, an owed part who was paid; then the note.
  const extra = [row.kind === 'category' ? instrument?.name : null, row.merchant, row.note]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      to={links.to(id)}
      replace={links.replace}
      state={links.state}
      preventScrollReset
      onClick={(e) => links.onClick(e, id)}
      data-testid="txn-row"
      data-txn-id={id}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        SPAN,
        'min-h-10 scroll-mt-20 items-center border-b border-border/60 py-1 outline-none last:border-b-0 hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset',
        selected && 'bg-accent hover:bg-accent',
      )}
    >
      <span className={cn(CELL, 'pl-4 whitespace-nowrap text-muted-foreground tabular-nums')}>
        {showDate ? <span data-testid="txn-date">{dayLabel(txn.date)}</span> : null}
        {showDate && time ? ', ' : null}
        {time ? <span data-testid="txn-time">{time}</span> : null}
        {/* No time (typed in, or imported without one): the day header has the date. */}
        {!showDate && !time ? (
          <span aria-hidden="true" className="text-muted-foreground/60">
            —
          </span>
        ) : null}
      </span>

      <span className={cn(CELL, 'flex items-center gap-2.5')}>
        {TypeIcon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
            <TypeIcon className="size-4" />
          </span>
        ) : (
          <CategoryIcon category={row.category} all={categories} size={32} />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium" data-testid="row-title">
              {row.title}
            </span>
            <RowMark entry={entry} locked={locked} />
            {extra ? <span className="truncate text-muted-foreground">{extra}</span> : null}
            {txn.source === 'import' ? (
              <span
                className="shrink-0 rounded bg-secondary px-1.5 text-xs text-muted-foreground"
                data-testid="txn-imported"
              >
                Imported
              </span>
            ) : null}
            {txn.labels.map((l) => (
              <span
                key={l.id}
                className="shrink-0 rounded-full border px-2 text-xs text-muted-foreground"
                data-testid="txn-label"
              >
                {l.name}
              </span>
            ))}
          </span>
          {row.owed ? (
            <span className="truncate text-xs text-muted-foreground" data-testid="row-owed">
              {owedText(row.owed, money)}
            </span>
          ) : null}
        </span>
      </span>

      <span className={cn(CELL, CATEGORY_CELL, 'truncate text-muted-foreground')}>
        {row.categoryText}
      </span>

      <span className={cn(CELL, ACCOUNT_CELL, 'truncate text-muted-foreground')}>
        {row.kind === 'transfer' ? (
          <>
            <AccountName account={row.account} /> → <AccountName account={row.counter} />
          </>
        ) : (
          <AccountName account={row.account} />
        )}
      </span>

      <span className={cn(CELL, 'pr-4 text-right whitespace-nowrap tabular-nums')}>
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
    </Link>
  );
}
