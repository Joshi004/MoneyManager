import { netWorthSeries, type ReportMonth } from '@mm/core';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard } from '@/components/charts';
import { axisProps } from '@/lib/chart-format';
import { useCompactMoney, useMoney } from '@/lib/format';
import { shortMonth } from '@/lib/report-view';
import {
  driversOf,
  activeKey,
  monthCellText,
  runsOf,
  topParts,
  useMoneyAxis,
} from '@/lib/stats-view';
import { ChartReadout, ImportedShade, MonthButton } from './chart-parts';

const DIM = 0.35;
const dash = '–';

/**
 * Net worth (UX_PLAN U13.4, decision 9; was Total Cash and net worth): the month-end net worth as
 * a line with Total Cash dashed beside it, and under it, synced, each month's drivers as bars above
 * and below zero (Saved, Market, Currency, Unaccounted, Other changes) with a dot for the net
 * change. A tap on either chart selects the month; the readout under them shows it. Months not
 * closed have no figure: the readout says so and links to Net worth (today) or the month's close.
 */
export function NetWorthCard({
  months,
  currency,
  current,
  selected,
  onSelect,
}: {
  months: readonly ReportMonth[];
  currency: string;
  current: string;
  selected: string | undefined;
  onSelect: (month: string) => void;
}) {
  const money = useMoney();
  const compact = useCompactMoney();
  const yAxis = useMoneyAxis();
  const [hover, setHover] = useState<string | null>(null);
  const barClicked = useRef(false);
  // Stable rows: Recharts resets its pointer state when its data changes, and hovering re-renders.
  const points = useMemo(() => netWorthSeries(months), [months]);
  const rows = useMemo(() => points.map((p) => ({ ...p, key: p.month })), [points]);
  if (!points.some((p) => p.closing !== null || p.totalCash !== null)) return null;

  const byMonth = new Map(months.map((m) => [m.month, m]));
  const runs = runsOf(points.map((p) => ({ key: p.month, imported: p.imported })));
  const shownKey = selected ?? hover ?? points.findLast((p) => p.closing !== null)?.month;
  const shown = points.find((p) => p.month === shownKey);
  const hasDrivers = points.some((p) => p.change !== null);
  const drivers = driversOf(points);
  const corrected = drivers.some((d) => d.key === 'start');
  const pick = (key: string | null) => {
    if (key && points.some((p) => p.month === key)) onSelect(key);
  };
  const onBar = (bar: { payload?: { key?: unknown } }) => {
    // The chart's own click follows in the same event, with a band that may be stale: skip it.
    barClicked.current = true;
    setTimeout(() => (barClicked.current = false), 0);
    pick(typeof bar.payload?.key === 'string' ? bar.payload.key : null);
  };
  const events = {
    onClick: (s: { activeLabel?: unknown } | null) => {
      if (!barClicked.current) pick(activeKey(s));
    },
    onMouseMove: (s: { activeLabel?: unknown } | null) => setHover(activeKey(s)),
    onMouseLeave: () => setHover(null),
  };
  const opacity = (key: string) => (selected && key !== selected ? DIM : 1);
  const xAxis = {
    dataKey: 'key',
    ...axisProps,
    minTickGap: 12,
    tickFormatter: (k: string) => shortMonth(k),
  };
  const fmt = (v: number | null) => (v === null ? dash : money(v, currency));
  const signed = (v: number) =>
    `${v > 0 ? '▲ ' : v < 0 ? '▼ ' : ''}${money(Math.abs(v), currency, { whole: true })}`;

  let readout = null;
  if (shown) {
    const m = byMonth.get(shown.month);
    const notes = [shortMonth(shown.month), ...(shown.imported ? ['Imported'] : [])];
    if (shown.closing === null) {
      const ended = shown.month < current;
      readout = (
        <div
          data-testid="chart-readout"
          className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-subhead"
        >
          <span className="min-w-0 flex-1">{[...notes, 'Not closed yet'].join(' · ')}</span>
          <Link
            to={ended ? `/months/${shown.month}/close` : '/net-worth'}
            className="shrink-0 font-medium text-primary hover:underline"
          >
            {ended ? `Close ${shortMonth(shown.month).split(' ')[0]}` : 'Open Net worth'}
          </Link>
        </div>
      );
    } else {
      const parts = topParts(shown).map(
        (p) =>
          `${p.name.toLowerCase()} ${p.value < 0 ? '−' : ''}${compact(Math.abs(p.value), currency)}`,
      );
      readout = (
        <ChartReadout selected={selected === shown.month} onClick={() => onSelect(shown.month)}>
          {[
            ...notes,
            money(shown.closing, currency, { whole: true }),
            ...(shown.change !== null ? [signed(shown.change)] : []),
            ...(parts.length > 0 ? [parts.join(', ')] : []),
            ...(m?.combinedFrom.length
              ? [`with ${m.combinedFrom.map(shortMonth).join(', ')}`]
              : []),
          ].join(' · ')}
        </ChartReadout>
      );
    }
  }

  return (
    <ChartCard
      title="Net worth"
      subtitle="Month-end, and what changed it each month"
      testId="chart-net-worth"
      legend={[
        { name: 'Net worth', color: 'var(--chart-1)' },
        { name: 'Total Cash', color: 'var(--chart-2)', dashed: true },
        ...(hasDrivers ? drivers.map((d) => ({ name: d.name, color: d.color })) : []),
      ]}
      table={{
        columns: [
          '',
          'Net worth',
          'Total Cash',
          'Change',
          'Saved',
          'Market',
          'Currency',
          'Unaccounted',
          ...(corrected ? ['Starting balances'] : []),
          'Other',
        ],
        rows: points.map((p) => {
          const m = byMonth.get(p.month)!;
          return [
            <MonthButton key={p.month} text={monthCellText(m)} onClick={() => onSelect(p.month)} />,
            fmt(p.closing),
            fmt(p.totalCash),
            fmt(p.change),
            fmt(p.saved),
            fmt(p.market),
            p.currency === null ? (p.closing !== null ? 'n/a' : dash) : money(p.currency, currency),
            fmt(p.unaccounted),
            ...(corrected ? [fmt(p.start)] : []),
            fmt(p.other),
          ];
        }),
      }}
      panel={readout}
    >
      <div className="flex flex-col gap-1">
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={rows} syncId="nw" title="Net worth by month" {...events}>
            <ImportedShade runs={runs} />
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            {/* A band scale, as the bars below have: the points sit over their bars. */}
            <XAxis {...xAxis} scale="band" hide={hasDrivers} />
            <YAxis {...yAxis(currency)} />
            <Tooltip
              content={() => null}
              cursor={{ stroke: 'var(--chart-axis)' }}
              isAnimationActive={false}
            />
            <Line
              dataKey="totalCash"
              stroke="var(--chart-2)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
              activeDot={{ r: 3 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="closing"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
        {hasDrivers ? (
          <ResponsiveContainer width="100%" height={140}>
            <ComposedChart
              data={rows}
              syncId="nw"
              stackOffset="sign"
              title="What changed net worth each month"
              {...events}
            >
              <ImportedShade runs={runs} />
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis {...xAxis} />
              <YAxis {...yAxis(currency)} />
              <ReferenceLine y={0} stroke="var(--chart-axis)" />
              <Tooltip
                content={() => null}
                cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
                isAnimationActive={false}
              />
              {drivers.map((d) => (
                <Bar
                  key={d.key}
                  dataKey={d.key}
                  stackId="drivers"
                  fill={d.color}
                  maxBarSize={18}
                  className="cursor-pointer"
                  onClick={onBar}
                  isAnimationActive={false}
                >
                  {rows.map((r) => (
                    <Cell key={r.key} fillOpacity={opacity(r.key)} />
                  ))}
                </Bar>
              ))}
              <Line
                dataKey="change"
                stroke="none"
                dot={{ r: 2.5, fill: 'var(--foreground)', stroke: 'var(--card)', strokeWidth: 1 }}
                activeDot={false}
                isAnimationActive={false}
                legendType="none"
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : null}
      </div>
    </ChartCard>
  );
}
