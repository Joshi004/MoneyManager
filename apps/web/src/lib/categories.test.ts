import { STARTER_CATEGORIES, UNACCOUNTED_ID, type Category } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { buildCategoryTree, categoriesForPicker, categoryPath } from './categories';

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
