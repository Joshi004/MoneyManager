import { ledgerTotals } from '@mm/core';
import { ListIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { DayGroup } from '@/components/transactions/day-group';
import { FilterBar } from '@/components/transactions/filter-bar';
import { ListHeader } from '@/components/transactions/list-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { useAccounts, useCategories, useLabels, useSettings, useTransactions } from '@/data';
import { useMoney } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import {
  exportSpan,
  groupLedger,
  listMeasure,
  listQuery,
  readListParams,
  sortLedger,
  summaryParts,
} from '@/lib/transactions-list';
import { useExportTransactions } from '@/lib/use-export-transactions';
import { useMonthParam } from '@/lib/use-month-param';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

/**
 * The ledger (PLAN 1.21, UX_PLAN U9): one month (or a label's every month, or a Stats
 * drill-down's range), in day groups with each day's net spending, under a header with the
 * summary of the filtered list, the search, and filter chips. Every filter lives in the URL.
 */
export function TransactionsPage() {
  const [month, setMonth] = useMonthParam();
  const [params, update] = useUrlParams();
  const p = readListParams(params);
  const { layout } = useLayout();
  const money = useMoney();

  // Search input is debounced into the URL.
  const [search, setSearch] = useState(p.q);
  // Keep the box in step when the URL changes elsewhere (e.g. "Clear filters").
  const [syncedQ, setSyncedQ] = useState(p.q);
  if (p.q !== syncedQ) {
    setSyncedQ(p.q);
    setSearch(p.q);
  }
  useEffect(() => {
    const id = setTimeout(() => {
      if (search.trim() !== p.q) update((next) => setOrDelete(next, 'q', search.trim()));
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const accounts = useAccounts();
  const categories = useCategories();
  const labels = useLabels();
  const { data: settings } = useSettings();
  const baseCurrency = settings?.baseCurrency ?? 'INR';
  const query = listQuery(p, month);
  const txns = useTransactions(query);
  const { exporting, exportCsv } = useExportTransactions(query, exportSpan(p, month));

  const list = useMemo(() => txns.data ?? [], [txns.data]);
  const days = useMemo(() => groupLedger(list, baseCurrency), [list, baseCurrency]);
  const byAmount = useMemo(
    () => (p.sort === 'amount' ? sortLedger(list, 'amount') : []),
    [list, p.sort],
  );
  const totals = useMemo(() => ledgerTotals(list, baseCurrency), [list, baseCurrency]);
  const measure = listMeasure(p);
  const labelName = labels.data?.find((l) => l.id === p.label)?.name;

  const rowProps = { accounts: accounts.data ?? [], categories: categories.data ?? [] };

  const summary =
    txns.data && list.length > 0 ? (
      <p
        data-testid="list-summary"
        className="mt-2 px-1 text-subhead text-muted-foreground tabular-nums"
      >
        <span>
          {list.length} transaction{list.length === 1 ? '' : 's'}
        </span>
        {summaryParts(totals, (minor) => money(minor, baseCurrency, { whole: true })).map(
          (part) => ` · ${part}`,
        )}
      </p>
    ) : null;

  return (
    <div>
      <ListHeader
        layout={layout}
        search={search}
        onSearch={setSearch}
        sort={p.sort}
        onSort={(sort) =>
          update((next) => setOrDelete(next, 'sort', sort === 'amount' ? sort : ''))
        }
        month={month}
        onMonth={setMonth}
        label={Boolean(p.label)}
        labelName={labelName}
        ranged={p.ranged}
        summary={summary}
        exporting={exporting}
        canExport={list.length > 0}
        onExport={() => void exportCsv()}
      />

      <FilterBar
        params={p}
        accounts={accounts.data ?? []}
        categories={categories.data ?? []}
        labels={labels.data ?? []}
        update={update}
        className="mt-2"
      />

      <div className="mt-2">
        {txns.isPending ? (
          <LoadingList rows={6} />
        ) : txns.isLoadingError ? (
          <ErrorState error={txns.error} onRetry={() => txns.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<ListIcon className="size-6" />}
            title={p.filtered ? 'Nothing matches these filters' : 'No transactions this month'}
            action={
              p.filtered ? null : (
                <Button asChild>
                  <Link to="/add">Add a transaction</Link>
                </Button>
              )
            }
          />
        ) : p.sort === 'amount' ? (
          // Largest first: no day groups, so each row shows its date.
          <Card className="mt-2 p-1" aria-label="Transactions by amount">
            {byAmount.map((t) => (
              <TransactionRow key={t.id} txn={t} {...rowProps} showDate />
            ))}
          </Card>
        ) : (
          <div className="space-y-2">
            {days.map((day) => (
              <DayGroup
                key={day.date}
                date={day.date}
                totals={day.totals}
                measure={measure}
                baseCurrency={baseCurrency}
                phone={layout === 'phone'}
              >
                {day.txns.map((t) => (
                  <TransactionRow key={t.id} txn={t} {...rowProps} />
                ))}
              </DayGroup>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
