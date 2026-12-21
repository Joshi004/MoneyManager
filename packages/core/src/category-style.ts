/**
 * A category's icon and colour (SPEC §6.2, v0.30 and v0.32; UX_PLAN.md U3.5).
 *
 * - The icon is a key from a curated list of lucide icons (kebab-case lucide names); the web app
 *   maps each key to its component. Every category may have its own.
 * - The colour is one of twelve (`c1`…`c12`, the `--cat-N` tokens). It belongs to a top-level
 *   category; sub-categories share their parent's (v0.32).
 * - Stored values are nullable: a category without them gets a suggestion from its name at read
 *   time (`categoryStyle`), until the owner picks.
 */
import { z } from 'zod';

export const CATEGORY_ICONS = [
  // Food and shopping
  'utensils',
  'coffee',
  'pizza',
  'cooking-pot',
  'bike',
  'shopping-cart',
  'shopping-basket',
  'shopping-bag',
  'store',
  'package',
  // Transport and travel
  'fuel',
  'car',
  'car-taxi-front',
  'bus',
  'train-front',
  'circle-parking',
  'plane',
  'hotel',
  'map',
  'luggage',
  'globe',
  // Home and utilities
  'house',
  'building-2',
  'key-round',
  'sofa',
  'wrench',
  'hammer',
  'zap',
  'droplet',
  'flame',
  'smartphone',
  'wifi',
  'tv',
  'laptop',
  // Health and personal
  'heart-pulse',
  'stethoscope',
  'pill',
  'dumbbell',
  'shield-check',
  'sparkles',
  'scissors',
  'shirt',
  // People and leisure
  'users',
  'baby',
  'dog',
  'gift',
  'hand-heart',
  'film',
  'music',
  'gamepad-2',
  'ticket',
  'repeat',
  'graduation-cap',
  'book-open',
  // Money
  'landmark',
  'receipt',
  'percent',
  'banknote',
  'credit-card',
  'wallet',
  'coins',
  'piggy-bank',
  'trending-up',
  'briefcase',
  'award',
  'scale',
  // General
  'tag',
  'circle-help',
  'circle-dashed',
] as const;
export const CategoryIconSchema = z.enum(CATEGORY_ICONS, {
  message: 'Choose an icon from the list',
});
export type CategoryIcon = z.infer<typeof CategoryIconSchema>;

export const CATEGORY_COLORS = [
  'c1',
  'c2',
  'c3',
  'c4',
  'c5',
  'c6',
  'c7',
  'c8',
  'c9',
  'c10',
  'c11',
  'c12',
] as const;
export const CategoryColorSchema = z.enum(CATEGORY_COLORS, {
  message: 'Choose a colour from the list',
});
export type CategoryColor = z.infer<typeof CategoryColorSchema>;

export interface CategoryStyle {
  icon: CategoryIcon;
  color: CategoryColor;
}

/** Keyword rules, first match wins. Matched against the lowercased name. */
const RULES: ReadonlyArray<[RegExp, CategoryIcon, CategoryColor]> = [
  [/deliver|swiggy|zomato/, 'bike', 'c2'],
  [/restaurant|dining|eat(ing)? ?out|food|meal|lunch|dinner|breakfast/, 'utensils', 'c2'],
  [/coffee|snack|cafe|\btea\b/, 'coffee', 'c2'],
  [/grocer|supermarket|vegetable|fruit/, 'shopping-cart', 'c4'],
  [/fuel|petrol|diesel|\bcng\b/, 'fuel', 'c8'],
  [/cab|taxi|auto|uber|ola\b/, 'car-taxi-front', 'c8'],
  [/metro|train|rail|bus|public transport/, 'train-front', 'c8'],
  [/parking|toll|fastag/, 'circle-parking', 'c8'],
  [/transport|car\b|vehicle|commute/, 'car', 'c8'],
  [/flight|air ?(line|fare)/, 'plane', 'c6'],
  [/hotel|stay|lodg|airbnb/, 'hotel', 'c6'],
  [/travel|trip|holiday|vacation|visa/, 'luggage', 'c6'],
  [/forex|foreign|fx\b/, 'globe', 'c12'],
  [/\brent\b|\brental|\blease/, 'house', 'c9'],
  [/property|plot|construction|real estate/, 'building-2', 'c5'],
  [/maintenance|repair|plumb|electrician/, 'wrench', 'c3'],
  [/electric|power|utilit/, 'zap', 'c3'],
  [/water/, 'droplet', 'c3'],
  [/\bgas\b|lpg|cylinder/, 'flame', 'c3'],
  [/mobile|phone|internet|broadband|wifi|recharge/, 'smartphone', 'c3'],
  [/\btv\b|dth|cable/, 'tv', 'c3'],
  [/cloth|apparel|fashion|shoe/, 'shirt', 'c11'],
  [/electronic|gadget|laptop|computer/, 'laptop', 'c11'],
  [/home|kitchen|furniture|household/, 'sofa', 'c11'],
  [/shopping|shop\b|amazon|flipkart/, 'shopping-bag', 'c11'],
  [/doctor|clinic|hospital|consult/, 'stethoscope', 'c1'],
  [/pharma|medic|chemist/, 'pill', 'c1'],
  [/fitness|gym|sport|yoga/, 'dumbbell', 'c1'],
  [/health|wellness/, 'heart-pulse', 'c1'],
  [/insurance|premium/, 'shield-check', 'c7'],
  [/movie|cinema|film|entertain|netflix|ott/, 'film', 'c10'],
  [/music|spotify|concert/, 'music', 'c10'],
  [/game|gaming/, 'gamepad-2', 'c10'],
  [/event|ticket/, 'ticket', 'c10'],
  [/subscription|membership|recurring/, 'repeat', 'c9'],
  [/kid|child|baby|school fee/, 'baby', 'c11'],
  [/\bpets?\b|\bdogs?\b|\bcats?\b|\bvet\b/, 'dog', 'c11'],
  [/family|parent|household help|maid/, 'users', 'c11'],
  [/salon|haircut|grooming|personal care|beauty|spa/, 'sparkles', 'c10'],
  [/education|course|tuition|school|college|book/, 'graduation-cap', 'c7'],
  [/donation|charity|donate/, 'hand-heart', 'c1'],
  [/gift/, 'gift', 'c1'],
  [/card interest|interest charge|late fee/, 'percent', 'c12'],
  [/bank fee|bank charge/, 'banknote', 'c12'],
  [/fee|charge|penalt/, 'receipt', 'c12'],
  [/tax|gst|tds/, 'landmark', 'c12'],
  [/salary|payroll|wage|bonus/, 'briefcase', 'c5'],
  [/interest|savings/, 'piggy-bank', 'c4'],
  [/dividend/, 'coins', 'c6'],
  [/cashback|reward|points/, 'award', 'c4'],
  [/invest|stock|mutual fund|sip\b/, 'trending-up', 'c6'],
  [/income|refund|reimburs/, 'wallet', 'c5'],
  [/loan|emi\b|credit card|card payment/, 'credit-card', 'c12'],
];

/** A stable colour for a name no rule matches, so it doesn't change between visits. */
function hashColor(name: string): CategoryColor {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return CATEGORY_COLORS[h % 11]!; // c1–c11: grey (c12) is kept for system and fee categories
}

/** The rule that matches a name, or null. */
function matchRule(name: string): CategoryStyle | null {
  const text = name.toLowerCase();
  const rule = RULES.find(([re]) => re.test(text));
  return rule ? { icon: rule[1], color: rule[2] } : null;
}

/**
 * A suggested icon and colour for a category the owner hasn't styled, from keywords in its name
 * ("Food" → utensils, "Fuel" → fuel). A name no rule matches gets a tag and a colour derived from
 * the name, the same on every visit.
 */
export function suggestCategoryStyle(name: string): CategoryStyle {
  return matchRule(name) ?? { icon: 'tag', color: hashColor(name) };
}

/** The fields `categoryStyle` reads. */
export interface StyledCategory {
  id: string;
  name: string;
  parentId: string | null;
  icon: string | null;
  color: string | null;
}

const isIcon = (v: string | null): v is CategoryIcon =>
  v !== null && (CATEGORY_ICONS as readonly string[]).includes(v);
const isColor = (v: string | null): v is CategoryColor =>
  v !== null && (CATEGORY_COLORS as readonly string[]).includes(v);

/**
 * The icon and colour a category is shown with (SPEC §6.2, v0.32):
 * - icon: its own; else, for a sub-category, one suggested by a keyword in its name, else its
 *   parent's icon; for a top-level category, the suggestion;
 * - colour: the top-level category's own, else the suggestion for the top-level name. A
 *   sub-category's own colour is ignored.
 * `all` is the category list the parent is looked up in.
 */
export function categoryStyle(
  category: StyledCategory,
  all: readonly StyledCategory[],
): CategoryStyle {
  const parent =
    category.parentId === null ? undefined : all.find((c) => c.id === category.parentId);
  const top = parent ?? category;
  const topStyle: CategoryStyle = {
    icon: isIcon(top.icon) ? top.icon : suggestCategoryStyle(top.name).icon,
    color: isColor(top.color) ? top.color : suggestCategoryStyle(top.name).color,
  };
  if (!parent) return topStyle;
  const icon = isIcon(category.icon)
    ? category.icon
    : (matchRule(category.name)?.icon ?? topStyle.icon);
  return { icon, color: topStyle.color };
}
