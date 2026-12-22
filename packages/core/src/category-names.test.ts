import { describe, expect, it } from 'vitest';
import { subCategoryNameHints } from './category-names';

const cat = (id: string, name: string, parentId: string | null = null, archived = false) => ({
  id,
  name,
  parentId,
  archivedAt: archived ? '2026-12-01T00:00:00.000Z' : null,
});
const all = [
  cat('food', 'Food'),
  cat('transport', 'Transport'),
  cat('travel', 'Travel'),
  cat('old', 'Old', null, true),
  cat('fuel', 'Fuel', 'transport'),
  cat('fuel2', 'Fuel', 'travel'),
  cat('fees', 'Fees & charges', 'travel'),
  cat('cab', 'Cab fare', 'transport'),
  cat('flights', 'Flights', 'travel'),
  cat('gone', 'Fun', 'transport', true),
  cat('fudge', 'Fudge', 'old'),
  cat('fr', 'Fruit', 'food'),
];

describe('subCategoryNameHints (SPEC §6.2, D5)', () => {
  it('suggests names under other categories, by prefix then by word, one per name', () => {
    const { matches, exact } = subCategoryNameHints(all, 'food', 'f');
    expect(matches.map((m) => `${m.name} · ${m.parentName}`)).toEqual([
      'Fees & charges · Travel',
      'Flights · Travel',
      'Fuel · Transport',
      'Cab fare · Transport',
    ]);
    expect(exact).toEqual([]);
  });

  it('leaves out archived ones, those under an archived parent and names taken here', () => {
    const names = subCategoryNameHints(all, 'food', 'fu').matches.map((m) => m.name);
    expect(names).toEqual(['Fuel']);
    // Fruit is already under Food.
    expect(subCategoryNameHints(all, 'food', 'fr').matches).toEqual([]);
  });

  it('names every other category holding the exact name', () => {
    expect(subCategoryNameHints(all, 'food', ' FUEL ')).toEqual({
      matches: [],
      exact: [
        { parentId: 'transport', parentName: 'Transport' },
        { parentId: 'travel', parentName: 'Travel' },
      ],
    });
    // Its own parent's Fuel isn't "also under".
    expect(subCategoryNameHints(all, 'transport', 'Fuel').exact).toEqual([
      { parentId: 'travel', parentName: 'Travel' },
    ]);
  });

  it('gives nothing for a top-level category, no text, and respects the limit', () => {
    expect(subCategoryNameHints(all, null, 'fu')).toEqual({ matches: [], exact: [] });
    expect(subCategoryNameHints(all, 'food', '  ')).toEqual({ matches: [], exact: [] });
    expect(subCategoryNameHints(all, 'food', 'f', 2).matches).toHaveLength(2);
  });
});
