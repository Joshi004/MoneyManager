import type { Category, Label } from '@mm/core';
import { ChevronDownIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { AccountSheet } from '@/components/transaction-form/account-sheet';
import { CategoryFilterSheet } from '@/components/transactions/category-filter-sheet';
import { OptionSheet } from '@/components/transactions/option-sheet';
import { Chip, ChipScroller, FilterChip } from '@/components/ui/chip';
import type { AccountWithBalance } from '@/data';
import { categoryPath } from '@/lib/categories';
import type { StatsFilters as Filters } from '@/lib/stats-url';
import { afterPanelEntry } from '@/lib/use-back-to-close';

type Sheet = 'accountId' | 'categoryId' | 'label' | 'currency';

/**
 * Stats' filters as chips (UX_PLAN U13.3) over the same URL parameters as before (`accountId`,
 * `categoryId`, `label`, `currency`): U9's account, category and option sheets; the currency as a
 * chip with its code. A choice applies once its sheet has closed (`afterPanelEntry`), so Back
 * never returns to the filter before it.
 */
export function StatsFilters({
  filters,
  currency,
  base,
  currencies,
  accounts,
  categories,
  labels,
  onChange,
  onClear,
}: {
  filters: Filters;
  /** The currency shown. */
  currency: string;
  base: string;
  currencies: readonly string[];
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
  labels: readonly Label[];
  /** Set (or clear, with '') one URL parameter. */
  onChange: (key: Sheet, value: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState<Sheet | null>(null);
  const [pending, setPending] = useState<{ key: Sheet; value: string } | null>(null);

  const choose = (key: Sheet) => (value: string) => setPending({ key, value });
  const applyPending = () => {
    const choice = pending;
    setPending(null);
    if (choice) afterPanelEntry(() => onChange(choice.key, choice.value));
  };
  const sheet = (key: Sheet) => ({
    open: open === key,
    onOpenChange: (next: boolean) => setOpen(next ? key : null),
    onClosed: applyPending,
  });

  const account = accounts.find((a) => a.id === filters.accountId);
  const label = labels.find((l) => l.id === filters.labelId);
  const filtered = Boolean(filters.accountId || filters.categoryId || filters.labelId);

  return (
    <>
      <ChipScroller aria-label="Filters" className="items-center">
        <FilterChip
          label="Account"
          value={filters.accountId ? (account?.name ?? 'Unknown account') : undefined}
          onClick={() => setOpen('accountId')}
          onClear={() => onChange('accountId', '')}
        />
        <FilterChip
          label="Category"
          value={filters.categoryId ? categoryPath(categories, filters.categoryId) : undefined}
          onClick={() => setOpen('categoryId')}
          onClear={() => onChange('categoryId', '')}
        />
        {labels.length > 0 || filters.labelId ? (
          <FilterChip
            label="Label"
            value={filters.labelId ? (label?.name ?? 'Unknown label') : undefined}
            onClick={() => setOpen('label')}
            onClear={() => onChange('label', '')}
          />
        ) : null}
        <Chip
          selected={currency !== base}
          aria-label={`Currency: ${currency}`}
          aria-haspopup="dialog"
          onClick={() => setOpen('currency')}
        >
          {currency}
          <ChevronDownIcon aria-hidden />
        </Chip>
        {filtered ? (
          <button
            type="button"
            className="relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-subhead whitespace-nowrap text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 tap-target pointer-fine:h-7 pointer-fine:px-2.5 [&_svg]:size-4"
            onClick={onClear}
          >
            <XIcon aria-hidden /> Clear filters
          </button>
        ) : null}
      </ChipScroller>

      <AccountSheet
        {...sheet('accountId')}
        title="Account"
        accounts={accounts}
        value={filters.accountId ?? ''}
        onSelect={choose('accountId')}
      />
      <CategoryFilterSheet
        {...sheet('categoryId')}
        categories={categories}
        value={filters.categoryId ?? ''}
        onSelect={choose('categoryId')}
      />
      <OptionSheet
        {...sheet('label')}
        title="Label"
        description="Show the spending with one label."
        options={labels.map((l) => ({ value: l.id, label: l.name }))}
        value={filters.labelId ?? ''}
        onSelect={choose('label')}
      />
      <OptionSheet
        {...sheet('currency')}
        title="Currency"
        description="Show every figure in one currency, each month at its month-end rate."
        options={currencies.map((c) => ({ value: c, label: c === base ? `${c} (base)` : c }))}
        value={currency}
        onSelect={(c) => choose('currency')(c === base ? '' : c)}
      />
    </>
  );
}
