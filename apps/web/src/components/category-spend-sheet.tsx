import { childSpending, type Category, type SpendingResponse } from '@mm/core';
import { PlusIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { BudgetBar } from '@/components/budget-bar';
import { CategoryIcon } from '@/components/category-icon';
import { ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Card } from '@/components/ui/misc';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { useAccounts, useTransactions } from '@/data';
import {
  canHaveLimit,
  statusText,
  useWhole,
  valueText,
  type BudgetRowLine,
} from '@/lib/budget-text';
import { monthLabel } from '@/lib/dates';

/**
 * One category's month from Home (UX_PLAN U6, SPEC §6.12): its total against its limit, its
 * sub-categories (the category's own rows as "Other"), its latest transactions with See all,
 * Edit limit (U5's sheet, opened after this one closes: sheets never stack) and Add expense.
 * Back closes it (`ResponsivePanel`'s history entry); links leave with `replace`, so Back from
 * the next page comes to Home.
 */
export function CategorySpendSheet({
  line,
  month,
  spending,
  categories,
  base,
  readOnly,
  onClose,
  onEditLimit,
}: {
  /** The category to show; null keeps the sheet closed. */
  line: BudgetRowLine | null;
  month: string;
  spending: SpendingResponse | undefined;
  categories: Category[];
  base: string;
  /** A past month: no Edit limit. */
  readOnly: boolean;
  onClose: () => void;
  onEditLimit: (line: BudgetRowLine) => void;
}) {
  return (
    <ResponsivePanel
      open={line !== null}
      onOpenChange={(o) => !o && onClose()}
      detents="medium-large"
      desktop="side"
    >
      <PanelContent>
        {line ? (
          <Body
            line={line}
            month={month}
            spending={spending}
            categories={categories}
            base={base}
            readOnly={readOnly}
            onEditLimit={onEditLimit}
          />
        ) : null}
      </PanelContent>
    </ResponsivePanel>
  );
}

function Body({
  line: l,
  month,
  spending,
  categories,
  base,
  readOnly,
  onEditLimit,
}: {
  line: BudgetRowLine;
  month: string;
  spending: SpendingResponse | undefined;
  categories: Category[];
  base: string;
  readOnly: boolean;
  onEditLimit: (line: BudgetRowLine) => void;
}) {
  const navigate = useNavigate();
  const whole = useWhole();
  const accounts = useAccounts();
  const { category, line } = l;
  const latest = useTransactions({ month, categoryId: category.id, limit: 5 });
  const children = spending ? childSpending(spending.byCategory, categories, category.id) : [];
  const hasChildren = children.some((c) => !c.own);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const listUrl = `/transactions?month=${month}&categoryId=${category.id}`;
  const go = (to: string) => navigate(to, { replace: true });

  return (
    <div className="space-y-5" data-testid="category-sheet">
      <PanelHeader>
        <PanelTitle>{category.name}</PanelTitle>
        <PanelDescription>{monthLabel(month)}</PanelDescription>
      </PanelHeader>

      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-3">
          <CategoryIcon category={category} all={categories} size={40} />
          <p className="text-headline">
            <span className="tabular-nums" data-testid="category-spent">
              {whole(line.spent, base)}
            </span>{' '}
            <span className="font-normal text-muted-foreground">
              {line.limit !== null ? (
                <>
                  spent of <span className="tabular-nums">{whole(line.limit, base)}</span>
                </>
              ) : (
                'spent · no limit'
              )}
            </span>
          </p>
        </div>
        {line.limit !== null && line.status !== 'none' ? (
          <BudgetBar
            spent={line.spent}
            limit={line.limit}
            expected={line.timing === 'current' ? line.expected : null}
            status={line.status}
            label={category.name}
            valueText={valueText(line, base, whole)}
            statusLabel={statusText(line, base, whole)}
          />
        ) : null}
        {line.timing === 'current' &&
        line.perDay !== null &&
        line.left !== null &&
        line.left > 0 ? (
          <p className="text-subhead text-muted-foreground tabular-nums">
            {whole(line.left, base)} left · {whole(line.perDay, base)}/day
          </p>
        ) : null}
      </Card>

      <div className="flex gap-2">
        <Button
          className="flex-1"
          onClick={() => go(`/add?type=expense&categoryId=${category.id}`)}
        >
          <PlusIcon />
          Add expense
        </Button>
        {canHaveLimit(category) && !readOnly ? (
          <Button variant="outline" className="flex-1" onClick={() => onEditLimit(l)}>
            <SlidersHorizontalIcon />
            Edit limit
          </Button>
        ) : null}
      </div>

      {hasChildren ? (
        <GroupedList title="Sub-categories" data-testid="sub-categories">
          {children.map((c) => {
            const sub = byId.get(c.categoryId);
            return (
              <Row
                key={`${c.categoryId}-${c.own}`}
                icon={
                  sub && !c.own ? (
                    <CategoryIcon category={sub} all={categories} size={24} />
                  ) : undefined
                }
                title={c.name}
                value={<span className="tabular-nums">{whole(c.amount, base)}</span>}
                chevron={false}
              />
            );
          })}
        </GroupedList>
      ) : null}

      <section aria-labelledby="category-latest" className="space-y-1.5">
        <div className="flex items-center justify-between px-4 pointer-fine:px-3">
          <h2
            id="category-latest"
            className="text-footnote font-medium text-muted-foreground uppercase"
          >
            Latest
          </h2>
          <button
            type="button"
            onClick={() => go(listUrl)}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-sm text-primary"
          >
            See all
          </button>
        </div>
        {latest.isPending ? (
          <LoadingList rows={3} />
        ) : latest.isLoadingError ? (
          <ErrorState error={latest.error} onRetry={() => latest.refetch()} />
        ) : latest.data.length === 0 ? (
          <p className="px-4 text-subhead text-muted-foreground">No transactions this month.</p>
        ) : (
          <Card className="p-1">
            {latest.data.map((t) => (
              <TransactionRow
                key={t.id}
                txn={t}
                accounts={accounts.data ?? []}
                categories={categories}
              />
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
