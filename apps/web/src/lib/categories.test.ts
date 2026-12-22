import { STARTER_CATEGORIES, UNACCOUNTED_ID, type Category } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  buildCategoryTree,
  categoriesForPicker,
  categoryPath,
  searchCategories,
  suggestedCategories,
} from './categories';

const all: Category[] = STARTER_CATEGORIES.map((c) => ({
  ...c,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
}));
const id = (name: string) => all.find((c) => c.name === name)!.id;

describe('category helpers', () => {
  it('builds a two-level tree with system categories last', () => {
    const tree = buildCategoryTree(all);
    expect(tree.find((g) => g.parent.name === 'Food')?.children.map((c) => c.name)).toEqual([
      'Restaurants',
      'Food delivery',
      'Coffee & snacks',
    ]);
    expect(tree.at(-1)?.parent.isSystem).toBe(true);
  });

  it('shows a path for sub-categories', () => {
    expect(categoryPath(all, id('Restaurants'))).toBe('Food › Restaurants');
    expect(categoryPath(all, id('Rent'))).toBe('Rent');
    expect(categoryPath(all, null)).toBe('');
  });

  it('offers only categories of the right kind, recent first, without Unaccounted', () => {
    const recentIds = [id('Rent'), id('Salary'), id('Rent'), id('Restaurants'), null];
    const expense = categoriesForPicker(all, 'expense', recentIds);
    expect(expense.recent.map((c) => c.name)).toEqual(['Rent', 'Restaurants']);
    const names = expense.groups.map((g) => g.parent.name);
    expect(names).toContain('Food');
    expect(names).toContain('Uncategorized');
    expect(names).not.toContain('Salary');
    expect(expense.groups.some((g) => g.parent.id === UNACCOUNTED_ID)).toBe(false);

    const income = categoriesForPicker(all, 'income', recentIds);
    expect(income.recent.map((c) => c.name)).toEqual(['Salary']);
    expect(categoriesForPicker(all, 'refund', []).groups.map((g) => g.parent.name)).toContain(
      'Shopping',
    );
    expect(categoriesForPicker(all, 'transfer', []).groups).toEqual([]);
  });

  it('hides archived categories and the children of archived parents', () => {
    const archived = all.map((c) => (c.name === 'Travel' ? { ...c, archivedAt: 'x' } : c));
    const { groups, recent } = categoriesForPicker(archived, 'expense', [id('Flights')]);
    expect(groups.map((g) => g.parent.name)).not.toContain('Travel');
    expect(recent).toEqual([]);
  });
});

describe('suggestedCategories', () => {
  it("puts the Inbox draft's category first, then the recent ones", () => {
    const recentIds = [id('Rent'), id('Restaurants'), id('Rent')];
    const names = (first: string | null) =>
      suggestedCategories(all, 'expense', recentIds, first).map((c) => c.name);
    expect(names(id('Food delivery'))).toEqual(['Food delivery', 'Rent', 'Restaurants']);
    expect(names(null)).toEqual(['Rent', 'Restaurants']);
    // An income category isn't suggested for an expense.
    expect(names(id('Salary'))).toEqual(['Rent', 'Restaurants']);
  });
  it('keeps to the limit', () => {
    const ids = all.filter((c) => c.kind === 'expense').map((c) => c.id);
    expect(suggestedCategories(all, 'expense', ids, null, 3)).toHaveLength(3);
  });
});

describe('searchCategories', () => {
  const names = (q: string) =>
    searchCategories(all, 'expense', q).map((m) =>
      m.parent ? `${m.category.name} · ${m.parent.name}` : m.category.name,
    );
  it('ranks names that start with the text first', () => {
    expect(names('gro')[0]).toBe('Groceries');
    expect(names('rest')[0]).toBe('Restaurants · Food');
  });
  it('matches a word inside a name, then sub-categories of a matching parent', () => {
    expect(names('deliv')).toContain('Food delivery · Food');
    const food = names('food');
    expect(food[0]).toBe('Food');
    expect(food).toContain('Restaurants · Food');
    expect(food).toContain('Coffee & snacks · Food');
  });
  it('offers only the right kind, and nothing for empty text', () => {
    expect(names('salary')).toEqual([]);
    expect(names('  ')).toEqual([]);
  });
});
