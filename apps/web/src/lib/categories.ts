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

/**
 * The Add form's suggested categories (UX_PLAN U7, SPEC §6.2): the Inbox draft's category first
 * (the payee's last one), then the recently used ones; only categories the picker offers.
 */
export function suggestedCategories(
  categories: readonly Category[],
  type: TxnType,
  recentCategoryIds: readonly (string | null)[],
  first: string | null = null,
  limit = 6,
): Category[] {
  return categoriesForPicker(categories, type, [first, ...recentCategoryIds], limit).recent;
}

export interface CategoryMatch {
  category: Category;
  /** The parent, for a sub-category: shown beside it ("Fuel · Transport", D5). */
  parent: Category | null;
}

/**
 * Type-ahead over the picker's categories (UX_PLAN U7, desktop): names that start with the text
 * first, then a word that starts with it, then names that contain it, then the sub-categories of
 * a matching parent. Top-level before sub-categories at the same rank, then in the tree's order.
 */
export function searchCategories(
  categories: readonly Category[],
  type: TxnType,
  query: string,
  limit = 8,
): CategoryMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { groups } = categoriesForPicker(categories, type, []);
  const rank = (name: string): number | null => {
    const n = name.toLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s&/-]+/).some((w) => w.startsWith(q))) return 1;
    if (n.includes(q)) return 2;
    return null;
  };
  const found: { match: CategoryMatch; rank: number; child: boolean; order: number }[] = [];
  let order = 0;
  for (const { parent, children } of groups) {
    const parentRank = rank(parent.name);
    if (parentRank !== null) {
      found.push({
        match: { category: parent, parent: null },
        rank: parentRank,
        child: false,
        order,
      });
    }
    order++;
    for (const c of children) {
      const own = rank(c.name);
      const r = own ?? (parentRank === 0 ? 3 : null);
      if (r !== null) found.push({ match: { category: c, parent }, rank: r, child: true, order });
      order++;
    }
  }
  return found
    .sort((a, b) => a.rank - b.rank || Number(a.child) - Number(b.child) || a.order - b.order)
    .slice(0, limit)
    .map((f) => f.match);
}
