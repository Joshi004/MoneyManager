import { describe, expect, it } from 'vitest';
import { STARTER_CATEGORIES, UNCATEGORIZED_ID } from './categories';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  categoryStyle,
  suggestCategoryStyle,
  type StyledCategory,
} from './category-style';
import {
  CategoryColorSchema,
  CategoryCreateSchema,
  CategoryIconSchema,
  CategoryUpdateSchema,
} from './schemas';

const cat = (over: Partial<StyledCategory> & { name: string }): StyledCategory => ({
  id: over.name.toLowerCase(),
  parentId: null,
  icon: null,
  color: null,
  ...over,
});

describe('curated icons and colours', () => {
  it('has about 60 unique icons and twelve colours', () => {
    expect(new Set(CATEGORY_ICONS).size).toBe(CATEGORY_ICONS.length);
    expect(CATEGORY_ICONS.length).toBeGreaterThanOrEqual(55);
    expect(CATEGORY_COLORS).toHaveLength(12);
  });

  it('rejects keys outside the lists', () => {
    expect(CategoryIconSchema.safeParse('utensils').success).toBe(true);
    expect(CategoryIconSchema.safeParse('rocket').success).toBe(false);
    expect(CategoryColorSchema.safeParse('c12').success).toBe(true);
    expect(CategoryColorSchema.safeParse('c13').success).toBe(false);
    expect(CategoryColorSchema.safeParse('#ff0000').success).toBe(false);
  });

  it('accepts icon and colour on create and update; null clears on update', () => {
    expect(
      CategoryCreateSchema.safeParse({ name: 'Pets', kind: 'expense', icon: 'dog', color: 'c11' })
        .success,
    ).toBe(true);
    expect(CategoryUpdateSchema.parse({ icon: null, color: null })).toEqual({
      icon: null,
      color: null,
    });
    expect(CategoryUpdateSchema.safeParse({ icon: 'rocket' }).success).toBe(false);
  });
});

describe('starter styles', () => {
  it('gives every starter an icon, and a colour on every top-level one only', () => {
    for (const c of STARTER_CATEGORIES) {
      expect(CATEGORY_ICONS).toContain(c.icon);
      if (c.parentId === null) expect(CATEGORY_COLORS).toContain(c.color);
      else expect(c.color).toBeNull();
    }
  });

  it('shows system categories in grey', () => {
    const uncategorized = STARTER_CATEGORIES.find((c) => c.id === UNCATEGORIZED_ID)!;
    expect(uncategorized).toMatchObject({ icon: 'circle-help', color: 'c12' });
  });
});

describe('suggestCategoryStyle', () => {
  it.each([
    ['Food', 'utensils'],
    ['Eating out', 'utensils'],
    ['Food delivery', 'bike'],
    ['Petrol', 'fuel'],
    ['Groceries', 'shopping-cart'],
    ['Rent', 'house'],
    ['Parents', 'users'],
    ['Carpet cleaning', 'tag'],
    ['Pets', 'dog'],
    ['Taxi', 'car-taxi-front'],
    ['Income tax', 'landmark'],
    ['Card interest', 'percent'],
    ['Interest', 'piggy-bank'],
    ['Gym', 'dumbbell'],
  ] as const)('%s → %s', (name, icon) => {
    expect(suggestCategoryStyle(name).icon).toBe(icon);
  });

  it('gives an unknown name a tag and the same colour every time, never grey', () => {
    const a = suggestCategoryStyle('Zyx');
    expect(a.icon).toBe('tag');
    expect(suggestCategoryStyle('zyx')).toEqual(a);
    expect(a.color).not.toBe('c12');
  });
});

describe('categoryStyle', () => {
  const food = cat({ name: 'Food', icon: 'pizza', color: 'c5' });
  const transport = cat({ name: 'Transport' });
  const all = [food, transport];

  it("uses a category's own icon and colour", () => {
    expect(categoryStyle(food, all)).toEqual({ icon: 'pizza', color: 'c5' });
  });

  it('suggests both for a top-level category without them', () => {
    expect(categoryStyle(transport, all)).toEqual(suggestCategoryStyle('Transport'));
  });

  it("gives a sub-category its parent's colour and ignores its own (v0.32)", () => {
    const sub = cat({ name: 'Snacks', parentId: 'food', icon: 'coffee', color: 'c1' });
    expect(categoryStyle(sub, all)).toEqual({ icon: 'coffee', color: 'c5' });
  });

  it("gives a sub-category without an icon a keyword suggestion, else its parent's icon", () => {
    expect(categoryStyle(cat({ name: 'Fuel', parentId: 'transport' }), all).icon).toBe('fuel');
    expect(categoryStyle(cat({ name: 'Zyx', parentId: 'food' }), all)).toEqual({
      icon: 'pizza',
      color: 'c5',
    });
  });

  it('ignores stored values outside the lists (an older or newer list)', () => {
    expect(categoryStyle(cat({ name: 'Rent', icon: 'rocket', color: 'c99' }), []).icon).toBe(
      'house',
    );
  });
});
