import { TXN_TYPES, type Category, type Label } from '@mm/core';
import { XIcon } from 'lucide-react';
import { useState } from 'react';
import { AccountSheet } from '@/components/transaction-form/account-sheet';
import { ChipScroller, FilterChip } from '@/components/ui/chip';
import type { AccountWithBalance } from '@/data';
import { categoryPath } from '@/lib/categories';
import {
  FILTER_KEYS,
  RANGE_KEYS,
  rangeText,
  TYPE_FILTER_LABEL,
  type ListParams,
} from '@/lib/transactions-list';
import { afterPanelEntry } from '@/lib/use-back-to-close';
import { setOrDelete } from '@/lib/use-url-params';
import { cn } from '@/lib/utils';
import { CategoryFilterSheet } from './category-filter-sheet';
import { OptionSheet } from './option-sheet';

type Filter = 'accountId' | 'categoryId' | 'type' | 'label';

const CHIP_SET =
  'inline-flex h-9 shrink-0 items-center rounded-full border border-primary bg-primary pl-3.5 text-subhead whitespace-nowrap text-primary-foreground pointer-fine:h-7 pointer-fine:pl-2.5';
const CHIP_X =
  "relative inline-flex h-full cursor-pointer items-center rounded-full px-2 outline-none hover:bg-black/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1 pointer-coarse:after:inset-x-0 pointer-coarse:after:content-[''] pointer-fine:px-1.5 [&_svg]:size-4";

/**
 * The list's filters as chips (UX_PLAN U9.3) over the same URL parameters as before, so every
 * link into the list (Home, Stats, Net worth, ⌘K) lands on the right filter. Each chip opens its
 * sheet; a set chip reads "Account: HDFC" with a ✕. A Stats drill-down's range comes first, as
 * one chip whose ✕ goes back to months. A choice is applied once its sheet has closed (see
 * `afterPanelEntry`), so Back never returns to the filter before it.
 */
export function FilterBar({
  params,
  accounts,
  categories,
  labels,
  update,
  className,
}: {
  params: ListParams;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  labels: readonly Label[];
  update: (change: (next: URLSearchParams) => void) => void;
  className?: string;
}) {
  const [open, setOpen] = useState<Filter | null>(null);
  // The choice made in the open sheet, applied when it has closed.
  const [pending, setPending] = useState<{ key: Filter; value: string } | null>(null);

  const choose = (key: Filter) => (value: string) => setPending({ key, value });
  const applyPending = () => {
    const choice = pending;
    setPending(null);
    if (!choice) return;
    afterPanelEntry(() => update((p) => setOrDelete(p, choice.key, choice.value)));
  };
  const sheet = (key: Filter) => ({
    open: open === key,
    onOpenChange: (next: boolean) => setOpen(next ? key : null),
    onClosed: applyPending,
  });
  const clear = (key: Filter) => () => update((p) => p.delete(key));

  const account = accounts.find((a) => a.id === params.accountId);
  const label = labels.find((l) => l.id === params.label);

  return (
    <>
      <ChipScroller aria-label="Filters" className={cn('items-center', className)}>
        {params.ranged ? (
          <span className={CHIP_SET} data-testid="range-chip">
            {rangeText(params.from, params.to, params.kind, params.merchant)}
            <button
              type="button"
              aria-label="Back to months"
              className={CHIP_X}
              onClick={() =>
                update((p) => {
                  for (const key of RANGE_KEYS) p.delete(key);
                })
              }
            >
              <XIcon aria-hidden />
            </button>
          </span>
        ) : null}
        <FilterChip
          label="Account"
          value={params.accountId ? (account?.name ?? 'Unknown account') : undefined}
          onClick={() => setOpen('accountId')}
          onClear={clear('accountId')}
        />
        <FilterChip
          label="Category"
          value={params.categoryId ? categoryPath(categories, params.categoryId) : undefined}
          onClick={() => setOpen('categoryId')}
          onClear={clear('categoryId')}
        />
        <FilterChip
          label="Type"
          value={params.type ? TYPE_FILTER_LABEL[params.type] : undefined}
          onClick={() => setOpen('type')}
          onClear={clear('type')}
        />
        {labels.length > 0 || params.label ? (
          <FilterChip
            label="Label"
            value={params.label ? (label?.name ?? 'Unknown label') : undefined}
            onClick={() => setOpen('label')}
            onClear={clear('label')}
          />
        ) : null}
        {params.filtered ? (
          <button
            type="button"
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-subhead whitespace-nowrap text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:h-7 pointer-fine:px-2.5 [&_svg]:size-4"
            onClick={() =>
              update((p) => {
                for (const key of FILTER_KEYS) p.delete(key);
              })
            }
          >
            <XIcon aria-hidden /> Clear filters
          </button>
        ) : null}
      </ChipScroller>

      <AccountSheet
        {...sheet('accountId')}
        title="Account"
        accounts={accounts}
        value={params.accountId}
        onSelect={choose('accountId')}
      />
      <CategoryFilterSheet
        {...sheet('categoryId')}
        categories={categories}
        value={params.categoryId}
        onSelect={choose('categoryId')}
      />
      <OptionSheet
        {...sheet('type')}
        title="Type"
        description="Show one type of transaction."
        options={TXN_TYPES.map((t) => ({ value: t, label: TYPE_FILTER_LABEL[t] }))}
        value={params.type}
        onSelect={choose('type')}
      />
      <OptionSheet
        {...sheet('label')}
        title="Label"
        description="Show the transactions with one label, in every month."
        options={labels.map((l) => ({ value: l.id, label: l.name }))}
        value={params.label}
        onSelect={choose('label')}
      />
    </>
  );
}
