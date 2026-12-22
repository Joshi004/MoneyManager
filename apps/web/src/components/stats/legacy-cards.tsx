/**
 * Stats' cards that Session C of UX_PLAN U13 replaces (Where it went, Net worth): Spending by
 * category stacked by month, the Category breakdown and Total Cash and net worth, as Reports had
 * them, moved here from the route unchanged.
 */
import type { ReportMonth, ReportResponse } from '@mm/core';
import { XIcon } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard, TooltipBox } from '@/components/charts';
import { SectionTitle } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { axisProps } from '@/lib/chart-format';
import { useMoney } from '@/lib/format';
import {
  shortMonth,
  stackRows,
  stackSeries,
  transactionsLink,
  type Bucket,
  type ReportFilters,
} from '@/lib/report-view';
import { useMoneyAxis } from '@/lib/stats-view';

const CHART_HEIGHT = 220;

/** Summary figures show whole units (D2); chart tables and lists stay exact. */
const WHOLE = { whole: true } as const;

const monthNote = (m: ReportMonth): string | undefined =>
  [
    m.kind === 'imported' ? 'Imported' : null,
    m.current ? 'So far' : null,
    m.combinedFrom.length ? `With ${m.combinedFrom.map(shortMonth).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || undefined;

/** A month cell in a table: links to its month page; marks imported and current months. */
function MonthCell({ m }: { m: ReportMonth }) {
  return (
    <Link to={`/months/${m.month}`} className="text-primary hover:underline">
      {shortMonth(m.month)}
      {m.kind === 'imported' ? ' · imported' : ''}
      {m.current ? ' · so far' : ''}
    </Link>
  );
}

const dash = '–';

function PanelLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 hover:bg-accent"
    >
      {children}
    </Link>
  );
}

/** The panel under a chart for the selected bar. */
function SelectionPanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-secondary/40 p-2" data-testid="selection-panel">
      <div className="flex items-center justify-between px-3">
        <p className="text-sm font-medium">{title}</p>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="divide-y text-sm">{children}</div>
    </div>
  );
}

function useSelection(buckets: readonly Bucket[]) {
  const [label, setLabel] = useState<string | null>(null);
  const selected = buckets.find((b) => b.label === label) ?? null;
  return {
    selected,
    // A click on the chart without an active label (it can follow a bar's own click) keeps the
    // selection; only the panel's Close clears it.
    select: (value: unknown) => {
      if (typeof value === 'string') setLabel(value);
    },
    /** For a Bar's onClick: Recharts passes the bar's row as `payload`. */
    onBar: (bar: { payload?: { label?: unknown } }) =>
      setLabel(typeof bar.payload?.label === 'string' ? bar.payload.label : null),
    clear: () => setLabel(null),
  };
}

export function CategoryTrendChart({
  report,
  buckets,
  filters,
  categories,
}: {
  report: ReportResponse;
  buckets: Bucket[];
  filters: ReportFilters;
  categories: readonly { id: string; name: string; sortOrder: number }[];
}) {
  const money = useMoney();
  const yAxis = useMoneyAxis();
  const series = useMemo(() => stackSeries(report, categories), [report, categories]);
  const rows = useMemo(() => stackRows(buckets, series), [buckets, series]);
  const { selected, select, onBar, clear } = useSelection(buckets);
  const c = report.currency;
  if (series.length === 0) return null;
  const selectedRow = selected ? rows.find((r) => r.key === selected.key) : undefined;
  return (
    <ChartCard
      title={filters.categoryId ? 'Spending by sub-category' : 'Spending by category'}
      subtitle={
        series.length > 8 ? 'The 8 largest of the period; the rest as “Everything else”' : undefined
      }
      legend={series.map((s) => ({ name: s.name, color: s.color }))}
      table={{
        columns: ['', ...series.map((s) => s.name)],
        rows: rows.map((r) => [r.label, ...series.map((s) => money(Number(r[s.key]), c))]),
      }}
      testId="chart-category-trend"
      panel={
        selected && selectedRow ? (
          <SelectionPanel title={selected.label} onClose={clear}>
            {series
              .filter((s) => Number(selectedRow[s.key]) !== 0)
              .map((s) => (
                <PanelLink
                  key={s.key}
                  to={transactionsLink(
                    selected,
                    filters,
                    s.key === 'other' ? {} : { categoryId: s.key === 'none' ? null : s.key },
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-sm"
                      style={{ background: s.color }}
                    />
                    {s.name}
                  </span>
                  <span className="tabular-nums">{money(Number(selectedRow[s.key]), c)}</span>
                </PanelLink>
              ))}
          </SelectionPanel>
        ) : null
      }
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT + 20}>
        <BarChart data={rows} stackOffset="sign" onClick={(s) => select(s?.activeLabel)}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={12} />
          <YAxis {...yAxis(c)} />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={[...payload]
                    .reverse()
                    .filter((p) => Number(p.value) !== 0)
                    .map((p) => ({
                      name: String(series.find((s) => s.key === p.dataKey)?.name ?? p.name),
                      color: String(p.color),
                      value: money(Number(p.value), c),
                    }))}
                />
              ) : null
            }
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
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** The period's categories as sorted bars, each a link to its transactions (like Home). */
export function CategoryBreakdown({
  report,
  range,
  filters,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
}) {
  const money = useMoney();
  const list = report.categories;
  if (list.length === 0) return null;
  const max = Math.max(...list.map((x) => x.amount), 1);
  return (
    <section>
      <SectionTitle>Category breakdown</SectionTitle>
      <Card className="p-2" data-testid="category-breakdown">
        <ul>
          {list.map((x) => (
            <li key={x.categoryId ?? 'none'}>
              <Link
                to={transactionsLink(range, filters, { categoryId: x.categoryId })}
                className="block min-h-11 rounded-md px-2 py-1.5 hover:bg-accent/60"
              >
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{x.name}</span>
                  <span className="font-medium whitespace-nowrap tabular-nums">
                    {money(x.amount, report.currency, WHOLE)}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.max((Math.max(x.amount, 0) / max) * 100, 2)}%` }}
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

export function TotalCashChart({ months, currency }: { months: ReportMonth[]; currency: string }) {
  const money = useMoney();
  const yAxis = useMoneyAxis();
  const shown = months.filter((m) => !m.combinedInto);
  if (!shown.some((m) => m.totalCash !== null)) return null;
  const rows = shown.map((m) => ({
    label: shortMonth(m.month),
    totalCash: m.totalCash,
    cashAssetEq: m.cashAssetEq,
  }));
  // CashAsset Eq = Total Cash + Asset Value: the month-end net worth (SPEC v0.21, PLAN 8.7d).
  const names = { totalCash: 'Total Cash', cashAssetEq: 'Net worth' } as const;
  return (
    <ChartCard
      title="Total Cash and net worth"
      subtitle="Month-end, from the sheet or stored at the month's lock"
      legend={[
        { name: names.totalCash, color: 'var(--chart-1)' },
        { name: names.cashAssetEq, color: 'var(--chart-2)' },
      ]}
      table={{
        columns: ['', names.totalCash, names.cashAssetEq],
        rows: shown.map((m) => [
          <MonthCell key={m.month} m={m} />,
          m.totalCash === null ? dash : money(m.totalCash, currency),
          m.cashAssetEq === null ? dash : money(m.cashAssetEq, currency),
        ]),
      }}
      testId="chart-total-cash"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={16} />
          <YAxis {...yAxis(currency)} />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  note={monthNote(shown.find((m) => shortMonth(m.month) === label)!)}
                  rows={payload.map((p) => ({
                    name: names[p.dataKey as keyof typeof names],
                    color: String(p.color),
                    value: p.value == null ? dash : money(Number(p.value), currency),
                  }))}
                />
              ) : null
            }
          />
          <Line
            dataKey="totalCash"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          <Line
            dataKey="cashAssetEq"
            stroke="var(--chart-2)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
