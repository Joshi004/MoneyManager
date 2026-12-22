/**
 * The Categories page's figures and reorder seed (UX_PLAN U15, SPEC §6.2 v0.48). Pure, so the
 * page and its tests share them.
 */
import type { CategoryGroup } from './categories';
import type { CategoryOrderDraft } from './reorder';

type Whole = (minor: number, currency: string) => string;

export interface CategoryDetail {
  /** "₹8,200 this month · limit ₹10,000", "limit ₹10,000" or "₹1,200 this month". */
  text: string;
  /** "₹1,200 over" when this month's spending is above the limit. */
  over: string | null;
}

/**
 * A row's second line from this month's spending (minor units, 0 for none) and the limit in
 * effect (base minor units, null for none); null when there is neither.
 */
export function categoryDetail(
  spent: number,
  limit: number | null,
  base: string,
  whole: Whole,
): CategoryDetail | null {
  if (spent === 0 && limit === null) return null;
  const parts: string[] = [];
  if (spent !== 0) parts.push(`${whole(spent, base)} this month`);
  if (limit !== null) parts.push(`limit ${whole(limit, base)}`);
  return {
    text: parts.join(' · '),
    over: limit !== null && spent > limit ? `${whole(spent - limit, base)} over` : null,
  };
}

/**
 * The order Edit mode starts from: the movable (not system) top-level categories of the tree, in
 * the order shown, and each one's sub-categories. The tree holds active categories only.
 */
export function orderDraftOf(tree: readonly CategoryGroup[]): CategoryOrderDraft {
  const groups = tree.filter((g) => !g.parent.isSystem);
  return {
    top: groups.map((g) => g.parent.id),
    subs: Object.fromEntries(
      groups
        .filter((g) => g.children.some((c) => !c.isSystem))
        .map((g) => [g.parent.id, g.children.filter((c) => !c.isSystem).map((c) => c.id)]),
    ),
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The category sheet's Monthly limit value: "₹10,000 from Dec" (the year when it isn't this
 * month's), in the currency the limit was set in; "No limit" without one.
 */
export function limitValueText(
  limit: { amount: number | null; currency: string; startMonth: string } | null,
  thisMonth: string,
  whole: Whole,
): string {
  if (!limit || limit.amount === null) return 'No limit';
  const [year, month] = limit.startMonth.split('-');
  const from = `${MONTHS[Number(month) - 1]}${year === thisMonth.slice(0, 4) ? '' : ` ${year}`}`;
  return `${whole(limit.amount, limit.currency)} from ${from}`;
}

/** "Fuel is also under Transport." or "… under Transport and Travel." */
export function alsoUnderText(name: string, parents: readonly string[]): string {
  const list =
    parents.length <= 1
      ? (parents[0] ?? '')
      : `${parents.slice(0, -1).join(', ')} and ${parents[parents.length - 1]}`;
  return `${name.trim()} is also under ${list}. They stay separate; pickers show each with its parent.`;
}
