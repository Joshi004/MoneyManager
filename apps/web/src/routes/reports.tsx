/**
 * Reports and trends (SPEC §6.9, Phase 6). Loaded as its own chunk, so Recharts stays out of the
 * main bundle. Period, filters and currency live in the URL; every chart has a Table view, and
 * tapping a bar selects its month or quarter, with links to the transactions behind it.
 */
import {
  currentMonth,
  niceAxisDomain,
  type ReportMonth,
  type ReportQuery,
  type ReportResponse,
} from '@mm/core';
import { DownloadIcon, LineChartIcon, XIcon } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AccountOptions } from '@/components/account-options';
import { SyncIndicator } from '@/components/app-status';
import { ChartCard, TooltipBox, type TableView, type TooltipRow } from '@/components/charts';
import { axisProps } from '@/lib/chart-format';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Card, Skeleton } from '@/components/ui/misc';
import { useAccounts, useCategories, useLabels, useReport, useSettings } from '@/data';
import { buildCategoryTree } from '@/lib/categories';
import { CSV_TYPE, saveFile } from '@/lib/download';
import { monthsCsv } from '@/lib/csv';
import { useAxisMoney, useMoney } from '@/lib/format';
import {
  PERIOD_LABEL,
  QUARTERLY_AFTER,
  bucketMonths,
  parsePeriod,
  percent,
  reportRange,
  shortMonth,
  stackRows,
  stackSeries,
  sumFigure,
  transactionsLink,
  type Bucket,
  type PeriodPreset,
  type ReportFilters,
} from '@/lib/report-view';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

const CHART_HEIGHT = 220;

type Money = ReturnType<typeof useMoney>;

/** Summary figures show whole units (D2); chart tables and lists stay exact. */
const WHOLE = { whole: true } as const;

export function ReportsPage() {
  const current = currentMonth();
  const [params, update] = useUrlParams();
  const period = parsePeriod(params, current);
  const accountId = params.get('accountId') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const labelId = params.get('label') ?? '';
  const currencyParam = params.get('currency') ?? '';

  const accounts = useAccounts();
  const categories = useCategories();
  const labels = useLabels();
  const { data: settings } = useSettings();
  const base = settings?.baseCurrency ?? 'INR';
  const currency = currencyParam || base;

  const query: ReportQuery = {
    ...(period.from ? { from: period.from } : {}),
    ...(period.to ? { to: period.to } : {}),
    ...(accountId ? { accountId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(labelId ? { labelId } : {}),
    ...(currency !== base ? { currency } : {}),
  };
  const report = useReport(query);
  const filters: ReportFilters = {
    ...(accountId ? { accountId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(labelId ? { labelId } : {}),
  };

  const currencies = useMemo(
    () => [...new Set([base, ...(accounts.data ?? []).map((a) => a.currency)])].sort(),
    [accounts.data, base],
  );
  const tree = useMemo(() => buildCategoryTree(categories.data ?? []), [categories.data]);
  const filtered = Boolean(accountId || categoryId || labelId);

  const set = (key: string, value: string) => update((p) => setOrDelete(p, key, value));
  const setPreset = (preset: PeriodPreset) =>
    update((p) => {
      setOrDelete(p, 'period', preset === '12m' ? '' : preset);
      if (preset === 'custom') {
        p.set('from', period.from ?? current);
        p.set('to', period.to ?? current);
      } else {
        p.delete('from');
        p.delete('to');
      }
    });

  return (
    <div>
      <PageHeader title="Reports" actions={<SyncIndicator />} />

      <div className="grid gap-2" role="group" aria-label="Report controls">
        <div className="grid grid-cols-2 gap-2">
          <NativeSelect
            aria-label="Period"
            value={period.preset}
            onChange={(e) => setPreset(e.target.value as PeriodPreset)}
          >
            {(Object.keys(PERIOD_LABEL) as PeriodPreset[]).map((p) => (
              <option key={p} value={p}>
                {PERIOD_LABEL[p]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Currency"
            value={currency}
            onChange={(e) => set('currency', e.target.value === base ? '' : e.target.value)}
          >
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c === base ? `${c} (base)` : c}
              </option>
            ))}
          </NativeSelect>
        </div>
        {period.preset === 'custom' ? (
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="month"
              aria-label="From month"
              value={period.from ?? ''}
              max={current}
              onChange={(e) => e.target.value && set('from', e.target.value)}
            />
            <Input
              type="month"
              aria-label="To month"
              value={period.to ?? ''}
              max={current}
              onChange={(e) => e.target.value && set('to', e.target.value)}
            />
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <NativeSelect
            aria-label="Account"
            className="col-span-2 sm:col-span-1"
            value={accountId}
            onChange={(e) => set('accountId', e.target.value)}
          >
            <option value="">All accounts</option>
            <AccountOptions
              accounts={accounts.data ?? []}
              label={(a) => `${a.name}${a.status === 'closed' ? ' (closed)' : ''}`}
            />
          </NativeSelect>
          <NativeSelect
            aria-label="Category"
            value={categoryId}
            onChange={(e) => set('categoryId', e.target.value)}
          >
            <option value="">All categories</option>
            {tree.map(({ parent, children }) =>
              children.length === 0 ? (
                <option key={parent.id} value={parent.id}>
                  {parent.name}
                </option>
              ) : (
                <optgroup key={parent.id} label={parent.name}>
                  <option value={parent.id}>{parent.name} (all)</option>
                  {children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ),
            )}
          </NativeSelect>
          <NativeSelect
            aria-label="Label"
            value={labelId}
            onChange={(e) => set('label', e.target.value)}
          >
            <option value="">All labels</option>
            {(labels.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-11 justify-self-start"
            onClick={() =>
              update((p) => {
                for (const key of ['accountId', 'categoryId', 'label']) p.delete(key);
              })
            }
          >
            <XIcon /> Clear filters
          </Button>
        ) : null}
      </div>

      {report.isPending ? (
        <div className="mt-4 space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : report.isLoadingError ? (
        <div className="mt-4">
          <ErrorState error={report.error} onRetry={() => report.refetch()} />
        </div>
      ) : (
        <ReportBody report={report.data} filters={filters} filtered={filtered} />
      )}
    </div>
  );
}

function ReportBody({
  report,
  filters,
  filtered,
}: {
  report: ReportResponse;
  filters: ReportFilters;
  filtered: boolean;
}) {
  const money = useMoney();
  const categories = useCategories();
  const c = report.currency;
  const quarterly = report.months.length > QUARTERLY_AFTER;
  const buckets = useMemo(() => bucketMonths(report.months, quarterly), [report.months, quarterly]);
  const range = reportRange(report);
  const combined = report.months.filter((m) => m.combinedInto);
  const hasData =
    report.months.some(
      (m) => (m.spending ?? 0) !== 0 || (m.income ?? 0) !== 0 || m.totalCash !== null,
    ) || report.categories.length > 0;

  if (!hasData) {
    return (
      <div className="mt-4">
        <EmptyState icon={<LineChartIcon className="size-6" />} title="Nothing in this period">
          Pick a longer period, or clear the filters.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground" data-testid="report-period">
        {shortMonth(report.from)} – {shortMonth(report.to)}
        {quarterly ? ' · bars by quarter' : ''}
        {c !== report.baseCurrency ? ` · in ${c}, each month at its month-end rate` : ''}
      </p>
      <Notices report={report} filtered={filtered} />
      {filtered ? (
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Spending with these filters</p>
          <p className="text-2xl font-semibold tabular-nums" data-testid="filtered-spending">
            {money(
              report.categories.reduce((s, x) => s + x.amount, 0),
              c,
            )}
          </p>
        </Card>
      ) : (
        <Totals report={report} money={money} />
      )}

      {!filtered ? (
        <>
          <IncomeSpendingChart buckets={buckets} currency={c} filters={filters} money={money} />
          <SavingsRateChart months={report.months} currency={c} money={money} />
        </>
      ) : null}

      <CategoryTrendChart
        report={report}
        buckets={buckets}
        filters={filters}
        money={money}
        categories={categories.data ?? []}
      />
      <CategoryBreakdown report={report} range={range} filters={filters} money={money} />

      {report.balance ? <BalanceChart report={report} money={money} /> : null}

      {!filtered ? (
        <>
          <TotalCashChart months={report.months} currency={c} money={money} />
          <UnaccountedChart buckets={buckets} currency={c} money={money} />
        </>
      ) : null}

      <MerchantList report={report} range={range} filters={filters} money={money} />
      <LabelList report={report} range={range} filters={filters} money={money} />

      {combined.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {combined
            .map((m) => `${shortMonth(m.month)} is combined with ${shortMonth(m.combinedInto!)}`)
            .join('; ')}
          : the sheet skipped it, so its spending counts in the next month.
        </p>
      ) : null}

      {!filtered ? (
        <Button
          variant="outline"
          onClick={() =>
            void saveFile(
              `moneymanager-months-${report.from}_${report.to}.csv`,
              monthsCsv(report),
              CSV_TYPE,
            )
          }
        >
          <DownloadIcon /> Monthly summaries (CSV)
        </Button>
      ) : null}
    </div>
  );
}

function Notices({ report, filtered }: { report: ReportResponse; filtered: boolean }) {
  const n = report.unconvertedCount;
  return (
    <>
      {filtered ? (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground">
          The month figures (income, savings, Total Cash, Unaccounted) are for the whole household,
          so they're hidden while a filter is set.
        </p>
      ) : null}
      {n > 0 ? (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground">
          {n === 1 ? '1 transaction' : `${n} transactions`} in another currency{' '}
          {n === 1 ? 'has' : 'have'} no exchange rate and {n === 1 ? "isn't" : "aren't"} counted.
          Open and save {n === 1 ? 'it' : 'each one'} to value it.
        </p>
      ) : null}
      {report.missingRates.length > 0 ? (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground">
          No {report.currency} rate for {report.missingRates.map(shortMonth).join(', ')}: those
          months are left out. Try again later.
        </p>
      ) : null}
    </>
  );
}

function Totals({ report, money }: { report: ReportResponse; money: Money }) {
  const t = report.totals;
  const c = report.currency;
  return (
    <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4" data-testid="report-totals">
      <Tile label="Income" value={money(t.income, c, WHOLE)} className="text-income-strong" />
      <Tile label="Spending" value={money(t.spending, c, WHOLE)} />
      <Tile label="Savings" value={money(t.savings, c, WHOLE)} hint="closed and imported months" />
      <Tile label="Savings rate" value={percent(t.savingsRateBp)} />
    </Card>
  );
}

function Tile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold whitespace-nowrap tabular-nums ${className ?? ''}`}>
        {value}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

// ---------- Shared bits ----------

const monthNote = (m: ReportMonth): string | undefined =>
  [
    m.kind === 'imported' ? 'Imported' : null,
    m.current ? 'So far' : null,
    m.combinedFrom.length ? `With ${m.combinedFrom.map(shortMonth).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || undefined;

const bucketNote = (b: Bucket): string | undefined =>
  b.months.length === 1 ? monthNote(b.months[0]!) : undefined;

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

/** Gridlines on a money axis: 4 equal steps of 1, 2 or 5 × 10ⁿ (niceAxisDomain). */
const MONEY_INTERVALS = 4;

/** Y-axis props for a money axis: round gridlines, compact labels that follow the number format. */
function useMoneyAxis() {
  const label = useAxisMoney();
  return (currency: string) => ({
    ...axisProps,
    axisLine: false,
    width: 56,
    domain: (range: readonly [number, number]) => niceAxisDomain(range, MONEY_INTERVALS),
    tickCount: MONEY_INTERVALS + 1,
    tickFormatter: (v: number) => label(v, currency),
  });
}

// ---------- Charts ----------

function IncomeSpendingChart({
  buckets,
  currency,
  filters,
  money,
}: {
  buckets: Bucket[];
  currency: string;
  filters: ReportFilters;
  money: Money;
}) {
  const yAxis = useMoneyAxis();
  const rows = buckets.map((b) => ({
    label: b.label,
    income: sumFigure(b, 'income'),
    spending: sumFigure(b, 'spending'),
  }));
  const { selected, select, onBar, clear } = useSelection(buckets);
  const table: TableView = {
    columns: ['', 'Income', 'Spending', 'Savings', 'Savings rate'],
    rows: buckets.map((b) => {
      const income = sumFigure(b, 'income');
      const savings = sumFigure(b, 'savings');
      const savingsIncome = b.months
        .filter((m) => m.savings !== null)
        .reduce((s, m) => s + (m.income ?? 0), 0);
      return [
        b.months.length === 1 ? <MonthCell m={b.months[0]!} /> : b.label,
        income === null ? dash : money(income, currency),
        sumFigure(b, 'spending') === null ? dash : money(sumFigure(b, 'spending')!, currency),
        savings === null ? dash : money(savings, currency),
        savings === null || savingsIncome <= 0
          ? dash
          : percent(Math.round((savings / savingsIncome) * 10_000)),
      ];
    }),
  };
  return (
    <ChartCard
      title="Income and spending"
      subtitle="Tap a bar for the transactions behind it"
      legend={[
        { name: 'Income', color: 'var(--chart-income)' },
        { name: 'Spending', color: 'var(--chart-spending)' },
      ]}
      table={table}
      testId="chart-income-spending"
      panel={
        selected ? (
          <SelectionPanel title={selected.label} onClose={clear}>
            <PanelLink to={transactionsLink(selected, filters)}>
              <span>Spending</span>
              <span className="tabular-nums">
                {money(sumFigure(selected, 'spending') ?? 0, currency, WHOLE)}
              </span>
            </PanelLink>
            {selected.months.some((m) => m.kind === 'live') ? (
              <PanelLink to={transactionsLink(selected, filters, { kind: 'income' })}>
                <span>Income</span>
                <span className="tabular-nums">
                  {money(sumFigure(selected, 'income') ?? 0, currency, WHOLE)}
                </span>
              </PanelLink>
            ) : null}
            {selected.months.map((m) => (
              <PanelLink key={m.month} to={`/months/${m.month}`}>
                <span>{shortMonth(m.month)} month page</span>
                <span className="text-muted-foreground">{percent(m.savingsRateBp)} saved</span>
              </PanelLink>
            ))}
          </SelectionPanel>
        ) : null
      }
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart data={rows} barGap={2} onClick={(s) => select(s?.activeLabel)}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={12} />
          <YAxis {...yAxis(currency)} />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const b = buckets.find((x) => x.label === label);
              return (
                <TooltipBox
                  title={String(label)}
                  note={b ? bucketNote(b) : undefined}
                  rows={payload.map((p): TooltipRow => ({
                    name: p.name === 'income' ? 'Income' : 'Spending',
                    color: String(p.color),
                    value: p.value == null ? dash : money(Number(p.value), currency),
                  }))}
                />
              );
            }}
          />
          <Bar
            dataKey="income"
            isAnimationActive={false}
            fill="var(--chart-income)"
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            className="cursor-pointer"
            onClick={onBar}
          />
          <Bar
            dataKey="spending"
            isAnimationActive={false}
            fill="var(--chart-spending)"
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            className="cursor-pointer"
            onClick={onBar}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function SavingsRateChart({
  months,
  currency,
  money,
}: {
  months: ReportMonth[];
  currency: string;
  money: Money;
}) {
  const shown = months.filter((m) => !m.combinedInto);
  const rows = shown.map((m) => ({
    label: shortMonth(m.month),
    rate: m.savingsRateBp === null ? null : m.savingsRateBp / 100,
  }));
  if (!shown.some((m) => m.savingsRateBp !== null)) return null;
  return (
    <ChartCard
      title="Savings rate"
      subtitle="(Income − spending − unexplained) ÷ income, for closed and imported months"
      table={{
        columns: ['', 'Savings', 'Income', 'Rate'],
        rows: shown.map((m) => [
          <MonthCell key={m.month} m={m} />,
          m.savings === null ? dash : money(m.savings, currency),
          m.income === null ? dash : money(m.income, currency),
          percent(m.savingsRateBp),
        ]),
      }}
      testId="chart-savings-rate"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT - 40}>
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={16} />
          <YAxis {...axisProps} axisLine={false} width={44} unit="%" />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={[
                    {
                      name: 'Savings rate',
                      color: 'var(--chart-1)',
                      value:
                        payload[0]!.value == null
                          ? dash
                          : `${Number(payload[0]!.value).toFixed(1)} %`,
                    },
                  ]}
                />
              ) : null
            }
          />
          <Line
            dataKey="rate"
            stroke="var(--chart-1)"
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

function CategoryTrendChart({
  report,
  buckets,
  filters,
  money,
  categories,
}: {
  report: ReportResponse;
  buckets: Bucket[];
  filters: ReportFilters;
  money: Money;
  categories: { id: string; name: string; sortOrder: number }[];
}) {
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
function CategoryBreakdown({
  report,
  range,
  filters,
  money,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
  money: Money;
}) {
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

function TotalCashChart({
  months,
  currency,
  money,
}: {
  months: ReportMonth[];
  currency: string;
  money: Money;
}) {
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

function UnaccountedChart({
  buckets,
  currency,
  money,
}: {
  buckets: Bucket[];
  currency: string;
  money: Money;
}) {
  const yAxis = useMoneyAxis();
  const rows = buckets.map((b) => ({
    label: b.label,
    recorded: sumFigure(b, 'unaccountedRecorded'),
    unexplained: sumFigure(b, 'unaccountedUnexplained'),
  }));
  const { selected, select, onBar, clear } = useSelection(buckets);
  if (!rows.some((r) => (r.recorded ?? 0) !== 0 || (r.unexplained ?? 0) !== 0)) return null;
  const names = { recorded: 'Recorded gaps', unexplained: 'Unexplained' } as const;
  return (
    <ChartCard
      title="Unaccounted"
      subtitle="Money that left without a record: gaps recorded at close, and the rest (imported months: −Deficit)"
      legend={[
        { name: names.recorded, color: 'var(--chart-7)' },
        { name: names.unexplained, color: 'var(--chart-2)' },
      ]}
      table={{
        columns: ['', names.recorded, names.unexplained],
        rows: buckets.map((b, i) => [
          b.months.length === 1 ? <MonthCell m={b.months[0]!} /> : b.label,
          rows[i]!.recorded === null ? dash : money(rows[i]!.recorded!, currency),
          rows[i]!.unexplained === null ? dash : money(rows[i]!.unexplained!, currency),
        ]),
      }}
      testId="chart-unaccounted"
      panel={
        selected ? (
          <SelectionPanel title={selected.label} onClose={clear}>
            {selected.months.map((m) => (
              <PanelLink key={m.month} to={`/months/${m.month}`}>
                <span>{shortMonth(m.month)} month page</span>
                <span className="tabular-nums">
                  {m.unaccountedUnexplained === null
                    ? dash
                    : money(m.unaccountedUnexplained, currency)}
                </span>
              </PanelLink>
            ))}
          </SelectionPanel>
        ) : null
      }
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart data={rows} stackOffset="sign" onClick={(s) => select(s?.activeLabel)}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={12} />
          <YAxis {...yAxis(currency)} />
          <ReferenceLine y={0} stroke="var(--chart-axis)" />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const b = buckets.find((x) => x.label === label);
              return (
                <TooltipBox
                  title={String(label)}
                  note={b ? bucketNote(b) : undefined}
                  rows={payload.map((p) => ({
                    name: names[p.dataKey as keyof typeof names],
                    color: String(p.color),
                    value: p.value == null ? dash : money(Number(p.value), currency),
                  }))}
                />
              );
            }}
          />
          <Bar
            dataKey="recorded"
            stackId="u"
            fill="var(--chart-7)"
            stroke="var(--card)"
            strokeWidth={1}
            maxBarSize={24}
            className="cursor-pointer"
            onClick={onBar}
            isAnimationActive={false}
          />
          <Bar
            dataKey="unexplained"
            stackId="u"
            fill="var(--chart-2)"
            stroke="var(--card)"
            strokeWidth={1}
            maxBarSize={24}
            className="cursor-pointer"
            onClick={onBar}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function BalanceChart({ report, money }: { report: ReportResponse; money: Money }) {
  const yAxis = useMoneyAxis();
  const b = report.balance!;
  const rows = [
    ...b.points.map((p) => ({ label: shortMonth(p.month), balance: p.balance })),
    { label: 'Today', balance: b.today },
  ];
  return (
    <ChartCard
      title={`${b.name}: balance`}
      subtitle={`Month-end balances in ${b.currency}, from the month closes and the sheet, and today's`}
      table={{
        columns: ['', 'Balance'],
        rows: rows.map((r) => [r.label, money(r.balance, b.currency)]),
      }}
      testId="chart-balance"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={16} />
          <YAxis {...yAxis(b.currency)} />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={[
                    {
                      name: 'Balance',
                      color: 'var(--chart-1)',
                      value: money(Number(payload[0]!.value), b.currency),
                    },
                  ]}
                />
              ) : null
            }
          />
          <Line
            dataKey="balance"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={rows.length < 30 ? { r: 3 } : false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function MerchantList({
  report,
  range,
  filters,
  money,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
  money: Money;
}) {
  if (report.merchants.length === 0) return null;
  return (
    <section>
      <SectionTitle>Top merchants</SectionTitle>
      <Card className="divide-y p-1" data-testid="merchant-list">
        {report.merchants.map((m) => (
          <PanelLink key={m.key} to={transactionsLink(range, filters, { merchant: m.name })}>
            <span className="truncate">
              {m.name} <span className="text-muted-foreground">· {m.count}</span>
            </span>
            <span className="font-medium whitespace-nowrap tabular-nums">
              {money(m.amount, report.currency, WHOLE)}
            </span>
          </PanelLink>
        ))}
      </Card>
      {report.noMerchant.count > 0 ? (
        <p className="mt-1 px-2 text-xs text-muted-foreground">
          {money(report.noMerchant.amount, report.currency, WHOLE)} in {report.noMerchant.count}{' '}
          transaction{report.noMerchant.count === 1 ? '' : 's'} without a merchant isn't listed.
        </p>
      ) : null}
    </section>
  );
}

function LabelList({
  report,
  range,
  filters,
  money,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
  money: Money;
}) {
  if (report.labels.length === 0) return null;
  return (
    <section>
      <SectionTitle>Spending by label</SectionTitle>
      <Card className="divide-y p-1" data-testid="label-list">
        {report.labels.map((l) => (
          <PanelLink key={l.labelId} to={transactionsLink(range, filters, { label: l.labelId })}>
            <span className="truncate">{l.name}</span>
            <span className="font-medium whitespace-nowrap tabular-nums">
              {money(l.amount, report.currency, WHOLE)}
            </span>
          </PanelLink>
        ))}
      </Card>
    </section>
  );
}
