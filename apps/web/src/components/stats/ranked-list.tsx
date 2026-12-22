import { categoryStyle, type Category } from '@mm/core';
import { ChevronRightIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { CategoryIcon } from '@/components/category-icon';
import { Money } from '@/components/money';
import { categoryColorVar, shareText, type RankedRow } from '@/lib/stats-view';

/** How many rows show before **All categories (N)**. */
const SHOWN = 8;

const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2 text-left pointer-fine:min-h-9 pointer-fine:py-1.5';

/**
 * Categories ranked by spending (UX_PLAN U13.4, Where it went's Ranked view, also in a month's and
 * a category's sheet): each with its icon, name, amount, share and a bar in its own colour
 * (Uncategorized grey); a row is a button that selects the category. `limit` rows show, then
 * **All categories (N)** expands the list in place.
 */
export function RankedList({
  rows,
  categories,
  currency,
  name,
  detail,
  onSelect,
  selectable,
  limit = SHOWN,
  testId,
}: {
  rows: readonly RankedRow[];
  categories: readonly Category[];
  currency: string;
  /** The row's name (e.g. "Food › Other" for a parent's own spending); default its own. */
  name?: (row: RankedRow) => string;
  /** A second line under the bar (a change). */
  detail?: (row: RankedRow) => ReactNode;
  /** Select a row's category. */
  onSelect?: ((row: RankedRow) => void) | undefined;
  /** A row that `selectable` turns down stays plain (default: every row selects). */
  selectable?: (row: RankedRow) => boolean;
  limit?: number;
  testId?: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, limit);
  const byId = new Map(categories.map((c) => [c.id, c]));
  return (
    <div className="flex flex-col">
      <ul data-testid={testId} className="-mx-2 flex flex-col">
        {shown.map((row) => {
          const category = row.categoryId ? byId.get(row.categoryId) : undefined;
          const color = category
            ? categoryColorVar(categoryStyle(category, categories).color)
            : 'var(--chart-other)';
          const label = name?.(row) ?? row.name;
          const body = (
            <>
              <CategoryIcon category={category} all={categories} size={32} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-body">{label}</span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    <Money
                      minor={row.amount}
                      currency={currency}
                      format="whole"
                      className="text-body font-medium"
                    />
                    <span className="w-10 text-right text-footnote text-muted-foreground tabular-nums">
                      {shareText(row.shareBp)}
                    </span>
                  </span>
                </span>
                <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${row.widthPct}%`, background: color }}
                  />
                </span>
                {detail ? detail(row) : null}
              </span>
            </>
          );
          return (
            <li key={row.categoryId ?? 'none'}>
              {onSelect && (selectable?.(row) ?? true) ? (
                <button
                  type="button"
                  onClick={() => onSelect(row)}
                  className={`${ROW} cursor-pointer outline-none hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent`}
                >
                  {body}
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground/70"
                  />
                </button>
              ) : (
                <div className={`${ROW} pr-8`}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > limit && !all ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="-mx-2 flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-subhead text-primary outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:min-h-9"
        >
          All categories ({rows.length})
        </button>
      ) : null}
    </div>
  );
}
