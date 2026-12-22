import type { Category, TxnType } from '@mm/core';
import { ChevronDownIcon, ChevronLeftIcon, SearchIcon } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { CategoryIcon } from '@/components/category-icon';
import { FieldError } from '@/components/states';
import { Chip, ChipScroller } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { categoriesForPicker, categoryPath, searchCategories } from '@/lib/categories';
import { cn } from '@/lib/utils';

/**
 * The Add form's category (UX_PLAN U7.2, SPEC §6.2, D4, D5).
 *
 * - Collapsed (the phone, while the keypad shows): the suggested categories as chips, and
 *   **All categories**, which expands it.
 * - Expanded: the top-level categories as icons, 4 to a row, in the owner's order. Tapping one
 *   with sub-categories picks it and shows only its sub-categories, plus **Other**, which keeps
 *   the category itself (D4: "Food › Other"). A leaf picked on the phone collapses the picker.
 * - `search` (the desktop): a type-ahead above the grid ("gro" → Groceries); ↑ ↓ move, Enter
 *   picks, Esc clears. Sub-categories show their parent ("Fuel · Transport", D5).
 */
export function CategoryPicker({
  type,
  categories,
  value,
  onChange,
  suggested,
  expanded,
  onExpandedChange,
  search = false,
  error,
  errorId,
}: {
  type: TxnType;
  categories: readonly Category[];
  value: string | null;
  onChange: (id: string) => void;
  suggested: readonly Category[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  search?: boolean;
  error?: string | undefined;
  errorId?: string;
}) {
  const { groups } = useMemo(() => categoriesForPicker(categories, type, []), [categories, type]);
  const selected = categories.find((c) => c.id === value);
  const parentOf = (c: Category | undefined) =>
    c ? (c.parentId ? (groups.find((g) => g.parent.id === c.parentId) ?? null) : null) : null;
  const groupWithChildren = (id: string | null | undefined) => {
    const g = groups.find((x) => x.parent.id === id);
    return g && g.children.length > 0 ? g : null;
  };

  const openLevelFor = (c: Category | undefined): string | null => {
    if (!c) return null;
    return groupWithChildren(c.parentId ?? c.id)?.parent.id ?? null;
  };

  // The open level: a top-level category's sub-categories. Expanding opens the selected one's.
  const [levelId, setLevelId] = useState<string | null>(() =>
    expanded ? openLevelFor(selected) : null,
  );
  const [wasExpanded, setWasExpanded] = useState(expanded);
  if (expanded !== wasExpanded) {
    setWasExpanded(expanded);
    if (expanded) setLevelId(openLevelFor(selected));
  }
  const level = groupWithChildren(levelId);

  // An archived category on an existing transaction still shows as chosen.
  const offered = (c: Category) =>
    groups.some((g) => g.parent.id === c.id || g.children.some((x) => x.id === c.id));
  const label = (c: Category) => categoryPath(categories, c.id);

  function pick(c: Category) {
    onChange(c.id);
    const g = c.parentId === null ? groupWithChildren(c.id) : null;
    if (g) {
      // A category with sub-categories: picked as "Other" until one is chosen.
      setLevelId(g.parent.id);
      return;
    }
    if (!search) onExpandedChange(false);
  }

  if (!expanded) {
    // The chosen category first, so it's always in view.
    const chips = [
      ...(selected ? [selected] : []),
      ...suggested.filter((s) => s.id !== selected?.id),
    ];
    return (
      <div className="flex min-w-0 flex-col gap-1.5" role="group" aria-label="Category">
        <p aria-hidden className="text-footnote font-medium text-muted-foreground uppercase">
          Category
        </p>
        {/* Keyed by its chips: chips that arrive later (the recent ones load after the form)
            would otherwise keep the row snapped to All, scrolled to its end. */}
        <ChipScroller aria-label="Suggested categories" key={chips.map((c) => c.id).join()}>
          {chips.map((c) => (
            <Chip
              key={c.id}
              selected={c.id === value}
              onClick={() => onChange(c.id)}
              className="pl-1.5 pointer-fine:pl-1.5"
            >
              <CategoryIcon category={c} all={categories} size={24} />
              {label(c)}
            </Chip>
          ))}
          <Chip
            aria-expanded={false}
            aria-label="All categories"
            onClick={() => onExpandedChange(true)}
          >
            All <ChevronDownIcon aria-hidden />
          </Chip>
        </ChipScroller>
        <FieldError id={errorId}>{error}</FieldError>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2" role="group" aria-label="Category">
      <div className="flex min-h-9 items-center gap-2">
        {level ? (
          <button
            type="button"
            onClick={() => setLevelId(null)}
            aria-label={`Back to all categories, from ${level.parent.name}`}
            className="-ml-2 flex h-11 cursor-pointer items-center gap-0.5 rounded-lg pr-2 text-body font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:h-9"
          >
            <ChevronLeftIcon aria-hidden className="size-5" />
            <span>{level.parent.name}</span>
          </button>
        ) : (
          <p aria-hidden className="text-footnote font-medium text-muted-foreground uppercase">
            Category
          </p>
        )}
        {selected ? (
          <span
            className="ml-auto truncate text-subhead text-muted-foreground"
            data-testid="category-chosen"
          >
            {selected.parentId === null && groupWithChildren(selected.id)
              ? `${selected.name} › Other`
              : label(selected)}
          </span>
        ) : null}
        {!search ? (
          <Chip
            aria-expanded
            onClick={() => onExpandedChange(false)}
            className={selected ? '' : 'ml-auto'}
          >
            Done
          </Chip>
        ) : null}
      </div>

      {search ? <CategorySearch type={type} categories={categories} onPick={pick} /> : null}

      {selected && !offered(selected) ? (
        <div className="flex">
          <Chip selected onClick={() => onChange(selected.id)}>
            {label(selected)}
          </Chip>
        </div>
      ) : null}

      <div className="grid grid-cols-4 gap-x-1 gap-y-2">
        {level ? (
          <>
            {level.children.map((c) => (
              <Tile
                key={c.id}
                category={c}
                categories={categories}
                selected={c.id === value}
                onClick={() => pick(c)}
              >
                {c.name}
              </Tile>
            ))}
            <Tile
              category={level.parent}
              categories={categories}
              selected={value === level.parent.id}
              onClick={() => {
                onChange(level.parent.id);
                if (!search) onExpandedChange(false);
              }}
            >
              Other
            </Tile>
          </>
        ) : (
          groups.map(({ parent }) => (
            <Tile
              key={parent.id}
              category={parent}
              categories={categories}
              selected={parent.id === value}
              within={parentOf(selected)?.parent.id === parent.id}
              onClick={() => pick(parent)}
            >
              {parent.name}
            </Tile>
          ))
        )}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

/** A category as an icon tile with its name under it (≥ 44 px, R21). */
function Tile({
  category,
  categories,
  selected,
  within = false,
  onClick,
  children,
}: {
  category: Category;
  categories: readonly Category[];
  selected: boolean;
  /** One of its sub-categories is picked. */
  within?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-h-11 cursor-pointer flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-center text-footnote leading-tight outline-none transition-colors duration-fast hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        (selected || within) && 'bg-accent',
        selected && 'font-semibold ring-2 ring-primary',
      )}
    >
      <CategoryIcon category={category} all={categories} size={40} />
      <span className="line-clamp-2 break-words">{children}</span>
    </button>
  );
}

/** The desktop's type-ahead: a combobox over the categories' names and their parents'. */
function CategorySearch({
  type,
  categories,
  onPick,
}: {
  type: TxnType;
  categories: readonly Category[];
  onPick: (c: Category) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = useMemo(
    () => searchCategories(categories, type, query),
    [categories, type, query],
  );
  const listId = useId();
  const open = results.length > 0;
  const current = Math.min(active, results.length - 1);

  function choose(index: number) {
    const m = results[index];
    if (!m) return;
    onPick(m.category);
    setQuery('');
    setActive(0);
  }

  return (
    <div className="relative">
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        role="combobox"
        aria-label="Search categories"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${current}` : undefined}
        placeholder="Type to search…"
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && open) {
            e.preventDefault();
            setActive((current + 1) % results.length);
          } else if (e.key === 'ArrowUp' && open) {
            e.preventDefault();
            setActive((current - 1 + results.length) % results.length);
          } else if (e.key === 'Enter' && open) {
            // Enter picks; with nothing to pick it saves the form.
            e.preventDefault();
            choose(current);
          } else if (e.key === 'Escape' && query) {
            // Clears the text first; the next Esc closes the panel.
            e.preventDefault();
            e.stopPropagation();
            setQuery('');
          }
        }}
        className="pl-9"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Categories found"
          className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border bg-popover py-1 shadow-popover"
        >
          {results.map((m, i) => (
            <li
              key={m.category.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
              className={cn(
                'flex min-h-9 cursor-pointer items-center gap-2 px-3 py-1 text-body',
                i === current && 'bg-accent',
              )}
            >
              <CategoryIcon category={m.category} all={categories} size={24} />
              <span className="truncate">{m.category.name}</span>
              {m.parent ? (
                <span className="truncate text-subhead text-muted-foreground">
                  · {m.parent.name}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
