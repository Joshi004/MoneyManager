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
import { axisProps } from '@/lib/chart-format';
import { useCompactMoney, useMoney } from '@/lib/format';
import { sumFigure, type Bucket } from '@/lib/report-view';
import {
  activeKey,
  bucketText,
  importedRuns,
  isImportedBucket,
  useMoneyAxis,
} from '@/lib/stats-view';
import { ChartReadout, ImportedShade, MonthButton } from './chart-parts';

const NAMES = { recorded: 'Recorded gaps', unexplained: 'Unexplained' } as const;
const DIM = 0.35;
const dash = '–';

/**
 * Tracking (UX_PLAN U13.4, was Unaccounted): money that left without a record each month, the
 * gaps recorded at close and the rest, stacked. A tap selects the month; the readout under the
 * chart shows it.
 */
export function TrackingCard({
  buckets,
  currency,
  selected,
  onSelect,
}: {
  buckets: readonly Bucket[];
  currency: string;
  selected: string | undefined;
  onSelect: (key: string) => void;
}) {
  const money = useMoney();
  const compact = useCompactMoney();
  const yAxis = useMoneyAxis();
  const [hover, setHover] = useState<string | null>(null);
  const barClicked = useRef(false);
  // Stable rows: Recharts resets its pointer state when its data changes, and hovering re-renders.
  const rows = useMemo(
    () =>
      buckets.map((b) => ({
        key: b.key,
        recorded: sumFigure(b, 'unaccountedRecorded'),
        unexplained: sumFigure(b, 'unaccountedUnexplained'),
      })),
    [buckets],
  );
  if (!rows.some((r) => (r.recorded ?? 0) !== 0 || (r.unexplained ?? 0) !== 0)) return null;
  const labels = new Map(buckets.map((b) => [b.key, b.label]));
  const shownKey = selected ?? hover ?? buckets.findLast((b) => b.months.length > 0)?.key;
  const shown = buckets.find((b) => b.key === shownKey);
  const shownRow = rows.find((r) => r.key === shownKey);
  const pick = (key: string | null) => {
    if (key && buckets.find((b) => b.key === key)?.months.length) onSelect(key);
  };
  // A bar's own click carries its row (a quick click can beat the chart's pointer state).
  const onBar = (bar: { payload?: { key?: unknown } }) => {
    // The chart's own click follows in the same event, with a band that may be stale: skip it.
    barClicked.current = true;
    setTimeout(() => (barClicked.current = false), 0);
    pick(typeof bar.payload?.key === 'string' ? bar.payload.key : null);
  };
  const opacity = (key: string) => (selected && key !== selected ? DIM : 1);
  const fmt = (v: number | null, f: (v: number) => string) => (v === null ? dash : f(v));

  return (
    <ChartCard
      title="Tracking"
      subtitle="Unaccounted by month: gaps recorded at close, and the rest (imported months: −Deficit)"
      testId="chart-unaccounted"
      legend={[
        { name: NAMES.recorded, color: 'var(--chart-7)' },
        { name: NAMES.unexplained, color: 'var(--chart-2)' },
      ]}
      table={{
        columns: ['', NAMES.recorded, NAMES.unexplained],
        rows: buckets.map((b, i) => [
          b.months.length > 0 ? (
            <MonthButton key={b.key} text={bucketText(b)} onClick={() => onSelect(b.key)} />
          ) : (
            b.label
          ),
          fmt(rows[i]!.recorded, (v) => money(v, currency)),
          fmt(rows[i]!.unexplained, (v) => money(v, currency)),
        ]),
      }}
      panel={
        shown && shownRow ? (
          <ChartReadout
            selected={selected === shown.key}
            {...(shown.months.length > 0 ? { onClick: () => onSelect(shown.key) } : {})}
          >
            {[
              shown.label,
              ...(isImportedBucket(shown) ? ['Imported · totals only'] : []),
              ...(shown.months.some((m) => m.current) ? ['so far'] : []),
              `Recorded ${fmt(shownRow.recorded, (v) => compact(v, currency))}`,
              `Unexplained ${fmt(shownRow.unexplained, (v) => compact(v, currency))}`,
            ].join(' · ')}
          </ChartReadout>
        ) : null
      }
    >
      <ResponsiveContainer width="100%" height={200}>
        <BarChart
          data={rows}
          stackOffset="sign"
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
          {(['recorded', 'unexplained'] as const).map((k) => (
            <Bar
              key={k}
              dataKey={k}
              stackId="u"
              fill={k === 'recorded' ? 'var(--chart-7)' : 'var(--chart-2)'}
              stroke="var(--card)"
              strokeWidth={1}
              maxBarSize={24}
              className="cursor-pointer"
              isAnimationActive={false}
              onClick={onBar}
            >
              {rows.map((r) => (
                <Cell key={r.key} fillOpacity={opacity(r.key)} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
