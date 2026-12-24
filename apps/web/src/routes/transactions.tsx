import { ListIcon } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PaneLeaveGuard } from '@/components/pane-leave-guard';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { DayGroup } from '@/components/transactions/day-group';
import { FilterBar } from '@/components/transactions/filter-bar';
import type { LedgerRowLinks } from '@/components/transactions/ledger-table';
import { ListHeader } from '@/components/transactions/list-header';
import { TransactionPane, TransactionPaneSheet } from '@/components/transactions/transaction-pane';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Card } from '@/components/ui/misc';
import {
  useAccounts,
  useCategories,
  useLabels,
  useLockedMonths,
  useSettings,
  useTransactions,
} from '@/data';
import { useMoney } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { withoutPane } from '@/lib/nav';
import { ledgerRow, useLedgerKeys } from '@/lib/use-ledger-keys';
import {
  exportSpan,
  groupLedger,
  listMeasure,
  listQuery,
  listTotals,
  owedFilter,
  readListParams,
  sortLedger,
  summaryParts,
  type ListSort,
} from '@/lib/transactions-list';
import { useExportTransactions } from '@/lib/use-export-transactions';
import { useMonthParam } from '@/lib/use-month-param';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';
import { cn } from '@/lib/utils';

/**
 * Only the Mac shows the table: its own chunk keeps it out of the phone's first load. When it
 * can't load (a page left open while a new version replaced it), the page around it stays.
 */
const loadTable = () => import('@/components/transactions/ledger-table');
const LedgerTable = lazy(() =>
  loadTable().then(
    (m) => ({ default: m.LedgerTable }),
    () => ({ default: TableNotLoaded }),
  ),
);
/** The pane's chunk (transaction-pane.tsx): loaded with the table, so it opens offline too. */
const loadPane = () => import('@/components/transactions/transaction-pane-form');
function TableNotLoaded() {
  return (
    <ErrorState
      error={new Error('The table couldn’t load. Reload the app when you’re online.')}
      onRetry={() => window.location.reload()}
    />
  );
}

/** History state on the entry a row click pushes: closing the pane goes back to the list. */
interface PaneState {
  txnPushed?: boolean;
  /** The list's search when the pane opened; a filter changed since means one more step. */
  listSearch?: string;
}

const PANE_CHANGES_LOST = "What you've changed in this transaction will be lost.";

/**
 * The ledger (PLAN 1.21, UX_PLAN U9): one month (or a label's every month, or a Stats
 * drill-down's range), in day groups with each day's net spending, under a header with the
 * summary of the filtered list, the search, and filter chips. Every filter lives in the URL.
 * On the Mac (U9.5) the list is a table, and a row opens the Edit form beside it (`?txn=`).
 */
export function TransactionsPage() {
  const [month, setMonth] = useMonthParam();
  const [params, update] = useUrlParams();
  const p = readListParams(params);
  const { layout } = useLayout();
  const desktop = layout === 'desktop';
  // The Mac's table and pane load beside the first page of transactions.
  useEffect(() => {
    if (desktop) void Promise.all([loadTable(), loadPane()]).catch(() => undefined);
  }, [desktop]);
  const money = useMoney();
  const location = useLocation();
  const navigate = useNavigate();
  const isLocked = useLockedMonths();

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
  const owedId = owedFilter(p, accounts.data ?? []);
  const days = useMemo(() => groupLedger(list, baseCurrency, owedId), [list, baseCurrency, owedId]);
  const byAmount = useMemo(
    () => (p.sort === 'amount' ? sortLedger(list, 'amount', owedId) : []),
    [list, p.sort, owedId],
  );
  const totals = useMemo(
    () => listTotals(list, baseCurrency, owedId),
    [list, baseCurrency, owedId],
  );
  const measure = listMeasure(p);
  const labelName = labels.data?.find((l) => l.id === p.label)?.name;

  const paneProps = { accounts: accounts.data ?? [], categories: categories.data ?? [] };
  const rowProps = { ...paneProps, pageAccountId: owedId };

  // The pane (U9.5): the transaction in `?txn=`, its unsaved changes, and what to do once the
  // owner agrees to discard them.
  const paneOpen = p.txn !== '';
  const [paneDirty, setPaneDirty] = useState(false);
  const [pending, setPending] = useState<{ open: string } | 'close' | null>(null);
  // Set while the pane closes on purpose (saved, deleted, discarded): Back doesn't ask then.
  const leaving = useRef(false);
  // The row to focus once the URL has moved (the pane closed or switched).
  const focusRow = useRef<string | null>(null);
  const [shownTxn, setShownTxn] = useState(p.txn);
  if (shownTxn !== p.txn) {
    // Another transaction, or none: its form starts clean.
    setShownTxn(p.txn);
    setPaneDirty(false);
    setPending(null);
  }
  useEffect(() => {
    leaving.current = false;
    const id = focusRow.current;
    focusRow.current = null;
    if (id) ledgerRow(id)?.focus();
  }, [p.txn]);

  const paneState = location.state as PaneState | null;
  const pushed = Boolean(paneState?.txnPushed);
  // The list's search to put back once Back has closed the pane (a filter changed meanwhile).
  const restoreList = useRef<string | null>(null);
  useEffect(() => {
    const want = restoreList.current;
    if (want === null || p.txn) return;
    restoreList.current = null;
    if (location.search !== want) {
      void navigate(
        { pathname: '/transactions', search: want },
        { replace: true, preventScrollReset: true },
      );
    }
  }, [location.search, p.txn, navigate]);
  const searchWith = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('txn', id);
    return `?${next.toString()}`;
  };
  function closePane() {
    leaving.current = true;
    focusRow.current = p.txn;
    if (pushed) {
      // Back to the entry the row click pushed on (filters keep the entry's state). If a filter
      // or the search changed since, that entry holds the old list: put the current one back.
      const list = withoutPane(location.search);
      if (list !== (paneState?.listSearch ?? list)) restoreList.current = list;
      void navigate(-1);
    } else update((next) => next.delete('txn'));
  }
  function showRow(id: string) {
    if (id === p.txn) return;
    // Switching keeps the entry (replace): Back closes the pane rather than walking the rows.
    void navigate(
      { pathname: '/transactions', search: searchWith(id) },
      { replace: true, preventScrollReset: true, state: location.state },
    );
  }
  function requestClose() {
    if (paneDirty) setPending('close');
    else closePane();
  }
  function requestRow(id: string, row?: HTMLElement) {
    if (id === p.txn) {
      row?.focus();
      return;
    }
    if (paneDirty) {
      setPending({ open: id });
      return;
    }
    row?.focus();
    showRow(id);
  }

  useLedgerKeys({
    enabled: layout !== 'phone',
    paneOpen: desktop && paneOpen,
    onMove: requestRow,
    onClose: requestClose,
  });

  const links: LedgerRowLinks = {
    to: (id) => ({ pathname: '/transactions', search: searchWith(id) }),
    replace: paneOpen,
    state: paneOpen
      ? location.state
      : ({ txnPushed: true, listSearch: withoutPane(location.search) } satisfies PaneState),
    onClick: (e, id) => {
      // A new tab or window opens as usual; a plain click asks first if the pane has changes.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (paneOpen && paneDirty && id !== p.txn) {
        e.preventDefault();
        setPending({ open: id });
      }
    },
  };

  const onSort = (sort: ListSort) =>
    update((next) => setOrDelete(next, 'sort', sort === 'amount' ? sort : ''));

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
        onSort={onSort}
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

      <div
        className={cn(
          'mt-2',
          desktop && paneOpen && 'grid grid-cols-[minmax(0,1fr)_420px] items-start gap-6',
        )}
      >
        <div className="min-w-0">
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
          ) : desktop ? (
            <Suspense fallback={<LoadingList rows={6} />}>
              <LedgerTable
                days={days}
                flat={byAmount}
                sort={p.sort}
                onSort={onSort}
                measure={measure}
                baseCurrency={baseCurrency}
                accounts={rowProps.accounts}
                categories={rowProps.categories}
                isLocked={isLocked}
                selectedId={p.txn}
                links={links}
                pageAccountId={owedId}
              />
            </Suspense>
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
        {desktop && paneOpen ? (
          <TransactionPane
            key={p.txn}
            id={p.txn}
            {...paneProps}
            onDone={closePane}
            onClose={requestClose}
            onDirtyChange={setPaneDirty}
          />
        ) : null}
      </div>

      {!desktop && paneOpen ? (
        <TransactionPaneSheet
          key={p.txn}
          id={p.txn}
          {...paneProps}
          onDone={closePane}
          onClosed={closePane}
          onDirtyChange={setPaneDirty}
        />
      ) : null}
      <Confirm
        open={pending !== null}
        onOpenChange={(o) => {
          if (!o) setPending(null);
        }}
        title="Discard changes?"
        description={PANE_CHANGES_LOST}
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          const next = pending;
          setPending(null);
          setPaneDirty(false);
          if (next === 'close') closePane();
          else if (next) {
            ledgerRow(next.open)?.focus();
            showRow(next.open);
          }
        }}
      />
      {desktop && paneOpen && paneDirty ? (
        <PaneLeaveGuard path="/transactions" leavingRef={leaving} description={PANE_CHANGES_LOST} />
      ) : null}
    </div>
  );
}
