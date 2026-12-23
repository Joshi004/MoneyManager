import {
  addMonths,
  currentMonth,
  homeLines,
  monthPace,
  todayLocal,
  type Category,
  type LimitPacing,
  type SpendingResponse,
} from '@mm/core';
import { CalendarCheckIcon, ChevronDownIcon, ChevronRightIcon, InboxIcon } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BudgetLimitSheet } from '@/components/lazy-panels';
import { BudgetSummary } from '@/components/budget-summary';
import { BudgetRow, BudgetTable } from '@/components/budget-table';
import { CategorySpendSheet } from '@/components/category-spend-sheet';
import { MonthPicker } from '@/components/month-picker';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { GroupedList, GroupHeading, rowItemClass } from '@/components/ui/grouped-list';
import { Card, Skeleton } from '@/components/ui/misc';
import {
  useAccounts,
  useBudget,
  useCategories,
  useInboxCount,
  useMonths,
  useSpending,
  useTransactions,
} from '@/data';
import { useWhole, type BudgetRowLine as Line } from '@/lib/budget-text';
import { monthLabel } from '@/lib/dates';
import { useLayout } from '@/lib/layout';
import { useMonthParam } from '@/lib/use-month-param';
import { cn } from '@/lib/utils';

// Its own chunk with Recharts, fetched on the desktop only.
const SpendingChart = lazy(() => import('@/components/spending-chart'));

/** Category rows shown before "All categories (N)". */
const FIRST_ROWS = 8;

/**
 * Home (UX_PLAN U6, SPEC §6.12): how this month's spending is going. Spent against the total
 * limit with the pace tick and per day, the Inbox and close-month cards, every category with a
 * limit or spending (over budget, then over pace, then by amount) and the latest transactions.
 * The desktop has two columns: the editable table, and the chart with the cards and the latest.
 * Base currency only; the per-currency view and income are on Stats (v0.34).
 */
export function HomePage() {
  const [month, setMonth] = useMonthParam();
  const { layout } = useLayout();
  const desktop = layout === 'desktop';
  const {
    budget,
    baseCurrency,
    spending,
    spendingByCategory,
    unconvertedCount,
    error,
    isLoading,
    retry,
  } = useBudget(month);
  const categories = useCategories();
  const today = todayLocal();
  const pace = monthPace(month, today);
  const readOnly = month < currentMonth();

  const lines = useMemo(
    () =>
      budget && spendingByCategory && categories.data && baseCurrency
        ? homeLines({
            budget,
            spendingByCategory,
            categories: categories.data,
            month,
            today,
            currency: baseCurrency,
          })
        : undefined,
    [budget, spendingByCategory, categories.data, baseCurrency, month, today],
  );

  // The category sheet, and U5's limit sheet opened from it (one at a time, §5.1).
  const [open, setOpen] = useState<Line | null>(null);
  const [editing, setEditing] = useState<Line | null>(null);

  const ready = !error && !isLoading && budget && baseCurrency && lines && spending;

  const summary = ready ? (
    <BudgetSummary
      totals={budget.totals}
      base={baseCurrency}
      unconverted={unconvertedCount}
      noLimits={<MonthTotal total={spending.total} base={baseCurrency} />}
    >
      {budget.totals.status !== 'none' && spending.total === 0 ? (
        <p className="text-subhead text-muted-foreground">No spending yet.</p>
      ) : null}
      {budget.totals.status === 'none' && !readOnly ? <SetLimitsLink month={month} /> : null}
    </BudgetSummary>
  ) : error ? (
    <ErrorState error={error} onRetry={retry} />
  ) : (
    <Skeleton className="h-36 w-full" />
  );

  const all = categories.data ?? [];
  const recent = <Recent month={month} />;

  return (
    <div>
      <LargeTitleHeader title="Home" />
      <CloseMonthPrompt />
      <MonthPicker
        month={month}
        onChange={setMonth}
        detail={pace.timing === 'current' ? `Day ${pace.day} of ${pace.days}` : undefined}
      />

      {desktop ? (
        <div className="mt-4 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          {/* Two columns from 1280 px; a narrower desktop stacks the chart under the table. */}
          <div className="space-y-4">
            {summary}
            {ready ? (
              lines.length > 0 ? (
                <BudgetTable
                  lines={lines}
                  all={all}
                  base={baseCurrency}
                  month={month}
                  readOnly={readOnly}
                  onOpen={setOpen}
                  openLabel="Open"
                  caption="Categories this month"
                  compact
                />
              ) : null
            ) : error ? null : (
              <LoadingList rows={6} />
            )}
          </div>
          <div className="space-y-4">
            {ready && spending.total !== 0 ? (
              <Chart
                month={month}
                spending={spending}
                limits={budget.lines.map((l) => ({
                  limit: l.line.limit,
                  pacing: l.limit?.pacing ?? 'linear',
                }))}
                day={pace.day}
              />
            ) : null}
            <InboxCard />
            {recent}
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {summary}
          <InboxCard />
          {ready ? (
            lines.length > 0 ? (
              <CategoryList lines={lines} all={all} base={baseCurrency} onOpen={setOpen} />
            ) : null
          ) : error ? null : (
            // The summary's place shows the error; no list skeleton under it.
            <LoadingList rows={6} />
          )}
          {recent}
        </div>
      )}

      {baseCurrency ? (
        <>
          <CategorySpendSheet
            line={open}
            month={month}
            spending={spending}
            categories={all}
            base={baseCurrency}
            readOnly={readOnly}
            onClose={() => setOpen(null)}
            onEditLimit={(l) => {
              setOpen(null);
              setEditing(l);
            }}
          />
          <BudgetLimitSheet
            key={editing ? `${editing.category.id}-${month}` : 'none'}
            category={editing?.category ?? null}
            month={month}
            limit={editing?.limit ?? null}
            baseCurrency={baseCurrency}
            onClose={() => setEditing(null)}
          />
        </>
      ) : null}
    </div>
  );
}

/** Without any limit: the month's spending (the same `budget-spent` the E2E helper reads). */
function MonthTotal({ total, base }: { total: number; base: string }) {
  const whole = useWhole();
  return (
    <>
      <p className="text-headline">
        <span className="tabular-nums" data-testid="budget-spent">
          {whole(total, base)}
        </span>{' '}
        <span className="font-normal text-muted-foreground">spent this month</span>
      </p>
      {total === 0 ? <p className="text-subhead text-muted-foreground">No spending yet.</p> : null}
    </>
  );
}

function SetLimitsLink({ month }: { month: string }) {
  return (
    <Link
      to={month === currentMonth() ? '/budgets' : `/budgets?month=${month}`}
      className="-mx-1 flex min-h-11 items-center gap-2 rounded-lg px-1 text-body text-primary hover:bg-accent/60"
    >
      <span className="flex-1">Set monthly limits</span>
      <ChevronRightIcon aria-hidden className="size-4" />
    </Link>
  );
}

/** A row card: an icon, its text and a chevron, the whole card a link. */
function CardLink({
  to,
  icon,
  children,
  testId,
}: {
  to: string;
  icon: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Link
      to={to}
      data-testid={testId}
      className="flex min-h-12 items-center gap-3 rounded-2xl bg-card px-4 py-2.5 text-body text-card-foreground transition-colors duration-fast hover:bg-accent/60 pointer-fine:rounded-xl pointer-fine:border"
    >
      <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
        {icon}
      </span>
      <span className="flex-1">{children}</span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
    </Link>
  );
}

/** "4 messages to review": only while the Inbox has items (D14). */
function InboxCard() {
  const count = useInboxCount();
  if (count === 0) return null;
  return (
    <CardLink to="/inbox" icon={<InboxIcon className="size-5" />} testId="inbox-card">
      {count} {count === 1 ? 'message' : 'messages'} to review
    </CardLink>
  );
}

/** "November 2026 is ready to close": shown while last month is open (SPEC §6.4). */
function CloseMonthPrompt() {
  const months = useMonths();
  const last = addMonths(currentMonth(), -1);
  const item = months.data?.find((m) => m.month === last);
  if (item?.status !== 'open') return null;
  return (
    <div className="mb-3">
      <CardLink
        to={`/months/${last}/close`}
        icon={<CalendarCheckIcon className="size-5" />}
        testId="close-month-prompt"
      >
        {monthLabel(last)} is ready to close
      </CardLink>
    </div>
  );
}

/** The categories on phones and tablets: the first 8, then "All categories (N)" in place. */
function CategoryList({
  lines,
  all,
  base,
  onOpen,
}: {
  lines: Line[];
  all: Category[];
  base: string;
  onOpen: (line: Line) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? lines : lines.slice(0, FIRST_ROWS);
  return (
    <GroupedList title="Categories" data-testid="home-categories">
      {shown.map((l) => (
        <BudgetRow
          key={l.category.id}
          line={l}
          all={all}
          base={base}
          onOpen={onOpen}
          variant="home"
        />
      ))}
      {lines.length > FIRST_ROWS ? (
        <li className={rowItemClass(false)}>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-body text-primary hover:bg-accent/60 pointer-fine:min-h-9 pointer-fine:px-3"
          >
            <span className="flex-1">
              {expanded ? 'Fewer categories' : `All categories (${lines.length})`}
            </span>
            <ChevronDownIcon
              aria-hidden
              className={cn('size-4 transition-transform', expanded && 'rotate-180')}
            />
          </button>
        </li>
      ) : null}
    </GroupedList>
  );
}

/** The 5 latest transactions of the month. */
function Recent({ month }: { month: string }) {
  const recent = useTransactions({ month, limit: 5 });
  const accounts = useAccounts();
  const categories = useCategories();
  return (
    <section>
      <GroupHeading
        title="Recent"
        className="mt-6 mb-2"
        action={
          <Link
            to={`/transactions?month=${month}`}
            className="flex min-h-11 items-end text-subhead text-primary"
          >
            See all
          </Link>
        }
      />
      {recent.isPending ? (
        <LoadingList />
      ) : recent.isLoadingError ? (
        <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
      ) : recent.data.length === 0 ? (
        <EmptyState title="No transactions this month" />
      ) : (
        <Card className="p-1">
          {recent.data.map((t) => (
            <TransactionRow
              key={t.id}
              txn={t}
              accounts={accounts.data ?? []}
              categories={categories.data ?? []}
            />
          ))}
        </Card>
      )}
    </section>
  );
}

/** The desktop chart, with last month's spending loaded alongside. */
function Chart({
  month,
  spending,
  limits,
  day,
}: {
  month: string;
  spending: SpendingResponse;
  limits: { limit: number | null; pacing: LimitPacing }[];
  day: number;
}) {
  const previousMonth = addMonths(month, -1);
  const previous = useSpending(previousMonth);
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full" />}>
      <SpendingChart
        month={month}
        previousMonth={previousMonth}
        spending={spending}
        previous={previous.data}
        limits={limits}
        today={day}
      />
    </Suspense>
  );
}
