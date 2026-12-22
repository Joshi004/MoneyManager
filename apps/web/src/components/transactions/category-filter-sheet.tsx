import type { Category } from '@mm/core';
import { ChevronLeftIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryIcon } from '@/components/category-icon';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { buildCategoryTree } from '@/lib/categories';
import { Selected } from './option-sheet';

/**
 * The list's Category filter (UX_PLAN U9.3), with the Add form's tap model (SPEC v0.37): the
 * top-level categories with their icons; tapping one picks it (with its sub-categories, as the
 * API filters) and shows its level: All Food, then its sub-categories. Tapping a sub-category
 * picks it and closes the sheet. Archived and system categories are listed too, so old rows stay
 * reachable.
 */
export function CategoryFilterSheet({
  open,
  onOpenChange,
  categories,
  value,
  onSelect,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly Category[];
  /** The category filtered by, or ''. */
  value: string;
  onSelect: (id: string) => void;
  onClosed?: () => void;
}) {
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  // The level shown: a parent's id, or null for the top level. Opening shows the level of the
  // chosen category (a sub-category's parent, or a parent that has sub-categories).
  const [level, setLevel] = useState<string | null>(null);
  // What is chosen while it is open (the list applies it once the sheet has closed).
  const [chosen, setChosen] = useState(value);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setChosen(value);
      const chosen = categories.find((c) => c.id === value);
      const parentId = chosen?.parentId ?? chosen?.id ?? null;
      setLevel(
        tree.some((g) => g.parent.id === parentId && g.children.length > 0) ? parentId : null,
      );
    }
  }
  const group = tree.find((g) => g.parent.id === level);

  function pick(id: string, close: boolean) {
    setChosen(id);
    onSelect(id);
    if (close) onOpenChange(false);
  }

  const archived = (c: Category) => (c.archivedAt ? 'Archived' : undefined);

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={onOpenChange}
      detents="medium-large"
      {...(onClosed ? { onClosed } : {})}
    >
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Category</PanelTitle>
          <PanelDescription className="sr-only">
            Show the transactions of one category.
          </PanelDescription>
        </PanelHeader>
        {group ? (
          <>
            <button
              type="button"
              onClick={() => setLevel(null)}
              className="-mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1 self-start rounded-lg pr-2 text-body font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:min-h-8"
            >
              <ChevronLeftIcon aria-hidden className="size-5" />
              All categories
            </button>
            <GroupedList>
              <Row
                icon={<CategoryIcon category={group.parent} all={categories} size={32} />}
                title={`All ${group.parent.name}`}
                chevron={false}
                onClick={() => pick(group.parent.id, true)}
                value={<Selected on={chosen === group.parent.id} />}
              />
              {group.children.map((c) => (
                <Row
                  key={c.id}
                  icon={<CategoryIcon category={c} all={categories} size={32} />}
                  title={c.name}
                  detail={archived(c)}
                  chevron={false}
                  onClick={() => pick(c.id, true)}
                  value={<Selected on={chosen === c.id} />}
                />
              ))}
            </GroupedList>
          </>
        ) : (
          <GroupedList>
            {tree.map(({ parent, children }) => (
              <Row
                key={parent.id}
                icon={<CategoryIcon category={parent} all={categories} size={32} />}
                title={parent.name}
                detail={archived(parent)}
                chevron={children.length > 0}
                onClick={() => {
                  pick(parent.id, children.length === 0);
                  if (children.length > 0) setLevel(parent.id);
                }}
                value={children.length > 0 ? undefined : <Selected on={chosen === parent.id} />}
              />
            ))}
          </GroupedList>
        )}
      </PanelContent>
    </ResponsivePanel>
  );
}
