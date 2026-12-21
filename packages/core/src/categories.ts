/**
 * Starter categories (SPEC §6.2; owner-approved two-level set, SPEC Q10).
 * IDs are fixed, valid UUIDv7 strings so the seed is idempotent across databases.
 */
import type { CategoryColor, CategoryIcon } from './category-style';
import type { CategoryKind } from './schemas';

export interface SeedCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  isSystem: boolean;
  sortOrder: number;
  /** Default icon (SPEC §6.2, v0.30); every starter has one. */
  icon: CategoryIcon;
  /** Default colour; null on sub-categories, which share their parent's (v0.32). */
  color: CategoryColor | null;
}

const seedId = (n: number) => `0194f000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

export const UNCATEGORIZED_ID = seedId(1);
export const UNACCOUNTED_ID = seedId(2);
/**
 * The change of an `other` account's value, set with Update value or recorded at a month close
 * (SPEC v0.21): neither income nor spending.
 */
export const VALUE_CHANGE_ID = seedId(3);

/** Income categories the legacy metrics read (SPEC §6.4): fixed income and passive income. */
export const SALARY_ID = seedId(0x200);
export const INTEREST_ID = seedId(0x201);
export const DIVIDEND_ID = seedId(0x202);

/**
 * Expense categories added in SPEC v0.7 (Phase 5). Fixed ids outside the sequential tree, so the
 * ids of the original set never shift; the seed (INSERT OR IGNORE) adds them to existing databases.
 */
export const PROPERTY_ID = seedId(0x180);
export const OTHER_ID = seedId(0x181);

/** A top-level category with its icon and colour, and its sub-categories with their icons. */
type Tree = Array<
  [name: string, icon: CategoryIcon, color: CategoryColor, children?: Array<[string, CategoryIcon]>]
>;

const EXPENSE: Tree = [
  [
    'Food',
    'utensils',
    'c2',
    [
      ['Restaurants', 'utensils'],
      ['Food delivery', 'bike'],
      ['Coffee & snacks', 'coffee'],
    ],
  ],
  ['Groceries', 'shopping-cart', 'c4'],
  [
    'Transport',
    'car',
    'c8',
    [
      ['Fuel', 'fuel'],
      ['Cab & auto', 'car-taxi-front'],
      ['Public transport', 'train-front'],
      ['Parking & tolls', 'circle-parking'],
    ],
  ],
  ['Rent', 'house', 'c9'],
  [
    'Utilities',
    'zap',
    'c3',
    [
      ['Electricity', 'zap'],
      ['Water', 'droplet'],
      ['Gas', 'flame'],
      ['Mobile & internet', 'smartphone'],
    ],
  ],
  [
    'Shopping',
    'shopping-bag',
    'c11',
    [
      ['Clothing', 'shirt'],
      ['Electronics', 'laptop'],
      ['Home & kitchen', 'sofa'],
    ],
  ],
  [
    'Health',
    'heart-pulse',
    'c1',
    [
      ['Doctor', 'stethoscope'],
      ['Pharmacy', 'pill'],
      ['Fitness', 'dumbbell'],
    ],
  ],
  ['Insurance', 'shield-check', 'c7'],
  [
    'Travel',
    'plane',
    'c6',
    [
      ['Flights', 'plane'],
      ['Hotels', 'hotel'],
      ['Local travel', 'map'],
    ],
  ],
  ['Entertainment', 'film', 'c10'],
  ['Subscriptions', 'repeat', 'c9'],
  ['Family', 'users', 'c11'],
  ['Personal care', 'sparkles', 'c10'],
  ['Education', 'graduation-cap', 'c7'],
  ['Gifts & donations', 'gift', 'c1'],
  ['Home & maintenance', 'wrench', 'c3'],
  [
    'Fees & Charges',
    'receipt',
    'c12',
    [
      ['Bank fees', 'banknote'],
      ['Card interest', 'percent'],
      ['Forex markup', 'globe'],
    ],
  ],
  ['Taxes', 'landmark', 'c12'],
];

const INCOME: Tree = [
  ['Salary', 'briefcase', 'c5'],
  ['Interest', 'piggy-bank', 'c4'],
  ['Dividend', 'coins', 'c6'],
  ['Cashback & rewards', 'award', 'c4'],
  ['Gifts received', 'gift', 'c11'],
  ['Other income', 'wallet', 'c5'],
];

function build(): SeedCategory[] {
  const out: SeedCategory[] = [
    {
      id: UNCATEGORIZED_ID,
      name: 'Uncategorized',
      kind: 'both',
      parentId: null,
      isSystem: true,
      sortOrder: 900,
      icon: 'circle-help',
      color: 'c12',
    },
    {
      id: UNACCOUNTED_ID,
      name: 'Unaccounted',
      kind: 'both',
      parentId: null,
      isSystem: true,
      sortOrder: 901,
      icon: 'circle-dashed',
      color: 'c12',
    },
    {
      id: VALUE_CHANGE_ID,
      name: 'Value change',
      kind: 'both',
      parentId: null,
      isSystem: true,
      sortOrder: 902,
      icon: 'scale',
      color: 'c12',
    },
  ];
  let n = 0x100;
  const add = (tree: Tree, kind: CategoryKind) => {
    tree.forEach(([name, icon, color, children = []], i) => {
      const id = seedId(n++);
      out.push({ id, name, kind, parentId: null, isSystem: false, sortOrder: i, icon, color });
      children.forEach(([child, childIcon], j) =>
        out.push({
          id: seedId(n++),
          name: child,
          kind,
          parentId: id,
          isSystem: false,
          sortOrder: j,
          icon: childIcon,
          color: null,
        }),
      );
    });
  };
  add(EXPENSE, 'expense');
  // Real estate is an expense, never an asset; Other is the catch-all (SPEC §6.2, v0.7).
  out.push(
    {
      id: PROPERTY_ID,
      name: 'Property',
      kind: 'expense',
      parentId: null,
      isSystem: false,
      sortOrder: EXPENSE.length,
      icon: 'building-2',
      color: 'c5',
    },
    {
      id: OTHER_ID,
      name: 'Other',
      kind: 'expense',
      parentId: null,
      isSystem: false,
      sortOrder: EXPENSE.length + 1,
      icon: 'package',
      color: 'c12',
    },
  );
  n = 0x200;
  add(INCOME, 'income');
  return out;
}

export const STARTER_CATEGORIES: readonly SeedCategory[] = build();

function seededId(name: string): string {
  const c = STARTER_CATEGORIES.find((x) => x.name === name && x.parentId === null);
  if (!c) throw new Error(`No starter category ${name}`);
  return c.id;
}

/** Where the history import puts Extracted Money (SPEC §6.5). */
export const GIFTS_ID = seededId('Gifts & donations');
