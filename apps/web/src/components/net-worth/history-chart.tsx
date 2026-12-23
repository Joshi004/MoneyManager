/**
 * Net worth's History (SPEC §6.6, v0.41; UX_PLAN U11.5, decision 12): the stored month-end
 * figures as an area (gaps where a month has none), this month so far as a dashed segment from
 * last month-end (a lone dot when last month has no figure), ranges 1Y · 3Y · 5Y · All. A tap or
 * click on a month, Enter on the focused chart, or a month in the Table view opens its waterfall
 * (`?month=`). A fixed readout under the chart shows the picked month. Loaded as its own chunk
 * (`React.lazy`), so Recharts stays out of the main bundle.
 */
import type { HistoryPoint, HistoryRange } from '@mm/core';
import { HISTORY_RANGES } from '@mm/core';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartCard } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { axisProps } from '@/lib/chart-format';
import { useAxisMoney, useMoney } from '@/lib/format';
import {
  bridgeTableParts,
  RANGE_LABEL,
  changeText,
  niceTicks,
  partCell,
  shortMonth,
  signedAmount,
  type MonthRow,
} from '@/lib/net-worth';

const LINE = 'var(--primary)';

/** "Nov 26" on the axis. */
function tick(month: string): string {
  return `${shortMonth(month).slice(0, 4)}${month.slice(2, 4)}`;
}

export default function HistoryChart({
  points,
  rows,
  base,
  current,
  range,
  onRange,
  onMonth,
}: {
  points: readonly HistoryPoint[];
  /** The range's months, newest first (the Table view). */
  rows: readonly MonthRow[];
  base: string;
  current: string;
  range: HistoryRange;
  onRange: (range: HistoryRange) => void;
  onMonth: (month: string) => void;
}) {
  const money = useMoney();
  const axisMoney = useAxisMoney();
  const whole = (minor: number) => money(minor, base, { whole: true });
  const byMonth = useMemo(() => new Map(rows.map((r) => [r.month, r])), [rows]);
  const tableParts = bridgeTableParts(rows);
  const data = useMemo(
    () =>
      points.map((p, i) => ({
        ...p,
        // A month with a figure between two without one has no line: draw it as a dot.
        alone:
          p.value !== null &&
          (points[i - 1]?.value ?? null) === null &&
          (points[i + 1]?.value ?? null) === null,
        // This month with no figure for last month: the dashed segment is a lone dot.
        liveAlone: p.month === current && p.live !== null && (points[i - 1]?.live ?? null) === null,
      })),
    [points, current],
  );
  const ticks = useMemo(
    () =>
      niceTicks(points.flatMap((p) => [p.value, p.live]).filter((v): v is number => v !== null)),
    [points],
  );
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const index = Math.min(hover ?? picked ?? data.length - 1, data.length - 1);
  const shown = data[index];
  const openable = (month: string) => byMonth.has(month);
  const hasImported = points.some((p) => p.imported && p.value !== null);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' && shown && openable(shown.month)) {
      e.preventDefault();
      onMonth(shown.month);
      return;
    }
    const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (delta === 0) return;
    e.preventDefault();
    setPicked(Math.min(data.length - 1, Math.max(0, index + delta)));
  }

  const indexOf = (label: unknown) => data.findIndex((d) => d.month === label);

  let readout: string | null = null;
  if (shown) {
    const row = byMonth.get(shown.month);
    const isCurrent = shown.month === current;
    const value = isCurrent ? shown.live : shown.value;
    const parts = [`${shortMonth(shown.month)}${isCurrent ? ' so far' : ''}`];
    if (value !== null) {
      parts.push(whole(value));
      if (row?.change != null && row.change !== 0) {
        const c = changeText(row.change, value - row.change);
        parts.push(`${c.arrow} ${whole(c.amount)}`);
      }
    } else parts.push(row?.status === 'notClosed' ? 'not closed' : 'no month-end figure');
    readout = parts.join(' · ');
  }

  return (
    <ChartCard
      title="History"
      level={2}
      subtitle={
        hasImported
          ? 'Net worth at each month-end; imported months from your sheet'
          : 'Net worth at each month-end'
      }
      testId="nw-history"
      legend={[
        { name: 'Month-end', color: LINE },
        { name: 'This month so far', color: LINE, dashed: true },
      ]}
      controls={
        <SegmentedControl
          aria-label="History range"
          value={range}
          onChange={onRange}
          options={HISTORY_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] }))}
        />
      }
      table={{
        columns: ['Month', 'Net worth', 'Change', ...tableParts.map((p) => p.label)],
        rows: rows.map((r) => [
          <button
            key={r.month}
            type="button"
            onClick={() => onMonth(r.month)}
            className="-mx-1 cursor-pointer rounded px-1 text-left font-medium whitespace-nowrap text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {shortMonth(r.month)}
            {r.status === 'current' ? ' so far' : ''}
          </button>,
          r.status === 'notClosed' ? 'Not closed' : r.closing === null ? '—' : whole(r.closing),
          r.change === null ? '—' : signedAmount(r.change, whole),
          ...tableParts.map((p) =>
            r.status === 'notClosed' ? '' : partCell(r.bridge, p.part, whole),
          ),
        ]),
      }}
      panel={
        readout ? (
          <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <p
              data-testid="nw-history-readout"
              aria-live="polite"
              className="text-sm font-medium tabular-nums"
            >
              {readout}
            </p>
            {shown && openable(shown.month) ? (
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2 sm:-mr-2 sm:ml-0"
                onClick={() => onMonth(shown.month)}
              >
                Explain {shortMonth(shown.month)}
              </Button>
            ) : null}
          </div>
        ) : null
      }
    >
      <div
        role="group"
        tabIndex={0}
        aria-label="History: use the left and right arrow keys to pick a month, Enter to explain it"
        onKeyDown={onKeyDown}
        className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart
            data={data}
            className="cursor-pointer"
            onMouseMove={(s) => {
              const i = indexOf(s?.activeLabel);
              setHover(i === -1 ? null : i);
            }}
            onMouseLeave={() => setHover(null)}
            onClick={(s) => {
              const i = indexOf(s?.activeLabel);
              if (i === -1) return;
              setPicked(i);
              if (openable(data[i]!.month)) onMonth(data[i]!.month);
            }}
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="month"
              {...axisProps}
              tickFormatter={tick}
              minTickGap={16}
              interval="preserveStartEnd"
            />
            <YAxis
              {...axisProps}
              axisLine={false}
              width={56}
              ticks={ticks}
              domain={ticks.length > 0 ? [ticks[0]!, ticks.at(-1)!] : ['auto', 'auto']}
              tickFormatter={(v: number) => axisMoney(v, base)}
            />
            <Area
              dataKey="value"
              type="linear"
              stroke={LINE}
              strokeWidth={2}
              fill={LINE}
              fillOpacity={0.12}
              connectNulls={false}
              isAnimationActive={false}
              activeDot={{ r: 4 }}
              dot={(p: { cx?: number; cy?: number; index?: number }) =>
                p.index !== undefined && data[p.index]?.alone && p.cx != null && p.cy != null ? (
                  <circle key={p.index} cx={p.cx} cy={p.cy} r={3} fill={LINE} />
                ) : (
                  <g key={p.index} />
                )
              }
            />
            <Area
              dataKey="live"
              type="linear"
              stroke={LINE}
              strokeWidth={2}
              strokeDasharray="5 4"
              fill="none"
              connectNulls={false}
              isAnimationActive={false}
              activeDot={{ r: 4 }}
              dot={(p: { cx?: number; cy?: number; index?: number }) =>
                p.index !== undefined &&
                data[p.index]?.liveAlone &&
                p.cx != null &&
                p.cy != null ? (
                  <circle
                    key={p.index}
                    cx={p.cx}
                    cy={p.cy}
                    r={4}
                    fill="var(--card)"
                    stroke={LINE}
                    strokeWidth={2}
                  />
                ) : (
                  <g key={p.index} />
                )
              }
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
