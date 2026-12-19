import { describe, expect, it } from 'vitest';
import { api, categoryId } from './helpers';

interface Cat {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  archivedAt: string | null;
  isSystem: boolean;
}
type Err = { error: { code: string; message: string; field?: string } };

describe('categories', () => {
  it('lists the seeded starter set, system categories included', async () => {
    const res = await api<Cat[]>('GET', '/categories');
    const names = res.body.map((c) => c.name);
    expect(names).toEqual(
      expect.arrayContaining(['Food', 'Restaurants', 'Salary', 'Uncategorized', 'Unaccounted']),
    );
    expect(
      res.body
        .filter((c) => c.isSystem)
        .map((c) => c.name)
        .sort(),
    ).toEqual(['Unaccounted', 'Uncategorized', 'Value change']);
  });

  it('adds top-level and sub-categories', async () => {
    const top = await api<Cat>('POST', '/categories', { name: 'Pets', kind: 'expense' });
    expect(top.status).toBe(201);
    const sub = await api<Cat>('POST', '/categories', { name: 'Vet', parentId: top.body.id });
    expect(sub.body).toMatchObject({ name: 'Vet', kind: 'expense', parentId: top.body.id });

    const deep = await api<Err>('POST', '/categories', { name: 'Too deep', parentId: sub.body.id });
    expect(deep.status).toBe(400);
  });

  it('rejects duplicate names among siblings', async () => {
    const res = await api<Err>('POST', '/categories', { name: 'food', kind: 'expense' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('A category called "food" already exists');
  });

  it('renames and archives; archiving a parent archives its children', async () => {
    const renamed = await api<Cat>('PATCH', `/categories/${categoryId('Groceries')}`, {
      name: 'Groceries & household',
    });
    expect(renamed.body.name).toBe('Groceries & household');

    await api('PATCH', `/categories/${categoryId('Travel')}`, { archived: true });
    const all = await api<Cat[]>('GET', '/categories');
    const flights = all.body.find((c) => c.name === 'Flights');
    expect(flights?.archivedAt).not.toBeNull();

    const unarchiveChild = await api<Err>('PATCH', `/categories/${categoryId('Flights')}`, {
      archived: false,
    });
    expect(unarchiveChild.status).toBe(400);
    const unarchived = await api<Cat>('PATCH', `/categories/${categoryId('Travel')}`, {
      archived: false,
    });
    expect(unarchived.body.archivedAt).toBeNull();
  });

  it("doesn't allow changing system categories", async () => {
    const res = await api<Err>('PATCH', `/categories/${categoryId('Unaccounted')}`, {
      name: 'Lost',
    });
    expect(res.status).toBe(409);
  });
});
