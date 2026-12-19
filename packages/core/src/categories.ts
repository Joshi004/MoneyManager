/**
 * Starter categories (SPEC §6.2; owner-approved two-level set, SPEC Q10).
 * IDs are fixed, valid UUIDv7 strings so the seed is idempotent across databases.
 */
import type { CategoryKind } from './schemas';

export interface SeedCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  isSystem: boolean;
  sortOrder: number;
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

type Tree = Array<[name: string, children?: string[]]>;

const EXPENSE: Tree = [
  ['Food', ['Restaurants', 'Food delivery', 'Coffee & snacks']],
  ['Groceries'],
  ['Transport', ['Fuel', 'Cab & auto', 'Public transport', 'Parking & tolls']],
  ['Rent'],
  ['Utilities', ['Electricity', 'Water', 'Gas', 'Mobile & internet']],
  ['Shopping', ['Clothing', 'Electronics', 'Home & kitchen']],
  ['Health', ['Doctor', 'Pharmacy', 'Fitness']],
  ['Insurance'],
  ['Travel', ['Flights', 'Hotels', 'Local travel']],
  ['Entertainment'],
  ['Subscriptions'],
  ['Family'],
  ['Personal care'],
  ['Education'],
  ['Gifts & donations'],
  ['Home & maintenance'],
  ['Fees & Charges', ['Bank fees', 'Card interest', 'Forex markup']],
  ['Taxes'],
];

const INCOME: Tree = [
  ['Salary'],
  ['Interest'],
  ['Dividend'],
  ['Cashback & rewards'],
  ['Gifts received'],
  ['Other income'],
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
    },
    {
      id: UNACCOUNTED_ID,
      name: 'Unaccounted',
      kind: 'both',
      parentId: null,
      isSystem: true,
      sortOrder: 901,
    },
    {
      id: VALUE_CHANGE_ID,
      name: 'Value change',
      kind: 'both',
      parentId: null,
      isSystem: true,
      sortOrder: 902,
    },
  ];
  let n = 0x100;
  const add = (tree: Tree, kind: CategoryKind) => {
    tree.forEach(([name, children = []], i) => {
      const id = seedId(n++);
      out.push({ id, name, kind, parentId: null, isSystem: false, sortOrder: i });
      children.forEach((child, j) =>
        out.push({
          id: seedId(n++),
          name: child,
          kind,
          parentId: id,
          isSystem: false,
          sortOrder: j,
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
    },
    {
      id: OTHER_ID,
      name: 'Other',
      kind: 'expense',
      parentId: null,
      isSystem: false,
      sortOrder: EXPENSE.length + 1,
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
