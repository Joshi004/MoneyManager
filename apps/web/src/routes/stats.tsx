/**
 * Stats (SPEC §6.9, UX_PLAN U13; was Reports). Loaded as its own chunk, so Recharts stays out of
 * the main bundle. The period, the filters, the currency, the card views and the selection live
 * in the URL (`lib/stats-url.ts`; old `/reports?…` links keep working). Two reports: the period's
 * and the comparison span's (the previous period and the 12 months before, for the comparisons).
 */
import {
  comparisonSpan,
  currentMonth,
  todayLocal,
  type MonthSpan,
  type StatsPeriod,
} from '@mm/core';
import { Menu } from '@base-ui/react/menu';
import { DownloadIcon, EllipsisIcon } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { LargeTitleHeader } from '@/components/page-header';
import { PeriodControl } from '@/components/stats/period-control';
import { StatsBody } from '@/components/stats/stats-body';
import { StatsFilters } from '@/components/stats/stats-filters';
import { ErrorState } from '@/components/states';
import { MENU_ITEM, MENU_POPUP } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/misc';
import { useAccounts, useCategories, useLabels, useSettings, useStatsReports } from '@/data';
import { CSV_TYPE, saveFile } from '@/lib/download';
import { monthsCsv } from '@/lib/csv';
import { useLayout } from '@/lib/layout';
import {
  STATS_SELECTION_PARAMS,
  periodParams,
  readStatsParams,
  statsQuery,
  type StatsTrend,
  type StatsWhere,
} from '@/lib/stats-url';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

const FILTER_PARAMS = ['accountId', 'categoryId', 'label'] as const;

export function StatsPage() {
  const current = currentMonth();
  const today = todayLocal();
  const [params, update] = useUrlParams();
  const p = readStatsParams(params, current);
  const { layout } = useLayout();

  const accounts = useAccounts();
  const categories = useCategories();
  const labels = useLabels();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const currency = p.currency ?? base;

  const query = statsQuery(p, base);
  const { report, compare } = useStatsReports(query, comparisonSpan(p.period, p.range));
  const filtered = Boolean(p.filters.accountId || p.filters.categoryId || p.filters.labelId);

  const currencies = useMemo(
    () => [...new Set([base, ...(accounts.data ?? []).map((a) => a.currency)])].sort(),
    [accounts.data, base],
  );

  const setPeriod = (period: StatsPeriod) => update((q) => periodParams(q, period));
  const setCustom = (span: MonthSpan) => update((q) => periodParams(q, 'custom', span));
  const setTrend = (trend: StatsTrend) =>
    update((q) => setOrDelete(q, 'trend', trend === 'rate' ? 'rate' : ''));
  const setWhere = (where: StatsWhere) =>
    update((q) => setOrDelete(q, 'where', where === 'months' ? 'months' : ''));
  const clearSelection = useCallback(
    () =>
      update((q) => {
        for (const key of STATS_SELECTION_PARAMS) q.delete(key);
      }),
    [update],
  );

  const exportCsv = () => {
    const r = report.data;
    if (r) void saveFile(`moneymanager-months-${r.from}_${r.to}.csv`, monthsCsv(r), CSV_TYPE);
  };

  return (
    <div>
      <LargeTitleHeader
        title="Stats"
        actions={
          <Menu.Root>
            <Menu.Trigger
              aria-label="Stats options"
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-fine:size-9"
            >
              <EllipsisIcon aria-hidden className="size-5" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
                <Menu.Popup className={MENU_POPUP}>
                  <Menu.Item
                    className={MENU_ITEM}
                    disabled={!report.data || filtered}
                    onClick={exportCsv}
                  >
                    <DownloadIcon aria-hidden /> Export monthly summaries (CSV)
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        }
      />

      <div className="flex flex-col gap-2">
        <PeriodControl
          period={p.period}
          range={report.data ? { from: report.data.from, to: report.data.to } : p.range}
          current={current}
          onPeriod={setPeriod}
          onCustom={setCustom}
        />
        <StatsFilters
          filters={p.filters}
          currency={currency}
          base={base}
          currencies={currencies}
          accounts={accounts.data ?? []}
          categories={categories.data ?? []}
          labels={labels.data ?? []}
          onChange={(key, value) => update((q) => setOrDelete(q, key, value))}
          onClear={() =>
            update((q) => {
              for (const key of FILTER_PARAMS) q.delete(key);
            })
          }
        />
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
        <StatsBody
          report={report.data}
          query={query}
          compareMonths={compare?.data?.months ?? null}
          stale={report.isPlaceholderData}
          params={p}
          filters={p.filters}
          categories={categories.data ?? []}
          current={current}
          today={today}
          inline={layout === 'desktop'}
          onTrend={setTrend}
          onWhere={setWhere}
          onClearSelection={clearSelection}
        />
      )}
    </div>
  );
}
