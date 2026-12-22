import { Menu } from '@base-ui/react/menu';
import {
  ArrowDownWideNarrowIcon,
  CalendarIcon,
  DownloadIcon,
  EllipsisIcon,
  SearchIcon,
} from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { MonthPicker } from '@/components/month-picker';
import { LargeTitleHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FOCUS_SEARCH_EVENT } from '@/lib/hotkeys';
import type { Layout } from '@/lib/layout';
import type { ListSort } from '@/lib/transactions-list';
import { cn } from '@/lib/utils';

const MENU_POPUP =
  'min-w-48 rounded-xl bg-popover p-1 text-popover-foreground shadow-popover outline-none transition-[opacity,scale] duration-fast data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0';
const MENU_ITEM =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-body outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:opacity-50 pointer-fine:min-h-8 [&_svg]:size-4';

/** The search field: merchant or note, debounced into `?q=` by the page. */
function SearchField({
  value,
  onChange,
  className,
  inputRef,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  autoFocus?: boolean;
}) {
  return (
    <div className={cn('relative', className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        autoFocus={autoFocus}
        type="search"
        placeholder="Search merchant or note"
        aria-label="Search merchant or note"
        className="pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/**
 * The list's header (UX_PLAN U9.4): the title with Search and ⋯ List options (sort, Export CSV)
 * on the phone and tablet, or the search field and Export CSV on the Mac (where the table's
 * column headers sort); under it the month switcher (or the label's line; a range shows as a chip
 * in the filters), and the summary of the filtered list. `/` focuses the search (U9.5).
 */
export function ListHeader({
  layout,
  search,
  onSearch,
  sort,
  onSort,
  month,
  onMonth,
  labelName,
  label,
  ranged,
  summary,
  exporting,
  canExport,
  onExport,
}: {
  layout: Layout;
  search: string;
  onSearch: (value: string) => void;
  sort: ListSort;
  onSort: (sort: ListSort) => void;
  month: string;
  onMonth: (month: string) => void;
  /** The label filtered by (every month), if any. */
  label: boolean;
  labelName: string | undefined;
  ranged: boolean;
  summary: React.ReactNode;
  exporting: boolean;
  canExport: boolean;
  onExport: () => void;
}) {
  const desktop = layout === 'desktop';
  const [searchOpen, setSearchOpen] = useState(false);
  const showSearch = !desktop && (searchOpen || search !== '');
  const inputRef = useRef<HTMLInputElement>(null);

  // `/` (use-global-keys.ts): into the search field, showing it first on a narrow window.
  const focusSearch = useEffectEvent(() => {
    if (desktop || showSearch) inputRef.current?.focus();
    else setSearchOpen(true);
  });
  useEffect(() => {
    const onFocus = () => focusSearch();
    window.addEventListener(FOCUS_SEARCH_EVENT, onFocus);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, onFocus);
  }, []);

  const menu = (
    <Menu.Root>
      <Menu.Trigger
        aria-label="List options"
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-fine:size-9"
      >
        <EllipsisIcon aria-hidden className="size-5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
          <Menu.Popup className={MENU_POPUP}>
            {sort === 'amount' ? (
              <Menu.Item className={MENU_ITEM} onClick={() => onSort('date')}>
                <CalendarIcon aria-hidden /> Sort by date
              </Menu.Item>
            ) : (
              <Menu.Item className={MENU_ITEM} onClick={() => onSort('amount')}>
                <ArrowDownWideNarrowIcon aria-hidden /> Sort by amount
              </Menu.Item>
            )}
            <Menu.Item className={MENU_ITEM} disabled={exporting || !canExport} onClick={onExport}>
              <DownloadIcon aria-hidden /> Export CSV
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );

  const actions = desktop ? (
    <>
      <SearchField value={search} onChange={onSearch} className="w-64" inputRef={inputRef} />
      <Button variant="outline" size="sm" disabled={exporting || !canExport} onClick={onExport}>
        <DownloadIcon /> Export CSV
      </Button>
    </>
  ) : (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Search"
        aria-pressed={showSearch}
        onClick={() => {
          if (showSearch && search === '') setSearchOpen(false);
          else if (showSearch) inputRef.current?.focus();
          else setSearchOpen(true);
        }}
      >
        <SearchIcon className="size-5" />
      </Button>
      {menu}
    </>
  );

  return (
    <>
      <LargeTitleHeader title="Transactions" actions={actions} />
      {showSearch ? (
        // Shown by the Search button: the cursor goes in it (a search set by a link shows as is).
        <SearchField
          value={search}
          onChange={onSearch}
          className="mb-3"
          inputRef={inputRef}
          autoFocus={searchOpen}
        />
      ) : null}
      {ranged ? null : label ? (
        <p className="flex min-h-11 items-center px-2 text-sm text-muted-foreground">
          All months with the label {labelName ? `“${labelName}”` : ''}
        </p>
      ) : (
        <MonthPicker month={month} onChange={onMonth} />
      )}
      {summary}
    </>
  );
}
