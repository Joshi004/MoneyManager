import type { Category, ReportResponse } from '@mm/core';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '@/components/charts';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { axisProps } from '@/lib/chart-format';
import { useCompactMoney, useMoney } from '@/lib/format';
import { stackRows, stackSeries, sumFigure, type Bucket } from '@/lib/report-view';
import {
  activeKey,
  bucketText,
  changeView,
  formatChangePct,
  importedRuns,
  isImportedBucket,
  rankedRows,
  shareText,
  stackColors,
  useMoneyAxis,
  type RankedRow,
} from '@/lib/stats-view';
import type { StatsWhere } from '@/lib/stats-url';
import { ChartReadout, ImportedShade, MonthButton } from './chart-parts';
import { RankedList } from './ranked-list';

const DIM = 0.35;
const dash = '–';

/**
 * Where it went (UX_PLAN U13.4, decision 16): **Ranked**, the period's categories (sub-categories
 * with a category filter) by spending, each a button that opens the category; or **By month**, the
 * 8 largest stacked per month in their own colours, the rest as "Everything else", where a tap
 * opens the month. Both have a Table view; Ranked's adds the change against the previous period.
 */
export function WhereItWentCard({
  report,
  buckets,
  categories,
  categoryFilter,
  previous,
  against,
  where,
  onWhere,
  selectedMonth,
  onSelectMonth,
  onSelectCategory,
}: {
  report: ReportResponse;
  buckets: readonly Bucket[];
  categories: readonly Category[];
  /** The page's category filter: its own spending reads "‹Food› › Other". */
  categoryFilter: string | undefined;
  /** The previous period's spending by category (null without a comparison). */
  previous: ReadonlyMap<string | null, number> | null;
  /** "vs Jan 2019", for the table's change column. */
  against: string | null;
  where: StatsWhere;
  onWhere: (where: StatsWhere) => void;
  selectedMonth: string | undefined;
  onSelectMonth: (key: string) => void;
  onSelectCategory: (categoryId: string | null) => void;
}) {
  const money = useMoney();
  const c = report.currency;
  const rows = useMemo(() => rankedRows(report.categories), [report.categories]);
  const series = useMemo(
    () => stackColors(stackSeries(report, categories), categories),
    [report, categories],
  );
  const stack = useMemo(() => stackRows(buckets, series), [buckets, series]);
  if (rows.length === 0) return null;

  const parentName = categoryFilter
    ? categories.find((x) => x.id === categoryFilter)?.name
    : undefined;
  const name = (r: RankedRow) =>
    categoryFilter && r.categoryId === categoryFilter ? `${r.name} › Other` : r.name;
  // The filter's own spending isn't a step deeper: it's the whole page already.
  const selectable = (r: RankedRow) => !(categoryFilter && r.categoryId === categoryFilter);
  const change = (r: RankedRow) => {
    if (!previous) return dash;
    const before = previous.get(r.categoryId) ?? 0;
    if (before === 0) return dash;
    const v = changeView(Math.round(((r.amount - before) * 10_000) / Math.abs(before)), 'down');
    return v?.arrow ? `${v.arrow} ${v.text}` : formatChangePct(0);
  };

  const months = where === 'months';
  return (
    <ChartCard
      title="Where it went"
      subtitle={parentName ? `${parentName}’s sub-categories` : undefined}
      testId="card-where-it-went"
      controls={
        <SegmentedControl
          aria-label="Where it went view"
          value={where}
          onChange={onWhere}
          options={[
            { value: 'ranked', label: 'Ranked' },
            { value: 'months', label: 'By month' },
          ]}
        />
      }
      legend={months ? series.map((s) => ({ name: s.name, color: s.color })) : undefined}
      table={
        months
          ? {
              columns: ['', ...series.map((s) => s.name)],
              rows: buckets.map((b, i) => [
                b.months.length > 0 ? (
                  <MonthButton
                    key={b.key}
                    text={bucketText(b)}
                    onClick={() => onSelectMonth(b.key)}
                  />
                ) : (
                  b.label
                ),
                ...series.map((s) => money(Number(stack[i]![s.key]), c)),
              ]),
            }
          : {
              columns: ['Category', 'Amount', 'Share', against ? `Change ${against}` : 'Change'],
              rows: rows.map((r) => [
                selectable(r) ? (
                  <MonthButton
                    key={r.categoryId ?? 'none'}
                    text={name(r)}
                    onClick={() => onSelectCategory(r.categoryId)}
                  />
                ) : (
                  name(r)
                ),
                money(r.amount, c),
                shareText(r.shareBp),
                change(r),
              ]),
            }
      }
    >
      {months ? (
        <ByMonth
          buckets={buckets}
          series={series}
          stack={stack}
          currency={c}
          selected={selectedMonth}
          onSelect={onSelectMonth}
        />
      ) : (
        <RankedList
          rows={rows}
          categories={categories}
          currency={c}
          name={name}
          selectable={selectable}
          onSelect={(r) => onSelectCategory(r.categoryId)}
          testId="category-breakdown"
        />
      )}
    </ChartCard>
  );
}

type StackRow = ReturnType<typeof stackRows>[number];

/** The By month stack: a tap selects the month; the readout shows its largest categories. */
function ByMonth({
  buckets,
  series,
  stack,
  currency,
  selected,
  onSelect,
}: {
  buckets: readonly Bucket[];
  series: ReturnType<typeof stackColors>;
  stack: readonly StackRow[];
  currency: string;
  selected: string | undefined;
  onSelect: (key: string) => void;
}) {
  const compact = useCompactMoney();
  const yAxis = useMoneyAxis();
  const [hover, setHover] = useState<string | null>(null);
  const barClicked = useRef(false);
  const labels = new Map(buckets.map((b) => [b.key, b.label]));
  const shownKey = selected ?? hover ?? buckets.findLast((b) => b.months.length > 0)?.key;
  const shown = buckets.find((b) => b.key === shownKey);
  const shownRow = stack.find((r) => r.key === shownKey);
  const pick = (key: string | null) => {
    if (key && buckets.find((b) => b.key === key)?.months.length) onSelect(key);
  };
  const onBar = (bar: { payload?: { key?: unknown } }) => {
    // The chart's own click follows in the same event, with a band that may be stale: skip it.
    barClicked.current = true;
    setTimeout(() => (barClicked.current = false), 0);
    pick(typeof bar.payload?.key === 'string' ? bar.payload.key : null);
  };
  const opacity = (key: string) => (selected && key !== selected ? DIM : 1);
  const top = shownRow
    ? series
        .map((s) => ({ name: s.name, amount: Number(shownRow[s.key]) }))
        .filter((s) => s.amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 2)
    : [];
  const spending = shown ? sumFigure(shown, 'spending') : null;

  return (
    <div className="flex flex-col gap-3" data-testid="chart-category-trend">
      <ResponsiveContainer width="100%" height={240}>
        <BarChart
          data={stack as StackRow[]}
          stackOffset="sign"
          title="Spending by category, by month"
          onClick={(s) => {
            if (!barClicked.current) pick(activeKey(s));
          }}
          onMouseMove={(s) => setHover(activeKey(s))}
          onMouseLeave={() => setHover(null)}
        >
          <ImportedShade runs={importedRuns(buckets)} />
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="key"
            {...axisProps}
            minTickGap={12}
            tickFormatter={(k: string) => labels.get(k) ?? k}
          />
          <YAxis {...yAxis(currency)} />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip
            content={() => null}
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            isAnimationActive={false}
          />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="spend"
              fill={s.color}
              stroke="var(--card)"
              strokeWidth={1}
              maxBarSize={28}
              className="cursor-pointer"
              onClick={onBar}
              isAnimationActive={false}
            >
              {stack.map((r) => (
                <Cell key={r.key} fillOpacity={opacity(r.key)} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
      {shown ? (
        <ChartReadout
          selected={selected === shown.key}
          {...(shown.months.length > 0 ? { onClick: () => onSelect(shown.key) } : {})}
        >
          {[
            shown.label,
            ...(isImportedBucket(shown) ? ['Imported · totals only'] : []),
            ...(shown.months.some((m) => m.current) ? ['so far'] : []),
            `Spent ${spending === null ? dash : compact(spending, currency)}`,
            ...top.map((t) => `${t.name} ${compact(t.amount, currency)}`),
          ].join(' · ')}
        </ChartReadout>
      ) : null}
    </div>
  );
}
