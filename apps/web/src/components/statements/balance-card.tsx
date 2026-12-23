import { currentMonth, lastDayOfMonth, monthOf } from '@mm/core';
import { comparePointOf } from '@mm/parsers/statements';
import { clsx } from 'clsx';
import { CircleCheckIcon } from 'lucide-react';
import type * as React from 'react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ResetBalanceSheet } from '@/components/lazy-panels';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Card, CardTitle } from '@/components/ui/misc';
import { useAccountBalance, useMonth, useMonths, useOnline, useSaveSnapshots } from '@/data';
import { monthLabel, monthName, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { closeHref, differenceText, shownBalance } from '@/lib/month-close';
import {
  adviceText,
  balanceSummary,
  closingBalances,
  leftText,
  resetReason,
  type BalanceSummary,
} from '@/lib/statement-balance';
import type { Review, ReviewView } from '@/lib/statements';

const LINK = 'relative text-primary underline underline-offset-4 tap-target';

/**
 * The bank's balance against the app's (SPEC §6.8 "Balance"): one line when they match, else the
 * sum from one to the other, what is left once the ticked rows are added, and Reset balance when
 * something is left that no row explains. Then the months whose closing balance the statement
 * has. On a phone the sum folds away under one line until the rows are added.
 */
export function BalanceCard({
  review,
  view,
  settled,
  open,
  month,
}: {
  review: Review;
  view: ReviewView;
  /** False while rows are being added or read again: the figures then belong to two moments. */
  settled: boolean;
  /** Nothing is left to add: unfolded on a phone too. */
  open: boolean;
  /** The month the page was opened for, from its close. */
  month: string | null;
}) {
  const { account, statement } = review;
  const point = comparePointOf(statement);
  const phone = useLayout().layout === 'phone';
  const online = useOnline();
  const money = useMoney();
  const [resetting, setResetting] = useState({ n: 0, open: false });
  const enabled = !account.hideBalance && point.date >= account.openingDate;
  const balance = useAccountBalance(account.id, point.date, enabled);
  // The bank's figure is for a day after the period: what the app has since the period's end.
  const later = point.source === 'as_of';
  const end = useAccountBalance(account.id, statement.to, enabled && later);
  const endLedger = later ? end.data?.ledger : null;

  const now = useMemo(
    () =>
      balance.data && endLedger !== undefined
        ? balanceSummary(review, view, balance.data, endLedger)
        : undefined,
    [review, view, balance.data, endLedger],
  );
  // The last figures that belong together stay on screen while the next ones are read.
  const [shown, setShown] = useState(now);
  const ready = settled && !balance.isFetching && !end.isFetching;
  const failed = balance.isError ? balance : end.isError ? end : null;
  if (ready && now !== shown) setShown(now);

  const title = 'Balance';
  let body: React.ReactNode = null;
  if (enabled && failed && !shown) {
    body = (
      <Card className="flex items-center justify-between gap-3 p-4 text-subhead">
        <p role="alert">The app’s balance couldn’t be read. {failed.error?.message}</p>
        <Button variant="outline" size="sm" onClick={() => void failed.refetch()}>
          Retry
        </Button>
      </Card>
    );
  } else if (enabled && shown === undefined) {
    body = <Card className="p-4 text-subhead text-muted-foreground">Comparing the balance…</Card>;
  } else if (shown?.advice.kind === 'match') {
    body = (
      <Card className="space-y-1 p-4 text-subhead" data-testid="balance-card" aria-busy={!ready}>
        <p className="flex gap-2">
          <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-income-strong" />
          The app matches the bank: {money(shown.bank, account.currency)} on {shortDate(shown.date)}
          .
        </p>
        <Later n={shown.later} />
      </Card>
    );
  } else if (shown) {
    const details = (
      <Details
        summary={shown}
        account={account}
        disabled={!ready || !online}
        onReset={() => setResetting(({ n }) => ({ n: n + 1, open: true }))}
      />
    );
    body = phone ? (
      <Disclosure
        title={title}
        summary={`${shown.afterAdding === null ? 'The app has' : 'After adding:'} ${leftText(shown.left, account.currency, money)}`}
        defaultOpen={open}
        data-testid="balance-card"
        aria-busy={!ready}
      >
        {details}
      </Disclosure>
    ) : (
      <Card className="space-y-3 p-4" data-testid="balance-card" aria-busy={!ready}>
        <CardTitle>{title}</CardTitle>
        {details}
      </Card>
    );
  }

  const target = shown?.advice.kind === 'reset' ? shown.advice.target : undefined;
  return (
    <>
      {body}
      {view.ticked.length === 0 || open ? <ClosingBalances review={review} month={month} /> : null}
      {resetting.n > 0 ? (
        <ResetBalanceSheet
          key={resetting.n}
          account={account}
          open={resetting.open}
          onOpenChange={(o) => setResetting(({ n }) => ({ n, open: o }))}
          prefill={{
            date: point.date,
            balance: target,
            note: resetReason(point.date),
            fileEnds: later ? statement.to : undefined,
          }}
        />
      ) : null}
    </>
  );
}

function Later({ n }: { n: number }) {
  return n > 0 ? (
    <p className="text-footnote text-muted-foreground" data-testid="balance-later">
      {n === 1 ? '1 later transaction stays on top.' : `${n} later transactions stay on top.`}
    </p>
  ) : null;
}

function Details({
  summary: s,
  account,
  disabled,
  onReset,
}: {
  summary: BalanceSummary;
  account: Review['account'];
  disabled: boolean;
  onReset: () => void;
}) {
  const money = useMoney();
  const { currency } = account;
  const card = account.type === 'credit_card';
  const on = shortDate(s.date);
  const { advice } = s;
  const text = adviceText(s, account, money);
  const what = card ? 'outstanding ' : '';
  return (
    <div className="space-y-3 text-subhead">
      <dl className="space-y-1.5" data-testid="balance-sum">
        <Line label={`App, ${what}${on}`} strong>
          {money(s.app, currency)}
        </Line>
        {s.lines.map((l) => (
          <Line key={l.kind} label={l.label}>
            {l.amount > 0 ? '+' : '−'}
            {money(Math.abs(l.amount), currency)}
          </Line>
        ))}
        <Line label={`Bank, ${what}${on}`} strong total>
          {money(s.bank, currency)}
        </Line>
      </dl>
      {s.afterAdding !== null ? (
        <p data-testid="balance-after">
          After adding, the app has{' '}
          <span className="font-medium tabular-nums">{money(s.afterAdding, currency)}</span>:{' '}
          {leftText(s.left, currency, money)}.
        </p>
      ) : null}
      <Later n={s.later} />
      {s.undecided > 0 ? (
        <p className="text-footnote text-muted-foreground">
          {s.undecided === 1 ? '1 possible match is' : `${s.undecided} possible matches are`}{' '}
          counted as the same payment until you decide.
        </p>
      ) : null}
      {s.closedDifferently ? (
        <p className="text-muted-foreground" data-testid="balance-closed">
          {monthLabel(s.closedDifferently.month)}’s closing balance in the app is{' '}
          {money(s.closedDifferently.closed, currency)}, but the bank had{' '}
          {money(s.closedDifferently.bank, currency)} on{' '}
          {shortDate(lastDayOfMonth(s.closedDifferently.month))}. That is part of what isn’t
          explained.{' '}
          <Link to={`/months/${s.closedDifferently.month}`} className={LINK}>
            Open {monthLabel(s.closedDifferently.month)}
          </Link>
        </p>
      ) : null}
      {s.maybeEntry ? (
        <p className="text-muted-foreground" data-testid="balance-entry">
          {money(Math.abs(s.maybeEntry.effect), currency)} was recorded as unaccounted on{' '}
          {shortDate(s.maybeEntry.date)}. If a row of this statement is that money, delete the entry
          first.{' '}
          <Link to={`/transactions/${s.maybeEntry.id}`} className={LINK}>
            Open the entry
          </Link>
        </p>
      ) : null}
      {text ? (
        <p className="font-medium" data-testid="balance-advice">
          {text}
        </p>
      ) : null}
      {advice.kind === 'reset' ? (
        <Button variant="outline" className="w-full" disabled={disabled} onClick={onReset}>
          Reset balance
        </Button>
      ) : advice.kind === 'entry' ? (
        <Button asChild variant="outline" className="w-full">
          <Link to={`/transactions/${advice.entry.id}`}>Open the entry</Link>
        </Button>
      ) : advice.kind === 'close_first' ? (
        <Button asChild variant="outline" className="w-full">
          <Link to={closeHref(advice.month, 'balances')}>Open {monthLabel(advice.month)}</Link>
        </Button>
      ) : null}
    </div>
  );
}

function Line({
  label,
  strong = false,
  total = false,
  children,
}: {
  label: string;
  strong?: boolean;
  /** The last line, ruled off. */
  total?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={clsx('flex items-baseline justify-between gap-3', total && 'border-t pt-1.5')}>
      <dt className={clsx(strong ? 'font-medium' : 'text-muted-foreground')}>{label}</dt>
      <dd className={clsx('shrink-0 tabular-nums', strong && 'font-medium')}>{children}</dd>
    </div>
  );
}

/** One card per ended, open month whose last day the statement covers (SPEC §6.4). */
function ClosingBalances({ review, month }: { review: Review; month: string | null }) {
  const months = useMonths().data;
  const { statement, account } = review;
  if (!months || account.hideBalance) return null;
  const covered = closingBalances(statement, account, months);
  const asked = month && month < currentMonth() && !covered.some((c) => c.month === month);
  const last = month ? lastDayOfMonth(month) : '';
  return (
    <>
      {covered.map((c) => (
        <ClosingBalance key={c.month} review={review} {...c} />
      ))}
      {asked && (statement.to < last || monthOf(statement.from) > month) ? (
        <Card className="p-4 text-subhead text-muted-foreground" data-testid="closing-not-covered">
          This statement doesn’t include {shortDate(last)}, so it can’t give {monthName(month)}’s
          closing balance.
        </Card>
      ) : null}
    </>
  );
}

function ClosingBalance({
  review,
  month,
  balance,
}: {
  review: Review;
  month: string;
  balance: number;
}) {
  const money = useMoney();
  const online = useOnline();
  const titleId = useId();
  const { account } = review;
  const detail = useMonth(month, { fresh: true });
  const save = useSaveSnapshots(month);
  const row = detail.isFetchedAfterMount
    ? detail.data?.tally?.accounts.find((r) => r.accountId === account.id)
    : undefined;
  if (!row || detail.data?.status !== 'open' || !(row.openAtMonthEnd || row.actual !== null)) {
    return null;
  }
  const name = monthName(month);
  const shown = (minor: number) => money(shownBalance(account, minor), account.currency);
  const amount = shown(balance);
  const saved = row.actual === balance;

  async function use() {
    try {
      await save.mutateAsync({
        balances: [{ accountId: account.id, balance, source: 'statement' }],
      });
      toast.success(`${amount} is ${name}’s closing balance`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the balance');
    }
  }

  return (
    <Card
      className="space-y-3 p-4 text-subhead"
      data-testid="closing-balance"
      aria-labelledby={titleId}
    >
      <CardTitle id={titleId}>Close {monthLabel(month)}</CardTitle>
      {saved ? (
        <p className="flex gap-2">
          <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-income-strong" />
          {amount} is {name}’s closing balance.
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {saved
          ? 'In the close: '
          : `The bank had ${amount} on ${shortDate(lastDayOfMonth(month))}. The app expects ${shown(row.expected)}: `}
        {closeWords(differenceText(row, balance, money))}.
        {!saved && row.actual !== null ? ` You entered ${shown(row.actual)} before.` : ''}
      </p>
      {saved ? (
        <Button asChild variant="outline" className="w-full">
          <Link to={closeHref(month, 'balances')}>Open {name}’s close</Link>
        </Button>
      ) : (
        <Button
          variant="outline"
          className="h-auto min-h-11 w-full whitespace-normal"
          disabled={save.isPending || !online}
          onClick={() => void use()}
        >
          {save.isPending ? 'Saving…' : `Use ${amount} as ${name}’s closing balance`}
        </Button>
      )}
    </Card>
  );
}

const closeWords = (difference: string) => (difference === 'Matches' ? 'it matches' : difference);
