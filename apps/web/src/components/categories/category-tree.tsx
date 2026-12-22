import type { Category } from '@mm/core';
import { CategoryIcon } from '@/components/category-icon';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupedList, Row, rowItemClass } from '@/components/ui/grouped-list';
import type { CategoryGroup } from '@/lib/categories';
import type { CategoryDetail } from '@/lib/categories-page';
import { cn } from '@/lib/utils';

/** A sub-category's row: indented, with a 24 px icon; its separator starts at its text. */
export const SUB_ROW = 'pl-11 pointer-fine:pl-9';
export const SUB_ITEM = 'not-first:before:left-22 pointer-fine:not-first:before:left-19';

function CategoryRow({
  category,
  all,
  detail,
  sub = false,
  onOpen,
}: {
  category: Category;
  all: readonly Category[];
  detail: CategoryDetail | null;
  sub?: boolean;
  onOpen: (category: Category) => void;
}) {
  return (
    <li className={cn(rowItemClass(true), sub && SUB_ITEM)}>
      <Row
        bare
        icon={<CategoryIcon category={category} all={all} size={sub ? 24 : 32} />}
        title={category.name}
        // Over the limit, the line may wrap rather than cut off the limit beside "₹600 over".
        detail={
          detail?.over ? (
            <span className="whitespace-normal">
              {detail.text.replace('limit ', 'limit\u00a0')}
            </span>
          ) : (
            detail?.text
          )
        }
        value={
          detail?.over ? (
            <span className="text-subhead font-medium text-over">{detail.over}</span>
          ) : null
        }
        onClick={() => onOpen(category)}
        className={sub ? SUB_ROW : undefined}
      />
    </li>
  );
}

/**
 * The Categories page's tree (UX_PLAN U15, SPEC §6.2 v0.48): every top-level category with its
 * sub-categories indented, this month's figures under each name; the system categories in a
 * group of their own at the end. Each row's accessible name starts with the category's name.
 */
export function CategoryTree({
  tree,
  all,
  detailOf,
  onOpen,
}: {
  tree: readonly CategoryGroup[];
  all: readonly Category[];
  detailOf: (category: Category) => CategoryDetail | null;
  onOpen: (category: Category) => void;
}) {
  const own = tree.filter((g) => !g.parent.isSystem);
  const system = tree.filter((g) => g.parent.isSystem);
  const rows = (groups: readonly CategoryGroup[]) =>
    groups.flatMap(({ parent, children }) => [
      <CategoryRow
        key={parent.id}
        category={parent}
        all={all}
        detail={detailOf(parent)}
        onOpen={onOpen}
      />,
      ...children.map((c) => (
        <CategoryRow key={c.id} category={c} all={all} detail={detailOf(c)} sub onOpen={onOpen} />
      )),
    ]);
  return (
    <div className="space-y-6">
      {own.length > 0 ? <GroupedList aria-label="Categories">{rows(own)}</GroupedList> : null}
      {system.length > 0 ? (
        <GroupedList
          title="System"
          footer="Used by the app: they can’t be renamed or archived, and stay at the end."
        >
          {rows(system)}
        </GroupedList>
      ) : null}
    </div>
  );
}

/** Archived categories, collapsed; a row opens the sheet with Restore from archive. */
export function ArchivedCategories({
  archived,
  all,
  onOpen,
}: {
  archived: readonly Category[];
  all: readonly Category[];
  onOpen: (category: Category) => void;
}) {
  if (archived.length === 0) return null;
  const nameOf = (id: string) => all.find((c) => c.id === id)?.name ?? 'another category';
  return (
    <Disclosure
      title={`Archived (${archived.length})`}
      summary="Not offered for new transactions; past ones keep them."
      className="overflow-hidden pointer-fine:rounded-xl pointer-fine:border"
    >
      <ul role="list" className="-mx-4 -mb-4 border-t">
        {archived.map((c) => (
          <CategoryRow
            key={c.id}
            category={c}
            all={all}
            detail={c.parentId ? { text: `In ${nameOf(c.parentId)}`, over: null } : null}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </Disclosure>
  );
}
