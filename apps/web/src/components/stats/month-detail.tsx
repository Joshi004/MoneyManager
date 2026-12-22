import type { Compared, Driver, ReportMonth, StatsSummary } from '@mm/core';
import type * as React from 'react';
import { Money } from '@/components/money';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  percent,
  shortMonth,
  sumFigure,
  transactionsLink,
  type Bucket,
  type ReportFilters,
} from '@/lib/report-view';
import { changeView, isImportedBucket, monthCellText } from '@/lib/stats-view';
import { ChangeLine } from './change-line';

/**
 * A month's (or a quarter's) sheet or pane (UX_PLAN U13.5): its figures, each against the month
 * before and the 12-month average; the categories that changed most; and links to its
 * transactions, its income and its month. Imported months have totals only: no links to empty
 * transaction lists (decision 15). A quarter lists its months, each opening in its place.
 */
export function MonthDetail({
  bucket,
  summary,
  against,
  monthEnd,
  drivers,
  categoryName,
  currency,
  filters,
  filtered,
  quarterMonths,
  onSelectMonth,
}: {
  bucket: Bucket;
  /** The bar's figures with their comparisons (`statsSummary` over its months). */
  summary: StatsSummary;
  /** "vs Jan 2019"; null without a previous month with data. */
  against: string | null;
  /** The net worth at the bar's last month-end; null while it's open. */
  monthEnd: number | null;
  drivers: readonly Driver<string | null>[];
  categoryName: (id: string | null) => string;
  currency: string;
  filters: ReportFilters;
  filtered: boolean;
  /** A quarter's months (bars by quarter). */
  quarterMonths: readonly ReportMonth[];
  onSelectMonth: (month: string) => void;
}) {
  const s = summary;
  const imported = isImportedBucket(bucket);
  const single =
    bucket.months.length === 1 && quarterMonths.length === 0 ? bucket.months[0]! : null;
  // Spending from transactions (an imported month's figure is the sheet's total: no list).
  const hasSpending = bucket.months.some((m) => m.spendingByCategory.some((c) => c.amount !== 0));
  const income = sumFigure(bucket, 'income') ?? 0;
  const live = bucket.months.some((m) => m.kind === 'live');
  const notes = [
    imported ? 'Imported · totals only' : null,
    bucket.months.some((m) => m.current) ? 'So far' : null,
    ...bucket.months
      .filter((m) => m.combinedFrom.length > 0)
      .map((m) => `With ${m.combinedFrom.map(shortMonth).join(', ')} (combined)`),
  ].filter((n): n is string => n !== null);

  const links = [
    hasSpending ? (
      <Row key="spending" title="View transactions" to={transactionsLink(bucket, filters)} />
    ) : null,
    live && income !== 0 && !filtered ? (
      <Row
        key="income"
        title="View income"
        to={transactionsLink(bucket, filters, { kind: 'income' })}
      />
    ) : null,
    single ? (
      <Row key="month" title={`Open ${shortMonth(single.month)}`} to={`/months/${single.month}`} />
    ) : null,
  ].filter((l) => l !== null);

  const avg = (c: Compared) =>
    s.averageShown && c.average !== null ? (
      <Hint>
        12-month avg <Money minor={c.average} currency={currency} format="whole" />
      </Hint>
    ) : null;
  const change = (c: Compared, better: 'up' | 'down') => {
    const v = against ? changeView(c.changeBp, better) : null;
    return v ? <ChangeLine change={v} against={against} /> : null;
  };

  return (
    <>
      {notes.length > 0 ? (
        <p className="text-footnote text-muted-foreground" data-testid="month-notes">
          {notes.join(' · ')}
        </p>
      ) : null}

      <ul className="flex flex-col divide-y rounded-xl border" data-testid="month-figures">
        {filtered ? null : (
          <Figure
            label="Income"
            value={
              <Money minor={s.income.value ?? 0} currency={currency} format="whole" kind="income" />
            }
          >
            {change(s.income, 'up')}
            {avg(s.income)}
          </Figure>
        )}
        <Figure
          label={filtered ? 'Spending with these filters' : 'Spending'}
          value={<Money minor={s.spending.value ?? 0} currency={currency} format="whole" />}
        >
          {change(s.spending, 'down')}
          {avg(s.spending)}
        </Figure>
        {filtered ? null : (
          <>
            <Figure
              label="Saved"
              value={
                s.saved.value === null ? (
                  <span className="text-muted-foreground">not closed</span>
                ) : (
                  <Money minor={s.saved.value} currency={currency} format="whole" />
                )
              }
            >
              {change(s.saved, 'up')}
            </Figure>
            <Figure label="Savings rate" value={percent(s.savingsRate.valueBp)}>
              {against && s.savingsRate.changePts !== null ? (
                <ChangeLine
                  change={changeView(s.savingsRate.changePts, 'up', 'pts')!}
                  against={against}
                />
              ) : null}
            </Figure>
            <Figure
              label="Net worth at month-end"
              value={
                monthEnd === null ? (
                  <span className="text-muted-foreground">not closed</span>
                ) : (
                  <Money minor={monthEnd} currency={currency} format="whole" />
                )
              }
            >
              {s.netWorth?.change.value != null && s.netWorth.from ? (
                <Hint>
                  <Money
                    minor={s.netWorth.change.value}
                    currency={currency}
                    format="whole"
                    signed
                  />{' '}
                  since {shortMonth(s.netWorth.from)}
                </Hint>
              ) : null}
            </Figure>
          </>
        )}
      </ul>

      {drivers.length > 0 ? (
        <GroupedList title="Top changes" data-testid="month-drivers">
          {drivers.map((d) => {
            const v = changeView(d.delta, 'down');
            return (
              <Row
                key={d.key ?? 'none'}
                title={categoryName(d.key)}
                detail={
                  <>
                    {d.delta > 0 ? '+' : '−'}
                    <Money minor={Math.abs(d.delta)} currency={currency} format="whole" />{' '}
                    {against ?? ''}
                    {v ? <span className="sr-only"> ({v.word})</span> : null}
                  </>
                }
                value={<Money minor={d.amount} currency={currency} format="whole" />}
              />
            );
          })}
        </GroupedList>
      ) : null}

      {quarterMonths.length > 0 ? (
        <GroupedList title="Months">
          {quarterMonths.map((m) => (
            <Row
              key={m.month}
              title={monthCellText(m)}
              value={
                m.spending === null ? undefined : (
                  <Money minor={m.spending} currency={currency} format="whole" />
                )
              }
              onClick={() => onSelectMonth(m.month)}
            />
          ))}
        </GroupedList>
      ) : null}

      {links.length > 0 ? <GroupedList data-testid="month-links">{links}</GroupedList> : null}
    </>
  );
}

function Figure({
  label,
  value,
  children,
}: {
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-3 px-3 py-2.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body">{label}</p>
        {children}
      </div>
      <p className="shrink-0 text-body font-semibold whitespace-nowrap tabular-nums">{value}</p>
    </li>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-footnote text-muted-foreground tabular-nums">{children}</p>;
}
