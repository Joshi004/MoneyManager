import {
  UNACCOUNTED_ID,
  VALUE_CHANGE_ID,
  categoryKindsFor,
  type Category,
  type TxnType,
} from '@mm/core';

export interface CategoryGroup {
  parent: Category;
  children: Category[];
}

const byOrder = (a: Category, b: Category) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

/** Top-level categories with their sub-categories, each sorted. */
export function buildCategoryTree(categories: readonly Category[]): CategoryGroup[] {
  const children = new Map<string, Category[]>();
  for (const c of categories) {
    if (c.parentId) children.set(c.parentId, [...(children.get(c.parentId) ?? []), c]);
  }
  return categories
    .filter((c) => c.parentId === null)
    .sort((a, b) => Number(a.isSystem) - Number(b.isSystem) || byOrder(a, b))
    .map((parent) => ({ parent, children: (children.get(parent.id) ?? []).sort(byOrder) }));
}

/** "Food › Restaurants", or just "Food". */
export function categoryPath(categories: readonly Category[], id: string | null): string {
  if (!id) return '';
  const c = categories.find((x) => x.id === id);
  if (!c) return 'Unknown category';
  const parent = c.parentId ? categories.find((x) => x.id === c.parentId) : undefined;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

/**
 * What the category picker shows for a transaction type: up to `limit` recently used
 * categories first, then every active category of the right kind, grouped by parent.
 * "Unaccounted" is left out: it's for month-end adjustments (Phase 4).
 */
export function categoriesForPicker(
  categories: readonly Category[],
  type: TxnType,
  recentCategoryIds: readonly (string | null)[],
  limit = 6,
): { recent: Category[]; groups: CategoryGroup[] } {
  const kinds = categoryKindsFor(type);
  const usable = categories.filter(
    (c) =>
      kinds.includes(c.kind) &&
      c.archivedAt === null &&
      c.deletedAt === null &&
      c.id !== UNACCOUNTED_ID &&
      c.id !== VALUE_CHANGE_ID,
  );
  const usableIds = new Set(usable.map((c) => c.id));
  // A sub-category is only offered if its parent is offered too.
  const visible = usable.filter((c) => c.parentId === null || usableIds.has(c.parentId));
  const visibleById = new Map(visible.map((c) => [c.id, c]));

  const recent: Category[] = [];
  for (const id of recentCategoryIds) {
    const c = id ? visibleById.get(id) : undefined;
    if (c && !recent.includes(c)) recent.push(c);
    if (recent.length >= limit) break;
  }
  return { recent, groups: buildCategoryTree(visible) };
}
