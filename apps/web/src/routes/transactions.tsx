import { TXN_TYPES, type Transaction, type TxnType } from '@mm/core';
import { DownloadIcon, ListIcon, SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AccountOptions } from '@/components/account-options';
import { SyncIndicator } from '@/components/app-status';
import { MonthPicker } from '@/components/month-picker';
import { useMonthParam } from '@/lib/use-month-param';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Card } from '@/components/ui/misc';
import { toast } from 'sonner';
import {
  fetchTransactionsForExport,
  useAccounts,
  useCategories,
  useInstruments,
  useLabels,
  useSettings,
  useTransactions,
} from '@/data';
import { transactionsCsv } from '@/lib/csv';
import { CSV_TYPE, saveFile } from '@/lib/download';
import { buildCategoryTree } from '@/lib/categories';
import { dayLabel, shortDate } from '@/lib/dates';
import { TXN_TYPE_LABEL } from '@/lib/labels';

/** The month's transactions, grouped by day, with filters kept in the URL (PLAN 1.21). */
export function TransactionsPage() {
  const [month, setMonth] = useMonthParam();
  const [params, update] = useUrlParams();
  const accountId = params.get('accountId') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const type = (params.get('type') ?? '') as TxnType | '';
  const q = params.get('q') ?? '';
  // A label (trip, event) can span months, so filtering by one lists every month.
  const label = params.get('label') ?? '';
  // Drill-down from Reports (Phase 6): a date range, spending or income only, one merchant.
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const kind = (params.get('kind') ?? '') as 'spending' | 'income' | '';
  const merchant = params.get('merchant') ?? '';
  const ranged = Boolean(from && to);

  // Search input is debounced into the URL.
  const [search, setSearch] = useState(q);
  // Keep the box in step when the URL changes elsewhere (e.g. "Clear filters").
  const [syncedQ, setSyncedQ] = useState(q);
  if (q !== syncedQ) {
    setSyncedQ(q);
    setSearch(q);
  }
  useEffect(() => {
    const id = setTimeout(() => {
      if (search.trim() !== q) setParam('q', search.trim());
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function setParam(key: string, value: string) {
    update((p) => setOrDelete(p, key, value));
  }

  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const labels = useLabels();
  const { data: settings } = useSettings();
  const query = {
    month: label || ranged ? undefined : month,
    ...(ranged ? { from, to } : {}),
    kind: kind || undefined,
    merchant: merchant || undefined,
    label: label || undefined,
    accountId: accountId || undefined,
    categoryId: categoryId || undefined,
    type: type || undefined,
    q: q || undefined,
  };
  const txns = useTransactions(query);
  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true);
    try {
      const list = await fetchTransactionsForExport(query);
      const csv = transactionsCsv(
        list,
        accounts.data ?? [],
        categories.data ?? [],
        settings?.baseCurrency ?? 'INR',
        instruments.data ?? [],
      );
      const span = ranged ? `${from}_${to}` : label ? 'label' : month;
      await saveFile(`moneymanager-transactions-${span}.csv`, csv, CSV_TYPE);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  const byDay = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const t of txns.data ?? []) groups.set(t.date, [...(groups.get(t.date) ?? []), t]);
    return [...groups.entries()];
  }, [txns.data]);

  const tree = useMemo(() => buildCategoryTree(categories.data ?? []), [categories.data]);
  const filtered = Boolean(accountId || categoryId || type || q || label || kind || merchant);
  const labelName = labels.data?.find((l) => l.id === label)?.name;

  return (
    <div>
      <PageHeader title="Transactions" actions={<SyncIndicator />} />
      {ranged ? (
        <div className="flex min-h-11 flex-wrap items-center gap-2 px-1" data-testid="range-chip">
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary py-1 pr-1 pl-3 text-sm">
            {shortDate(from)} – {shortDate(to)}
            {kind ? ` · ${kind === 'spending' ? 'spending' : 'income'}` : ''}
            {merchant ? ` · ${merchant}` : ''}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Back to months"
              className="size-9 rounded-full"
              onClick={() =>
                update((p) => {
                  for (const key of ['from', 'to', 'kind', 'merchant']) p.delete(key);
                })
              }
            >
              <XIcon />
            </Button>
          </span>
        </div>
      ) : label ? (
        <p className="flex min-h-11 items-center px-2 text-sm text-muted-foreground">
          All months with the label {labelName ? `“${labelName}”` : ''}
        </p>
      ) : (
        <MonthPicker month={month} onChange={setMonth} />
      )}

      <div className="mt-3 grid gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search merchant or note"
            aria-label="Search merchant or note"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <NativeSelect
            aria-label="Account"
            value={accountId}
            onChange={(e) => setParam('accountId', e.target.value)}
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
            onChange={(e) => setParam('categoryId', e.target.value)}
          >
            <option value="">All categories</option>
            {tree.map(({ parent, children }) => (
              <optgroup key={parent.id} label={parent.name}>
                <option value={parent.id}>{parent.name} (all)</option>
                {children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Type"
            value={type}
            onChange={(e) => setParam('type', e.target.value)}
          >
            <option value="">All types</option>
            {TXN_TYPES.map((t) => (
              <option key={t} value={t}>
                {TXN_TYPE_LABEL[t]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {(labels.data ?? []).length > 0 || label ? (
          <NativeSelect
            aria-label="Label"
            value={label}
            onChange={(e) => setParam('label', e.target.value)}
          >
            <option value="">All labels</option>
            {(labels.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              setSearch('');
              update((p) => {
                for (const key of [
                  'accountId',
                  'categoryId',
                  'type',
                  'q',
                  'label',
                  'kind',
                  'merchant',
                ])
                  p.delete(key);
              });
            }}
          >
            <XIcon /> Clear filters
          </Button>
        ) : null}
      </div>

      <div className="mt-4">
        {txns.isPending ? (
          <LoadingList rows={6} />
        ) : txns.isLoadingError ? (
          <ErrorState error={txns.error} onRetry={() => txns.refetch()} />
        ) : byDay.length === 0 ? (
          <EmptyState
            icon={<ListIcon className="size-6" />}
            title={filtered ? 'Nothing matches these filters' : 'No transactions this month'}
            action={
              filtered ? null : (
                <Button asChild>
                  <Link to="/add">Add a transaction</Link>
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            {byDay.map(([date, list]) => (
              <section key={date}>
                <h2 className="mb-1 px-2 text-sm font-medium text-muted-foreground">
                  {dayLabel(date)}
                </h2>
                <Card className="p-1">
                  {list.map((t) => (
                    <TransactionRow
                      key={t.id}
                      txn={t}
                      accounts={accounts.data ?? []}
                      categories={categories.data ?? []}
                    />
                  ))}
                </Card>
              </section>
            ))}
            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <span>
                {txns.data.length} transaction{txns.data.length === 1 ? '' : 's'}
              </span>
              <Button variant="outline" disabled={exporting} onClick={() => void exportCsv()}>
                <DownloadIcon /> Export CSV
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
