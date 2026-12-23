import { currentMonth, type Category } from '@mm/core';
import { useState } from 'react';
import { BudgetLimitSheet } from '@/components/budget-limit-sheet';
import { BudgetSummary } from '@/components/budget-summary';
import { BudgetRow, BudgetTable } from '@/components/budget-table';
import { MonthPicker } from '@/components/month-picker';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { GroupedList } from '@/components/ui/grouped-list';
import { useBudget, useCategories } from '@/data';
import { useWhole, type BudgetRowLine as Line } from '@/lib/budget-text';
import { useLayout } from '@/lib/layout';
import { useMonthParam } from '@/lib/use-month-param';

/**
 * Budgets (UX_PLAN U5, SPEC §6.11): each top-level expense category's monthly limit against
 * what it has spent, with the month's totals and what's unbudgeted. A list on phones and
 * tablets; a table with limits edited in place on the desktop. Rows open `BudgetLimitSheet`.
 */
export function BudgetsPage() {
  const [month, setMonth] = useMonthParam();
  const { layout } = useLayout();
  const { budget, baseCurrency, unconvertedCount, error, isLoading, retry } = useBudget(month);
  const categories = useCategories();
  const [editing, setEditing] = useState<Line | null>(null);
  const readOnly = month < currentMonth();

  return (
    <div className="space-y-4">
      <LargeTitleHeader title="Budgets" back="/more" />
      <MonthPicker month={month} onChange={setMonth} />

      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : isLoading || !budget || !baseCurrency ? (
        <LoadingList rows={6} />
      ) : (
        <>
          <BudgetSummary
            totals={budget.totals}
            base={baseCurrency}
            unconverted={unconvertedCount}
            noLimits={<NoLimits unbudgeted={budget.totals.unbudgeted} base={baseCurrency} />}
          />
          {layout === 'desktop' ? (
            <BudgetTable
              lines={budget.lines}
              all={categories.data ?? []}
              base={baseCurrency}
              month={month}
              readOnly={readOnly}
              onOpen={setEditing}
            />
          ) : (
            <BudgetList
              lines={budget.lines}
              all={categories.data ?? []}
              base={baseCurrency}
              onEdit={setEditing}
            />
          )}
        </>
      )}

      {baseCurrency ? (
        <BudgetLimitSheet
          key={editing ? `${editing.category.id}-${month}` : 'none'}
          category={editing?.category ?? null}
          month={month}
          limit={editing?.limit ?? null}
          baseCurrency={baseCurrency}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function NoLimits({ unbudgeted, base }: { unbudgeted: number; base: string }) {
  const whole = useWhole();
  return (
    <>
      <p className="text-subhead text-muted-foreground">
        No limits in this month. Set a limit on any category below; it carries on to the following
        months until you change it.
      </p>
      {unbudgeted !== 0 ? (
        <p className="text-subhead text-muted-foreground tabular-nums" data-testid="unbudgeted">
          + {whole(unbudgeted, base)} unbudgeted
        </p>
      ) : null}
    </>
  );
}

function BudgetList({
  lines,
  all,
  base,
  onEdit,
}: {
  lines: Line[];
  all: Category[];
  base: string;
  onEdit: (line: Line) => void;
}) {
  const limited = lines.filter((l) => l.line.limit !== null);
  const open = lines.filter((l) => l.line.limit === null);
  return (
    <>
      {limited.length > 0 ? (
        <GroupedList title="Limits">
          {limited.map((l) => (
            <BudgetRow key={l.category.id} line={l} all={all} base={base} onOpen={onEdit} />
          ))}
        </GroupedList>
      ) : null}
      {open.length > 0 ? (
        <GroupedList title="No limit">
          {open.map((l) => (
            <BudgetRow key={l.category.id} line={l} all={all} base={base} onOpen={onEdit} />
          ))}
        </GroupedList>
      ) : null}
    </>
  );
}
