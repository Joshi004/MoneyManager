/**
 * Home's chart on the desktop (UX_PLAN U6): this month's spending added up day by day, last
 * month's in grey, and the limits' pace as a dotted line (linear limits L × d ÷ D, Due-at-once
 * ones whole from the 1st). Loaded as its own chunk (`React.lazy`), so Recharts stays out of the
 * main bundle. The figures for a day sit in a fixed readout under the chart (today's by default,
 * the hovered day's while the pointer is over it), and the Table view lists every day.
 */
import {
  cumulativeDaily,
  lastDayOfMonth,
  limitPaceSeries,
  type LimitPacing,
  type SpendingResponse,
} from '@mm/core';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartCard } from '@/components/charts';
import { axisProps } from '@/lib/chart-format';
import { monthLabel } from '@/lib/dates';
import { useAxisMoney, useMoney } from '@/lib/format';

const THIS = 'var(--chart-spending)';
const LAST = 'var(--chart-other)';
const PACE = 'var(--muted-foreground)';

interface Point {
  day: number;
  thisMonth: number | null;
  lastMonth: number | null;
  pace: number | null;
}

export default function SpendingChart({
  month,
  previousMonth,
  spending,
  previous,
  limits,
  today,
}: {
  month: string;
  previousMonth: string;
  spending: SpendingResponse;
  /** Last month's spending, once loaded. */
  previous: SpendingResponse | undefined;
  /** The limits in effect, in the base currency; none draws no pace line. */
  limits: { limit: number | null; pacing: LimitPacing }[];
  /** Days counted so far: today's day in the current month, all of a past one. */
  today: number;
}) {
  const money = useMoney();
  const axisMoney = useAxisMoney();
  const base = spending.baseCurrency;
  const whole = (minor: number) => money(minor, base, { whole: true });
  const days = Number(lastDayOfMonth(month).slice(8));
  const hasLimits = limits.some((l) => l.limit !== null);

  const rows = useMemo<Point[]>(() => {
    const now = cumulativeDaily(spending.daily, month, today);
    const last = previous ? cumulativeDaily(previous.daily, previousMonth) : [];
    const pace = hasLimits ? limitPaceSeries(limits, month) : [];
    return Array.from({ length: days }, (_, i) => ({
      day: i + 1,
      thisMonth: now[i]?.amount ?? null,
      // A longer last month stops at this month's last day; a shorter one at its own.
      lastMonth: last[i]?.amount ?? null,
      pace: pace[i]?.amount ?? null,
    }));
  }, [spending.daily, previous, month, previousMonth, today, limits, hasLimits, days]);

  const [hover, setHover] = useState<number | null>(null);
  const shown = rows[(hover ?? Math.max(today, 1)) - 1];

  const legend = [
    { name: monthLabel(month), color: THIS },
    { name: monthLabel(previousMonth), color: LAST },
    ...(hasLimits ? [{ name: 'Limit pace', color: PACE, dashed: true }] : []),
  ];
  const cell = (v: number | null) => (v === null ? '—' : whole(v));

  return (
    <ChartCard
      title="Spending this month"
      subtitle={`Added up day by day, in ${base}`}
      legend={legend}
      testId="spending-chart"
      table={{
        columns: [
          'Day',
          monthLabel(month),
          monthLabel(previousMonth),
          ...(hasLimits ? ['Limit pace'] : []),
        ],
        rows: rows.map((r) => [
          String(r.day),
          cell(r.thisMonth),
          cell(r.lastMonth),
          ...(hasLimits ? [cell(r.pace)] : []),
        ]),
      }}
      panel={
        shown ? (
          <div data-testid="spending-readout" className="text-sm tabular-nums">
            <p className="font-medium">Day {shown.day}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              <dt className="text-muted-foreground">{monthLabel(month)}</dt>
              <dd className="text-right font-medium">{cell(shown.thisMonth)}</dd>
              <dt className="text-muted-foreground">{monthLabel(previousMonth)}</dt>
              <dd className="text-right">{cell(shown.lastMonth)}</dd>
              {hasLimits ? (
                <>
                  <dt className="text-muted-foreground">Limit pace</dt>
                  <dd className="text-right">{cell(shown.pace)}</dd>
                </>
              ) : null}
            </dl>
          </div>
        ) : null
      }
    >
      <ResponsiveContainer width="100%" height={200}>
        <LineChart
          data={rows}
          onMouseMove={(s) => {
            const day = Number(s?.activeLabel);
            setHover(Number.isFinite(day) && day > 0 ? day : null);
          }}
          onMouseLeave={() => setHover(null)}
        >
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="day" {...axisProps} minTickGap={16} />
          <YAxis
            {...axisProps}
            axisLine={false}
            width={52}
            tickFormatter={(v: number) => axisMoney(v, base)}
          />
          {hasLimits ? (
            <Line
              dataKey="pace"
              stroke={PACE}
              strokeWidth={1.5}
              strokeDasharray="2 4"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          ) : null}
          <Line
            dataKey="lastMonth"
            stroke={LAST}
            strokeWidth={1.5}
            dot={false}
            activeDot={{ r: 3 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="thisMonth"
            stroke={THIS}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
