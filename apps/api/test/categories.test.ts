import { describe, expect, it } from 'vitest';
import { STARTER_CATEGORIES } from '@mm/core';
import { env } from 'cloudflare:workers';
import { seedStatements } from '../src/db/seed';
import { api, categoryId } from './helpers';

interface Cat {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  archivedAt: string | null;
  isSystem: boolean;
  icon: string | null;
  color: string | null;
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

describe('category icon and colour (SPEC §6.2, v0.30, v0.32)', () => {
  it('seeds a style on every starter, and no colour on sub-categories', async () => {
    const all = (await api<Cat[]>('GET', '/categories')).body;
    expect(all.find((c) => c.name === 'Food')).toMatchObject({ icon: 'utensils', color: 'c2' });
    expect(all.find((c) => c.name === 'Fuel')).toMatchObject({ icon: 'fuel', color: null });
    const starters = new Set(STARTER_CATEGORIES.map((c) => c.id));
    expect(all.filter((c) => starters.has(c.id)).every((c) => c.icon !== null)).toBe(true);
  });

  it('creates and changes a style; null goes back to the suggestion', async () => {
    const top = await api<Cat>('POST', '/categories', {
      name: 'Hobbies',
      kind: 'expense',
      icon: 'music',
      color: 'c7',
    });
    expect(top.body).toMatchObject({ icon: 'music', color: 'c7' });
    const sub = await api<Cat>('POST', '/categories', {
      name: 'Guitar',
      parentId: top.body.id,
      icon: 'music',
    });
    expect(sub.body).toMatchObject({ icon: 'music', color: null });

    const changed = await api<Cat>('PATCH', `/categories/${top.body.id}`, { icon: 'gamepad-2' });
    expect(changed.body).toMatchObject({ name: 'Hobbies', icon: 'gamepad-2', color: 'c7' });
    const cleared = await api<Cat>('PATCH', `/categories/${top.body.id}`, {
      icon: null,
      color: null,
    });
    expect(cleared.body).toMatchObject({ icon: null, color: null });
  });

  it('rejects unknown keys and a colour on a sub-category', async () => {
    const icon = await api<Err>('PATCH', `/categories/${categoryId('Food')}`, { icon: 'rocket' });
    expect(icon.status).toBe(400);
    const color = await api<Err>('PATCH', `/categories/${categoryId('Food')}`, { color: '#f00' });
    expect(color.status).toBe(400);
    const sub = await api<Err>('PATCH', `/categories/${categoryId('Restaurants')}`, {
      color: 'c3',
    });
    expect(sub.status).toBe(400);
    expect(sub.body.error.field).toBe('color');
    const create = await api<Err>('POST', '/categories', {
      name: 'Takeaway',
      parentId: categoryId('Food'),
      color: 'c3',
    });
    expect(create.status).toBe(400);
  });

  it("changes a system category's icon and colour", async () => {
    const res = await api<Cat>('PATCH', `/categories/${categoryId('Unaccounted')}`, {
      icon: 'circle-help',
      color: 'c1',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ icon: 'circle-help', color: 'c1' });
  });

  it('re-seeding fills missing styles but never overwrites a picked one', async () => {
    await api('PATCH', `/categories/${categoryId('Rent')}`, { icon: 'key-round' });
    // A database seeded before migration 0011: starter rows without a style.
    await env.DB.prepare('UPDATE categories SET icon = NULL, color = NULL WHERE name = ?')
      .bind('Insurance')
      .run();
    const now = '2026-12-21T00:00:00.000Z';
    await env.DB.batch(seedStatements(now).map((s) => env.DB.prepare(s)));
    await env.DB.batch(seedStatements(now).map((s) => env.DB.prepare(s)));
    const all = (await api<Cat[]>('GET', '/categories')).body;
    expect(all.find((c) => c.name === 'Insurance')).toMatchObject({
      icon: 'shield-check',
      color: 'c7',
    });
    expect(all.find((c) => c.name === 'Rent')).toMatchObject({ icon: 'key-round', color: 'c9' });
    expect(all.filter((c) => c.name === 'Food')).toHaveLength(1);
  });
});

describe('category order (SPEC §6.2, v0.48)', () => {
  interface Sorted extends Cat {
    sortOrder: number;
  }
  const list = async () => (await api<Sorted[]>('GET', '/categories')).body;
  /** The active, non-system top-level categories of a kind, in the listed order. */
  const topLevel = async (kind: string) =>
    (await list()).filter(
      (c) => c.parentId === null && !c.isSystem && c.archivedAt === null && c.kind === kind,
    );

  it('moves Groceries above Food, and GET follows', async () => {
    const before = (await topLevel('expense')).map((c) => c.id);
    expect(before.slice(0, 2)).toEqual([categoryId('Food'), categoryId('Groceries')]);
    const ids = [before[1]!, before[0]!, ...before.slice(2)];
    const res = await api<Sorted[]>('PUT', '/categories/order', {
      parentId: null,
      kind: 'expense',
      ids,
    });
    expect(res.status).toBe(200);
    expect(res.body.length).toBe((await list()).length);
    expect((await topLevel('expense')).map((c) => c.id)).toEqual(ids);
    // System categories stay last.
    expect((await list()).slice(-3).every((c) => c.isSystem)).toBe(true);
  });

  it('orders sub-categories within their parent', async () => {
    const food = categoryId('Food');
    const subs = (await list()).filter((c) => c.parentId === food && c.archivedAt === null);
    const ids = subs.map((c) => c.id).reverse();
    expect((await api('PUT', '/categories/order', { parentId: food, ids })).status).toBe(200);
    const after = (await list()).filter((c) => c.parentId === food && c.archivedAt === null);
    expect(after.map((c) => c.id)).toEqual(ids);
    expect(after.map((c) => c.sortOrder)).toEqual(ids.map((_, i) => i));
  });

  it('refuses a missing, extra, system or archived id with 409, and too many with 400', async () => {
    const ids = (await topLevel('income')).map((c) => c.id);
    const put = (body: unknown) => api<Err>('PUT', '/categories/order', body);
    const missing = await put({ parentId: null, kind: 'income', ids: ids.slice(1) });
    expect(missing.status).toBe(409);
    expect(missing.body.error.message).toBe('The categories changed. Reload and try again');
    expect(
      (await put({ parentId: null, kind: 'income', ids: [...ids, categoryId('Food')] })).status,
    ).toBe(409);
    expect(
      (await put({ parentId: null, kind: 'income', ids: [...ids, categoryId('Unaccounted')] }))
        .status,
    ).toBe(409);
    // An archived sibling is left out of the order.
    const pets = (await api<Cat>('POST', '/categories', { name: 'Pets order', kind: 'income' }))
      .body;
    await api('PATCH', `/categories/${pets.id}`, { archived: true });
    expect((await put({ parentId: null, kind: 'income', ids: [...ids, pets.id] })).status).toBe(
      409,
    );
    expect((await put({ parentId: null, kind: 'income', ids })).status).toBe(200);
    // No kind for the top level, and more than 90 ids, are input errors.
    expect((await put({ parentId: null, ids })).status).toBe(400);
    const many = Array.from({ length: 91 }, () => crypto.randomUUID());
    expect((await put({ parentId: null, kind: 'income', ids: many })).status).toBe(400);
    expect((await put({ parentId: categoryId('Restaurants'), ids: [ids[0]] })).status).toBe(400);
  });

  it('puts a restored category at the end of its siblings', async () => {
    const shopping = categoryId('Shopping');
    await api('PATCH', `/categories/${shopping}`, { archived: true });
    await api('PATCH', `/categories/${shopping}`, { archived: false });
    const after = await topLevel('expense');
    expect(after.at(-1)?.id).toBe(shopping);
  });

  it('refuses "Other" as a sub-category name, on create and rename', async () => {
    const created = await api<Err>('POST', '/categories', {
      name: 'other',
      parentId: categoryId('Food'),
    });
    expect(created.status).toBe(400);
    expect(created.body.error).toMatchObject({
      message: '“Other” already means Food itself',
      field: 'name',
    });
    const renamed = await api<Err>('PATCH', `/categories/${categoryId('Restaurants')}`, {
      name: 'Other',
    });
    expect(renamed.status).toBe(400);
    expect(renamed.body.error.message).toBe('“Other” already means Food itself');
    // At the top level the usual rule holds: the starter Other already exists.
    expect((await api('POST', '/categories', { name: 'Other', kind: 'expense' })).status).toBe(409);
    expect((await api('POST', '/categories', { name: 'Other', kind: 'income' })).status).toBe(201);
  });
});
