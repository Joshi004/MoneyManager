import { rollingAverage, type ReportMonth } from '@mm/core';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
import { percent, sumFigure, type Bucket } from '@/lib/report-view';
import {
  activeKey,
  bucketRateBp,
  bucketText,
  importedRuns,
  isImportedBucket,
  useMoneyAxis,
} from '@/lib/stats-view';
import type { StatsTrend } from '@/lib/stats-url';
import { ChartReadout, ImportedShade, MonthButton } from './chart-parts';

const HEIGHT = 220;
const DIM = 0.35;
const dash = '–';

/**
 * Income and spending (UX_PLAN U13.4): Amounts (income and spending bars, with a dotted rolling
 * 12-month average of spending) or Savings rate (a line, with its dotted rolling average). A tap
 * or click selects the month (its sheet or pane opens); hovering moves the fixed readout under the
 * chart, which replaces the floating tooltip. Imported months are shaded. Bars by quarter (over 24
 * months) have no average line.
 */
export function IncomeSpendingCard({
  buckets,
  quarterly,
  months,
  compareMonths,
  firstMonth,
  currency,
  trend,
  onTrend,
  selected,
  onSelect,
}: {
  buckets: readonly Bucket[];
  quarterly: boolean;
  months: readonly ReportMonth[];
  /** The comparison report's months: the average's first points. */
  compareMonths: readonly ReportMonth[];
  firstMonth: string | null;
  currency: string;
  trend: StatsTrend;
  onTrend: (trend: StatsTrend) => void;
  /** The selected bar's key. */
  selected: string | undefined;
  onSelect: (key: string) => void;
}) {
  const money = useMoney();
  const compact = useCompactMoney();
  const yAxis = useMoneyAxis();
  const [hover, setHover] = useState<string | null>(null);
  const barClicked = useRef(false);

  const averages = useMemo(() => {
    if (quarterly) return null;
    const all = [...compareMonths.filter((m) => m.month < (months[0]?.month ?? '')), ...months];
    return {
      spending: new Map(rollingAverage(all, 'spending', firstMonth).map((a) => [a.month, a.value])),
      rate: new Map(
        rollingAverage(all, 'savingsRateBp', firstMonth).map((a) => [a.month, a.value]),
      ),
    };
  }, [quarterly, compareMonths, months, firstMonth]);

  // Stable rows: Recharts resets its pointer state when its data changes, and hovering re-renders.
  const rows = useMemo(
    () =>
      buckets.map((b) => {
        const rate = bucketRateBp(b);
        const avgRate = averages?.rate.get(b.key) ?? null;
        return {
          key: b.key,
          label: b.label,
          income: sumFigure(b, 'income'),
          spending: sumFigure(b, 'spending'),
          avg: averages?.spending.get(b.key) ?? null,
          rate: rate === null ? null : rate / 100,
          avgRate: avgRate === null ? null : avgRate / 100,
        };
      }),
    [buckets, averages],
  );
  const labels = new Map(buckets.map((b) => [b.key, b.label]));
  const shownKey = selected ?? hover ?? buckets.findLast((b) => b.months.length > 0)?.key;
  const shown = buckets.find((b) => b.key === shownKey);
  const runs = importedRuns(buckets);
  const rate = trend === 'rate';
  const hasAverage = rows.some((r) => (rate ? r.avgRate : r.avg) !== null);

  const readout = shown ? (
    <ChartReadout
      selected={selected === shown.key}
      {...(shown.months.length > 0 ? { onClick: () => onSelect(shown.key) } : {})}
    >
      {[
        shown.label,
        ...(isImportedBucket(shown) ? ['Imported · totals only'] : []),
        ...(shown.months.some((m) => m.current) ? ['so far'] : []),
        ...(rate
          ? [`Saved ${percent(bucketRateBp(shown))}`]
          : [
              `In ${fig(sumFigure(shown, 'income'), (v) => compact(v, currency))}`,
              `Out ${fig(sumFigure(shown, 'spending'), (v) => compact(v, currency))}`,
            ]),
      ].join(' · ')}
    </ChartReadout>
  ) : null;

  const opacity = (key: string) => (selected && key !== selected ? DIM : 1);
  const pick = (key: string | null) => {
    if (key && buckets.find((b) => b.key === key)?.months.length) onSelect(key);
  };
  // A bar's own click carries its row; the chart's (between bars, on the line) the hovered band,
  // which a quick click can beat (Recharts handles the pointer a frame later).
  const onBar = (bar: { payload?: { key?: unknown } }) => {
    // The chart's own click follows in the same event, with a band that may be stale: skip it.
    barClicked.current = true;
    setTimeout(() => (barClicked.current = false), 0);
    pick(typeof bar.payload?.key === 'string' ? bar.payload.key : null);
  };
  const chartEvents = {
    onClick: (s: { activeLabel?: unknown } | null) => {
      if (!barClicked.current) pick(activeKey(s));
    },
    onMouseMove: (s: { activeLabel?: unknown } | null) => setHover(activeKey(s)),
    onMouseLeave: () => setHover(null),
  };

  return (
    <ChartCard
      title="Income and spending"
      subtitle={rate ? 'Saved ÷ income, for closed and imported months' : undefined}
      testId="chart-income-spending"
      controls={
        <SegmentedControl
          aria-label="Income and spending view"
          value={trend}
          onChange={onTrend}
          options={[
            { value: 'amounts', label: 'Amounts' },
            { value: 'rate', label: 'Savings rate' },
          ]}
        />
      }
      legend={
        rate
          ? [
              { name: 'Savings rate', color: 'var(--chart-1)' },
              ...(hasAverage
                ? [{ name: '12-month average', color: 'var(--chart-axis)', dashed: true }]
                : []),
            ]
          : [
              { name: 'Income', color: 'var(--chart-income)' },
              { name: 'Spending', color: 'var(--chart-spending)' },
              ...(hasAverage
                ? [{ name: '12-month average spending', color: 'var(--chart-axis)', dashed: true }]
                : []),
            ]
      }
      table={{
        columns: ['', 'Income', 'Spending', 'Savings', 'Savings rate', '12-mo avg spending'],
        rows: buckets.map((b, i) => [
          b.months.length > 0 ? (
            <MonthButton key={b.key} text={bucketText(b)} onClick={() => onSelect(b.key)} />
          ) : (
            b.label
          ),
          fig(rows[i]!.income, (v) => money(v, currency)),
          fig(rows[i]!.spending, (v) => money(v, currency)),
          fig(sumFigure(b, 'savings'), (v) => money(v, currency)),
          percent(bucketRateBp(b)),
          fig(rows[i]!.avg, (v) => money(v, currency)),
        ]),
      }}
      panel={readout}
    >
      <ResponsiveContainer width="100%" height={rate ? HEIGHT - 40 : HEIGHT}>
        <ComposedChart data={rows} barGap={2} {...chartEvents}>
          <ImportedShade runs={runs} />
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="key"
            {...axisProps}
            minTickGap={12}
            tickFormatter={(k: string) => labels.get(k) ?? k}
          />
          {rate ? (
            <YAxis {...axisProps} axisLine={false} width={44} unit="%" />
          ) : (
            <YAxis {...yAxis(currency)} />
          )}
          {rate ? <ReferenceLine y={0} stroke="var(--chart-axis)" /> : null}
          <Tooltip
            content={() => null}
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            isAnimationActive={false}
          />
          {rate ? (
            <Line
              dataKey="rate"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={{ r: 2 }}
              activeDot={{ r: 4 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          ) : (
            [
              <Bar
                key="income"
                dataKey="income"
                isAnimationActive={false}
                fill="var(--chart-income)"
                radius={[4, 4, 0, 0]}
                maxBarSize={18}
                className="cursor-pointer"
                onClick={onBar}
              >
                {rows.map((r) => (
                  <Cell key={r.key} fillOpacity={opacity(r.key)} />
                ))}
              </Bar>,
              <Bar
                key="spending"
                dataKey="spending"
                isAnimationActive={false}
                fill="var(--chart-spending)"
                radius={[4, 4, 0, 0]}
                maxBarSize={18}
                className="cursor-pointer"
                onClick={onBar}
              >
                {rows.map((r) => (
                  <Cell key={r.key} fillOpacity={opacity(r.key)} />
                ))}
              </Bar>,
            ]
          )}
          {hasAverage ? (
            <Line
              dataKey={rate ? 'avgRate' : 'avg'}
              stroke="var(--chart-axis)"
              strokeWidth={1.5}
              strokeDasharray="2 3"
              dot={false}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          ) : null}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function fig(value: number | null, format: (v: number) => string): string {
  return value === null ? dash : format(value);
}
