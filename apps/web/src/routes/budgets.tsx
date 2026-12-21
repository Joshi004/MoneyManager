import {
  currentMonth,
  parseAmount,
  type BudgetCategoryLine,
  type BudgetLine,
  type BudgetTotals,
  type Category,
} from '@mm/core';
import { ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BudgetBar } from '@/components/budget-bar';
import { BudgetLimitSheet } from '@/components/budget-limit-sheet';
import { CategoryIcon } from '@/components/category-icon';
import { MoneyInput } from '@/components/money-input';
import { MonthPicker } from '@/components/month-picker';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList, rowItemClass } from '@/components/ui/grouped-list';
import { Badge, Card } from '@/components/ui/misc';
import { ApiError, useBudget, useCategories, useSetCategoryLimit } from '@/data';
import { useMoney } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { useMonthParam } from '@/lib/use-month-param';
import { cn } from '@/lib/utils';

type Line = BudgetCategoryLine<Category>;
type Money = ReturnType<typeof useMoney>;

/** Whole units: budgets are planned in rupees, not paise (D2). */
function useWhole() {
  const money = useMoney();
  return (minor: number, currency: string) => money(minor, currency, { whole: true });
}

/** The meter's words: "₹8,200 of ₹10,000, ₹6,774 expected by today". */
function valueText(
  line: Pick<BudgetLine, 'spent' | 'limit' | 'expected' | 'timing'>,
  base: string,
  whole: (minor: number, currency: string) => string,
): string {
  const text = `${whole(line.spent, base)} of ${whole(line.limit ?? 0, base)}`;
  return line.timing === 'current' && line.expected !== null
    ? `${text}, ${whole(line.expected, base)} expected by today`
    : text;
}

/**
 * Budgets (UX_PLAN U5, SPEC §6.11): each top-level expense category's monthly limit against
 * what it has spent, with the month's totals and what's unbudgeted. A list on phones and
 * tablets; a table with limits edited in place on the desktop. Rows open `BudgetLimitSheet`.
 */
export function BudgetsPage() {
  const [month, setMonth] = useMonthParam();
  const { layout } = useLayout();
  const { budget, baseCurrency, unconvertedCount, error, isLoading } = useBudget(month);
  const categories = useCategories();
  const [editing, setEditing] = useState<Line | null>(null);
  const readOnly = month < currentMonth();

  return (
    <div className="space-y-4">
      <LargeTitleHeader title="Budgets" back="/more" />
      <MonthPicker month={month} onChange={setMonth} />

      {error ? (
        <ErrorState error={error} />
      ) : isLoading || !budget || !baseCurrency ? (
        <LoadingList rows={6} />
      ) : (
        <>
          <Summary totals={budget.totals} base={baseCurrency} unconverted={unconvertedCount} />
          {layout === 'desktop' ? (
            <BudgetTable
              lines={budget.lines}
              all={categories.data ?? []}
              base={baseCurrency}
              month={month}
              readOnly={readOnly}
              onEdit={setEditing}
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

function Summary({
  totals,
  base,
  unconverted,
}: {
  totals: BudgetTotals;
  base: string;
  unconverted: number;
}) {
  const whole = useWhole();
  const hasLimits = totals.status !== 'none';
  return (
    <Card className="space-y-3 p-4" aria-label="This month's budget" data-testid="budget-summary">
      {hasLimits ? (
        <>
          <p className="text-headline">
            <span className="tabular-nums">{whole(totals.spent, base)}</span>{' '}
            <span className="font-normal text-muted-foreground">
              spent of <span className="tabular-nums">{whole(totals.limit, base)}</span>
            </span>
          </p>
          <BudgetBar
            spent={totals.spent}
            limit={totals.limit}
            expected={totals.timing === 'current' ? totals.expected : null}
            status={totals.status === 'none' ? 'ok' : totals.status}
            label="All budgets"
            valueText={valueText(totals, base, whole)}
          />
          <p className="text-subhead tabular-nums" data-testid="budget-left">
            {totals.left < 0
              ? `${whole(-totals.left, base)} over`
              : `${whole(totals.left, base)} left`}
            {totals.timing === 'current' && totals.perDay !== null && totals.left > 0
              ? ` · ${whole(totals.perDay, base)}/day for ${totals.daysLeft} ${totals.daysLeft === 1 ? 'day' : 'days'}`
              : ''}
          </p>
        </>
      ) : (
        <p className="text-subhead text-muted-foreground">
          No limits in this month. Set a limit on any category below; it carries on to the following
          months until you change it.
        </p>
      )}
      {totals.unbudgeted !== 0 ? (
        <p className="text-subhead text-muted-foreground tabular-nums" data-testid="unbudgeted">
          + {whole(totals.unbudgeted, base)} unbudgeted
        </p>
      ) : null}
      {unconverted > 0 ? (
        <p className="text-footnote text-muted-foreground">
          {unconverted} {unconverted === 1 ? 'transaction' : 'transactions'} in another currency
          {unconverted === 1 ? " isn't" : " aren't"} counted yet: they have no rate.
        </p>
      ) : null}
    </Card>
  );
}

/** "Limit AED 1,500 · ₹34,005" for a limit entered in another currency. */
function foreignLimit(line: Line, base: string, money: Money): string | null {
  const l = line.limit;
  if (!l || l.amount === null || l.currency === base || l.baseAmount === null) return null;
  return `Limit ${money(l.amount, l.currency, { whole: true })} · ${money(l.baseAmount, base, { whole: true })}`;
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
            <BudgetRow key={l.category.id} line={l} all={all} base={base} onEdit={onEdit} />
          ))}
        </GroupedList>
      ) : null}
      {open.length > 0 ? (
        <GroupedList title="No limit">
          {open.map((l) => (
            <BudgetRow key={l.category.id} line={l} all={all} base={base} onEdit={onEdit} />
          ))}
        </GroupedList>
      ) : null}
    </>
  );
}

/**
 * A category with its amounts and bar. The button covers the whole row (so tapping the bar
 * opens the editor too) but holds only the text, which keeps the bar a meter for screen readers.
 */
function BudgetRow({
  line: l,
  all,
  base,
  onEdit,
}: {
  line: Line;
  all: Category[];
  base: string;
  onEdit: (line: Line) => void;
}) {
  const money = useMoney();
  const whole = useWhole();
  const { line } = l;
  const foreign = foreignLimit(l, base, money);
  return (
    <li
      className={cn(rowItemClass(true), 'hover:bg-accent/60 has-focus-visible:bg-accent')}
      data-testid="budget-row"
      data-category={l.category.name}
    >
      <div className="flex items-start gap-3 px-4 py-2.5 pointer-fine:px-3 pointer-fine:py-1.5">
        <CategoryIcon category={l.category} all={all} size={32} className="mt-0.5" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(l)}
            className="flex min-h-8 w-full cursor-pointer items-center gap-2 text-left text-body outline-none before:absolute before:inset-0 before:content-['']"
          >
            <span className="truncate">{l.category.name}</span>
            {l.limit?.pacing === 'upfront' ? <Badge>Due at once</Badge> : null}
            <span className="ml-auto shrink-0 text-right tabular-nums">
              {line.limit === null ? (
                <>
                  {line.spent !== 0 ? (
                    <span className="text-muted-foreground">{whole(line.spent, base)} · </span>
                  ) : null}
                  <span className="text-primary">Set limit</span>
                </>
              ) : (
                <>
                  {whole(line.spent, base)}
                  <span className="text-muted-foreground"> / {whole(line.limit, base)}</span>
                </>
              )}
            </span>
          </button>
          {foreign ? (
            <span className="text-footnote text-muted-foreground tabular-nums">{foreign}</span>
          ) : null}
          {line.limit !== null && line.status !== 'none' ? (
            <BudgetBar
              spent={line.spent}
              limit={line.limit}
              expected={line.timing === 'current' ? line.expected : null}
              status={line.status}
              label={l.category.name}
              valueText={valueText(line, base, whole)}
            />
          ) : null}
        </div>
        <ChevronRightIcon aria-hidden className="mt-2 size-4 shrink-0 text-muted-foreground/70" />
      </div>
    </li>
  );
}

function BudgetTable({
  lines,
  all,
  base,
  month,
  readOnly,
  onEdit,
}: {
  lines: Line[];
  all: Category[];
  base: string;
  month: string;
  readOnly: boolean;
  onEdit: (line: Line) => void;
}) {
  const money = useMoney();
  const whole = useWhole();
  return (
    <Card className="overflow-hidden">
      <table className="w-full table-fixed text-body">
        <caption className="sr-only">Limits by category</caption>
        <thead className="text-left text-footnote text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="px-3 py-2 font-medium">
              Category
            </th>
            <th scope="col" className="w-28 px-3 py-2 text-right font-medium">
              Spent
            </th>
            <th scope="col" className="w-48 px-3 py-2 font-medium">
              Limit
            </th>
            <th scope="col" className="w-28 px-3 py-2 text-right font-medium">
              Left
            </th>
            <th scope="col" className="w-52 px-3 py-2 font-medium">
              Status
            </th>
            <th scope="col" className="w-12">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const { line } = l;
            const foreign = foreignLimit(l, base, money);
            return (
              <tr
                key={l.category.id}
                className="border-b last:border-b-0"
                data-testid="budget-row"
                data-category={l.category.name}
              >
                <td className="px-3 py-1.5">
                  <span className="flex items-center gap-2">
                    <CategoryIcon category={l.category} all={all} size={24} />
                    <span className="truncate">{l.category.name}</span>
                    {l.limit?.pacing === 'upfront' ? <Badge>Due at once</Badge> : null}
                  </span>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{whole(line.spent, base)}</td>
                <td className="px-3 py-1.5">
                  <LimitCell
                    key={`${month}-${l.limit?.id ?? 'none'}-${l.limit?.amount ?? ''}-${l.limit?.currency ?? ''}`}
                    line={l}
                    base={base}
                    month={month}
                    readOnly={readOnly}
                  />
                  {foreign ? (
                    <span className="mt-0.5 block text-footnote text-muted-foreground tabular-nums">
                      {foreign}
                    </span>
                  ) : null}
                </td>
                <td
                  className={cn(
                    'px-3 py-1.5 text-right tabular-nums',
                    line.left !== null && line.left < 0 && 'text-over',
                  )}
                >
                  {line.left === null
                    ? ''
                    : line.left < 0
                      ? `${whole(-line.left, base)} over`
                      : whole(line.left, base)}
                </td>
                <td className="px-3 py-1.5">
                  {line.limit !== null && line.status !== 'none' ? (
                    <BudgetBar
                      spent={line.spent}
                      limit={line.limit}
                      expected={line.timing === 'current' ? line.expected : null}
                      status={line.status}
                      label={l.category.name}
                      valueText={valueText(line, base, whole)}
                    />
                  ) : null}
                </td>
                <td className="pr-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${l.category.name}`}
                    onClick={() => onEdit(l)}
                  >
                    <ChevronRightIcon className="size-4" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/**
 * A limit edited in place (desktop): Enter saves it from this month with the row's currency and
 * pacing; Esc or leaving the field puts the saved value back. Removing a limit, another currency
 * or only this month: the editor (›).
 */
function LimitCell({
  line: l,
  base,
  month,
  readOnly,
}: {
  line: Line;
  base: string;
  month: string;
  readOnly: boolean;
}) {
  const save = useSetCategoryLimit();
  const money = useMoney();
  const currency = l.limit?.amount != null ? l.limit.currency : base;
  // As the field shows it once it loses focus: grouped, decimals only when there are any.
  const saved = l.limit?.amount != null ? money(l.limit.amount, currency, { symbol: false }) : '';
  const [value, setValue] = useState(saved);

  async function commit(input: HTMLInputElement) {
    if (value.trim() === '') return setValue(saved);
    const parsed = parseAmount(value, currency);
    if (!parsed.ok) {
      toast.error(parsed.error);
      return;
    }
    if (parsed.minor === l.limit?.amount) return input.blur();
    try {
      await save.mutateAsync({
        categoryId: l.category.id,
        month,
        amount: parsed.minor,
        currency,
        pacing: l.limit?.pacing ?? 'linear',
        scope: 'from_month',
      });
      toast.success(`${l.category.name}: limit saved`);
      input.blur();
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.field === 'baseRate'
          ? `${err.message} Open the editor (›) to enter a rate.`
          : err instanceof Error
            ? err.message
            : 'Could not save the limit',
      );
    }
  }

  return (
    <MoneyInput
      aria-label={`Limit for ${l.category.name}`}
      value={value}
      onValueChange={setValue}
      currency={currency}
      placeholder="No limit"
      disabled={readOnly || save.isPending}
      className="h-8 border-transparent bg-muted/60 hover:border-input"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void commit(e.currentTarget);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setValue(saved);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (!save.isPending) setValue(saved);
      }}
    />
  );
}
