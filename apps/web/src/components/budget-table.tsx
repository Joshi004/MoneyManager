import { parseAmount, type Category } from '@mm/core';
import { ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BudgetBar } from '@/components/budget-bar';
import { CategoryIcon } from '@/components/category-icon';
import { MoneyInput } from '@/components/money-input';
import { Button } from '@/components/ui/button';
import { rowItemClass } from '@/components/ui/grouped-list';
import { Badge, Card } from '@/components/ui/misc';
import { ApiError, useSetCategoryLimit } from '@/data';
import {
  canHaveLimit,
  foreignLimit,
  statusText,
  useWhole,
  valueText,
  type BudgetRowLine,
} from '@/lib/budget-text';
import { useMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * A category with its amounts and bar (Budgets and Home on phones and tablets). The button covers
 * the whole row (so tapping the bar opens it too) but holds only the text, which keeps the bar a
 * meter for screen readers.
 *
 * `variant`: `budgets` offers "Set limit" on a category without one and shows the status word;
 * `home` shows a no-limit category's amount only and the status in figures ("₹1,400 over").
 */
export function BudgetRow({
  line: l,
  all,
  base,
  onOpen,
  variant = 'budgets',
}: {
  line: BudgetRowLine;
  all: Category[];
  base: string;
  onOpen: (line: BudgetRowLine) => void;
  variant?: 'budgets' | 'home';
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
            onClick={() => onOpen(l)}
            className="flex min-h-8 w-full cursor-pointer items-center gap-2 text-left text-body outline-none before:absolute before:inset-0 before:content-['']"
          >
            <span className="truncate">{l.category.name}</span>
            {l.limit?.pacing === 'upfront' ? <Badge>Due at once</Badge> : null}
            <span className="ml-auto shrink-0 text-right tabular-nums">
              {line.limit === null ? (
                variant === 'home' ? (
                  whole(line.spent, base)
                ) : (
                  <>
                    {line.spent !== 0 ? (
                      <span className="text-muted-foreground">{whole(line.spent, base)} · </span>
                    ) : null}
                    <span className="text-primary">Set limit</span>
                  </>
                )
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
              statusLabel={variant === 'home' ? statusText(line, base, whole) : null}
            />
          ) : null}
        </div>
        <ChevronRightIcon aria-hidden className="mt-2 size-4 shrink-0 text-muted-foreground/70" />
      </div>
    </li>
  );
}

/**
 * The desktop table (Budgets, U5; Home, U6): spent, the limit edited in place, what's left and
 * the bar. › opens the row (`openLabel`: "Edit Food" on Budgets, "Open Food" on Home). A category
 * that can't have a limit (Uncategorized, Unaccounted, an income one) shows no limit field.
 */
export function BudgetTable({
  lines,
  all,
  base,
  month,
  readOnly,
  onOpen,
  openLabel = 'Edit',
  caption = 'Limits by category',
  compact = false,
}: {
  lines: BudgetRowLine[];
  all: Category[];
  base: string;
  month: string;
  readOnly: boolean;
  onOpen: (line: BudgetRowLine) => void;
  openLabel?: string;
  caption?: string;
  /** Narrower columns for Home's left column (U6), so category names keep their room. */
  compact?: boolean;
}) {
  const money = useMoney();
  const whole = useWhole();
  return (
    <Card className="overflow-hidden">
      <table className="w-full table-fixed text-body">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-left text-footnote text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="px-3 py-2 font-medium">
              Category
            </th>
            <th
              scope="col"
              className={cn(compact ? 'w-24' : 'w-28', 'px-3 py-2 text-right font-medium')}
            >
              Spent
            </th>
            <th scope="col" className={cn(compact ? 'w-36' : 'w-48', 'px-3 py-2 font-medium')}>
              Limit
            </th>
            <th
              scope="col"
              className={cn(compact ? 'w-24' : 'w-28', 'px-3 py-2 text-right font-medium')}
            >
              Left
            </th>
            <th scope="col" className={cn(compact ? 'w-32' : 'w-52', 'px-3 py-2 font-medium')}>
              Status
            </th>
            <th scope="col" className="w-12">
              <span className="sr-only">{openLabel}</span>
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
                  {canHaveLimit(l.category) ? (
                    <LimitCell
                      key={`${month}-${l.limit?.id ?? 'none'}-${l.limit?.amount ?? ''}-${l.limit?.currency ?? ''}`}
                      line={l}
                      base={base}
                      month={month}
                      readOnly={readOnly}
                    />
                  ) : null}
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
                    aria-label={`${openLabel} ${l.category.name}`}
                    onClick={() => onOpen(l)}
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
  line: BudgetRowLine;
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
