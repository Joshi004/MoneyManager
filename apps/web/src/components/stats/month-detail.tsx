import type { Category, Compared, Driver, ReportMonth, StatsSummary } from '@mm/core';
import type * as React from 'react';
import { CategoryIcon } from '@/components/category-icon';
import { Money } from '@/components/money';
import { wholeIsZero } from '@/lib/money-display';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  percent,
  shortMonth,
  sumFigure,
  transactionsLink,
  type Bucket,
  type ReportFilters,
} from '@/lib/report-view';
import {
  categoryTotals,
  changeView,
  isImportedBucket,
  monthCellText,
  rankedRows,
} from '@/lib/stats-view';
import { ChangeLine } from './change-line';
import { RankedList } from './ranked-list';

/**
 * A month's (or a quarter's) sheet or pane (UX_PLAN U13.5): its figures, each against the month
 * before and the 12-month average; its net worth with **Explain change**; the categories that
 * changed most and where the money went (each opens the category in the month, a step deeper);
 * and links to its transactions, its income and its month. Imported months have totals only: no links to empty
 * transaction lists (decision 15). A quarter lists its months, each opening in its place.
 */
export function MonthDetail({
  bucket,
  summary,
  against,
  monthEnd,
  drivers,
  categoryName,
  categories,
  currency,
  filters,
  filtered,
  quarterMonths,
  netWorth,
  onSelectMonth,
  onSelectCategory,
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
  categories: readonly Category[];
  currency: string;
  filters: ReportFilters;
  filtered: boolean;
  /** A quarter's months (bars by quarter). */
  quarterMonths: readonly ReportMonth[];
  /** The month's net worth and Explain change (a single month without a filter). */
  netWorth?: React.ReactNode;
  onSelectMonth: (month: string) => void;
  /** Open a category in this month (`none` for spending without one). */
  onSelectCategory: (id: string) => void;
}) {
  const s = summary;
  const imported = isImportedBucket(bucket);
  const single =
    bucket.months.length === 1 && quarterMonths.length === 0 ? bucket.months[0]! : null;
  // Spending from transactions (an imported month's figure is the sheet's total: no list).
  const hasSpending = bucket.months.some((m) => m.spendingByCategory.some((c) => c.amount !== 0));
  const income = sumFigure(bucket, 'income') ?? 0;
  const live = bucket.months.some((m) => m.kind === 'live');
  const where = rankedRows(
    categoryTotals(bucket.months).map((c) => ({ ...c, name: categoryName(c.categoryId) })),
  );
  // With a category filter, its own spending is the whole page already: not a step deeper.
  const own = (id: string | null) => Boolean(filters.categoryId && id === filters.categoryId);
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

      {links.length > 0 ? <GroupedList data-testid="month-links">{links}</GroupedList> : null}

      {netWorth}

      {drivers.length > 0 ? (
        <GroupedList title="Top changes" data-testid="month-drivers">
          {drivers.map((d) => {
            const v = changeView(d.delta, 'down');
            return (
              <Row
                key={d.key ?? 'none'}
                icon={
                  <CategoryIcon
                    category={categories.find((c) => c.id === d.key)}
                    all={categories}
                    size={32}
                  />
                }
                title={own(d.key) ? `${categoryName(d.key)} › Other` : categoryName(d.key)}
                {...(own(d.key) ? {} : { onClick: () => onSelectCategory(d.key ?? 'none') })}
                detail={
                  <>
                    {wholeIsZero(d.delta, currency) ? '' : d.delta > 0 ? '+' : '−'}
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

      {where.length > 0 ? (
        <section className="flex flex-col gap-1.5" aria-label="Where it went">
          <h3 className="px-1 text-subhead font-semibold text-muted-foreground">Where it went</h3>
          <RankedList
            rows={where}
            categories={categories}
            currency={currency}
            limit={5}
            name={(r) => (own(r.categoryId) ? `${r.name} › Other` : r.name)}
            selectable={(r) => !own(r.categoryId)}
            onSelect={(r) => onSelectCategory(r.categoryId ?? 'none')}
            testId="month-categories"
          />
        </section>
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
    </>
  );
}

export function Figure({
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

export function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-footnote text-muted-foreground tabular-nums">{children}</p>;
}
