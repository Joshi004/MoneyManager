import { describe, expect, it } from 'vitest';
import {
  GIFTS_ID,
  OTHER_ID,
  PROPERTY_ID,
  SALARY_ID,
  STARTER_CATEGORIES,
  UNACCOUNTED_ID,
} from './categories';

const id = (n: number) => `0194f000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const byName = (name: string) => STARTER_CATEGORIES.find((c) => c.name === name)!;

describe('starter categories', () => {
  it('keeps the ids of the original set (databases already seeded rely on them)', () => {
    expect(UNACCOUNTED_ID).toBe(id(2));
    expect(byName('Food').id).toBe(id(0x100));
    expect(byName('Gifts & donations').id).toBe(id(0x122));
    expect(byName('Taxes').id).toBe(id(0x128));
    expect(SALARY_ID).toBe(id(0x200));
    expect(byName('Other income').id).toBe(id(0x205));
  });

  it('adds Property and Other as top-level expense categories with fixed ids (SPEC v0.7)', () => {
    expect(byName('Property')).toMatchObject({ id: PROPERTY_ID, kind: 'expense', parentId: null });
    expect(byName('Other')).toMatchObject({ id: OTHER_ID, kind: 'expense', parentId: null });
    expect(GIFTS_ID).toBe(byName('Gifts & donations').id);
  });

  it('has unique ids', () => {
    const ids = STARTER_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
