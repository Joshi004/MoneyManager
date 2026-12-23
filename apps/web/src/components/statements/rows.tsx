import type { Category, Transaction } from '@mm/core';
import type { ReconciledRow } from '@mm/parsers/statements';
import type * as React from 'react';
import { Link } from 'react-router';
import { TransactionRow, TransactionRowView } from '@/components/transaction-row';
import { Chip } from '@/components/ui/chip';
import { dayLabel, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { TXN_TYPE_LABEL } from '@/lib/labels';
import { useLayout } from '@/lib/layout';
import {
  closedText,
  rowFromStatement,
  type Decision,
  type Review,
  type ReviewView,
  type ViewRow,
} from '@/lib/statements';
import { accountName } from '@/lib/transaction-form';
import { cn } from '@/lib/utils';
import { FromInboxPill, MayPostPill, MissingChip } from './chips';

/** Room for the checkbox and the icon: what is under a row lines up with its text. */
const UNDER = 'flex flex-wrap items-center gap-2 pr-3 pb-3 pl-[3.75rem]';

/**
 * The statement's account needn't be repeated on every row, except on one with neither a merchant
 * nor a category to show in its place.
 */
const pageAccount = (
  t: { merchant?: string | null; categoryId?: string | null },
  accountId: string,
) => (t.merchant && t.categoryId ? accountId : undefined);

const nameOf = (v: ViewRow) => v.draft?.merchant || v.r.row.party || v.r.row.description;

/** Where a trade gets its holding: the Inbox item's own form, or Add with what the row knows. */
function holdingHref(review: Review, v: ViewRow): string {
  if (v.r.state === 'inbox') return `/inbox?item=${encodeURIComponent(v.r.itemKey)}`;
  const params = new URLSearchParams({
    type: v.draft?.type ?? 'investment',
    accountId: review.account.id,
    date: v.draft?.date ?? v.r.row.date,
  });
  return `/add?${params.toString()}`;
}

/** A row to add: the record it becomes, its tick, and at most one chip. */
export function AddRow({
  v,
  review,
  busy,
  failed,
  onTick,
  onOpen,
  onFix,
}: {
  v: ReviewView['toAdd'][number];
  review: Review;
  busy: boolean;
  /** The server refused this one. */
  failed: boolean;
  onTick: (ticked: boolean) => void;
  onOpen: () => void;
  onFix: () => void;
}) {
  const money = useMoney();
  const { account, accounts, categories } = review;
  const { row } = v.r;
  const [missing] = v.missing;
  // A phone's row has no room for both accounts of a transfer: name the other one in full.
  const phone = useLayout().layout === 'phone';
  const other = phone ? accounts.find((a) => a.id === v.draft?.otherAccountId) : undefined;
  const otherSide = other ? `${row.amount > 0 ? 'From' : 'To'} ${accountName(other)}` : null;
  return (
    <li
      data-testid="statement-item"
      data-review-row
      data-ticked={v.ticked || undefined}
      className={cn('flex items-start pl-1', failed && 'bg-destructive/5')}
    >
      <label
        className={cn(
          'mt-1.5 flex size-11 shrink-0 items-center justify-center',
          missing ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        <input
          type="checkbox"
          {...(missing ? {} : { 'data-tick': true })}
          className="size-5 accent-primary disabled:opacity-60"
          checked={v.ticked}
          disabled={busy || missing !== undefined}
          aria-label={`Add ${nameOf(v)}, ${money(Math.abs(row.amount), account.currency)}`}
          onChange={(e) => onTick(e.target.checked)}
        />
      </label>
      <div className="min-w-0 flex-1">
        <TransactionRowView
          txn={rowFromStatement(row, v.draft!, account, accounts)}
          accounts={accounts}
          categories={categories}
          showDate
          pageAccountId={pageAccount(v.draft!, account.id)}
          onClick={onOpen}
          testId="statement-row"
        />
        {missing || otherSide || v.r.state === 'inbox' ? (
          <div className={UNDER}>
            {otherSide ? <span className="w-full truncate text-subhead">{otherSide}</span> : null}
            {missing ? (
              <MissingChip
                missing={missing}
                holdingHref={holdingHref(review, v)}
                inInbox={v.r.state === 'inbox'}
                onFix={onFix}
              />
            ) : v.r.state === 'inbox' ? (
              <FromInboxPill />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** A row to check: what the bank and the app say, and the choices. None is made for the owner. */
export function CheckRow({
  v,
  review,
  busy,
  failed,
  onDecide,
  onOpen,
  onFix,
}: {
  v: ReviewView['toCheck'][number];
  review: Review;
  busy: boolean;
  failed: boolean;
  /** Pressing the chosen one again takes it back. */
  onDecide: (decision: Decision | null) => void;
  onOpen: () => void;
  onFix: () => void;
}) {
  const money = useMoney();
  const { account, accounts, categories, ledger } = review;
  const { r } = v;
  const recorded = ledger.get(r.transactionId);
  const amount = (minor: number) => money(Math.abs(minor), account.currency);
  const choice = (decision: Decision, label: string, first = false) => (
    <Chip
      selected={v.decision === decision}
      disabled={busy}
      {...(first ? { 'data-tick': true } : {})}
      onClick={() => onDecide(v.decision === decision ? null : decision)}
    >
      {label}
    </Chip>
  );

  let text: string;
  if (r.state === 'estimate') {
    text = `Bank charged ${amount(r.row.amount)}, the app estimated ${amount(r.appAmount)}`;
  } else if (r.state === 'possible') {
    text = recorded
      ? `The app has the same amount on ${shortDate(recorded.date)}`
      : 'The app has the same amount on another day';
  } else {
    const other = accounts.find((a) => a.id === r.otherAccountId);
    const type = recorded ? TXN_TYPE_LABEL[recorded.type].toLowerCase() : 'a transaction';
    text = `Recorded as ${type} on ${other ? accountName(other) : 'your other account'}`;
  }

  return (
    <li
      data-testid="statement-check"
      data-review-row
      data-ticked={v.ticked || undefined}
      className={cn('px-1', failed && 'bg-destructive/5')}
    >
      {r.state === 'possible' ? (
        <TransactionRowView
          txn={rowFromStatement(r.row, v.draft!, account, accounts)}
          accounts={accounts}
          categories={categories}
          showDate
          pageAccountId={pageAccount(v.draft!, account.id)}
          onClick={onOpen}
          testId="statement-row"
        />
      ) : recorded ? (
        // As it would be once corrected; it opens as it is.
        <TransactionRowView
          txn={{ ...recorded, ...(r.patch as Partial<Transaction>) }}
          accounts={accounts}
          categories={categories}
          showDate
          pageAccountId={pageAccount(recorded, account.id)}
          href={`/transactions/${recorded.id}`}
          testId="statement-row"
        />
      ) : null}
      <div className={UNDER}>
        <p className="w-full text-subhead text-muted-foreground">
          {text}
          {r.state === 'possible' && recorded ? (
            <>
              {' · '}
              <Link
                to={`/transactions/${recorded.id}`}
                className="text-primary underline underline-offset-4"
              >
                Open it
              </Link>
            </>
          ) : null}
        </p>
        {r.state === 'possible' ? (
          <>
            {choice('same', 'Same transaction', true)}
            {choice('new', 'Add as new')}
            {v.decision === 'new' && v.missing[0] ? (
              <MissingChip
                missing={v.missing[0]}
                holdingHref={holdingHref(review, v)}
                inInbox={false}
                onFix={onFix}
              />
            ) : null}
          </>
        ) : (
          choice(
            'correct',
            r.state === 'estimate' ? 'Use the bank’s amount' : 'Make it a transfer',
            true,
          )
        )}
      </div>
    </li>
  );
}

/** A transaction the statement doesn't have: it opens in the normal form, nothing is suggested. */
export function AppOnlyRow({
  item,
  review,
}: {
  item: ReviewView['appOnly'][number];
  review: Review;
}) {
  const t = review.ledger.get(item.transactionId);
  if (!t) return null;
  return (
    <li className="px-1" data-testid="statement-app-only" data-review-row>
      <SavedRow txn={t} review={review} />
      {item.mayPostLater ? (
        <div className={UNDER}>
          <MayPostPill />
        </div>
      ) : null}
    </li>
  );
}

function SavedRow({ txn, review }: { txn: Transaction; review: Review }) {
  return (
    <TransactionRow
      txn={txn}
      accounts={review.accounts}
      categories={review.categories as Category[]}
      showDate
      pageAccountId={pageAccount(txn, review.account.id)}
    />
  );
}

/** The bank's own words, for a row that has no transaction to show. */
function BankRow({
  r,
  review,
  detail,
}: {
  r: ReconciledRow;
  review: Review;
  detail?: React.ReactNode;
}) {
  const money = useMoney();
  const { row } = r;
  return (
    <div className="flex min-h-14 items-center gap-3 px-2 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {row.merchant ?? row.party ?? row.description}
        </span>
        <span className="block text-sm text-muted-foreground">
          {dayLabel(row.date)}
          {detail ? <> · {detail}</> : null}
        </span>
      </span>
      <span
        className={cn('shrink-0 font-medium tabular-nums', row.amount > 0 && 'text-income-strong')}
      >
        {row.amount > 0 ? '+' : '−'}
        {money(Math.abs(row.amount), review.account.currency)}
      </span>
    </div>
  );
}

export function MatchedRow({ r, review }: { r: ReviewView['matched'][number]; review: Review }) {
  const t = review.ledger.get(r.transactionId);
  return (
    <li data-testid="statement-matched">
      {t ? (
        <SavedRow txn={t} review={review} />
      ) : (
        <BankRow r={r} review={review} detail="Added earlier" />
      )}
    </li>
  );
}

export function ClosedRow({ r, review }: { r: ReviewView['closed'][number]; review: Review }) {
  return (
    <li data-testid="statement-closed">
      <BankRow
        r={r}
        review={review}
        detail={
          r.reason === 'locked' ? (
            <Link to={`/months/${r.month}`} className="text-primary underline underline-offset-4">
              {closedText(r)}
            </Link>
          ) : (
            closedText(r)
          )
        }
      />
    </li>
  );
}
