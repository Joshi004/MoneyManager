import { describe, expect, it } from 'vitest';
import {
  changedGroups,
  groupOf,
  moveBy,
  moveInDraft,
  moveTo,
  movedMessage,
  type CategoryOrderDraft,
} from './reorder';

const draft: CategoryOrderDraft = {
  top: ['food', 'groceries', 'transport'],
  subs: { food: ['restaurants', 'delivery'], transport: ['fuel', 'cab', 'parking'] },
};

describe('moveTo and moveBy', () => {
  it('moves an id to an index, clamped to the ends', () => {
    expect(moveTo(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveTo(['a', 'b', 'c'], 0, 9)).toEqual(['b', 'c', 'a']);
    expect(moveTo(['a', 'b', 'c'], 1, -3)).toEqual(['b', 'a', 'c']);
    expect(moveTo(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
  });

  it('moves up and down one place and stops at the ends', () => {
    expect(moveBy(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveBy(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveBy(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  });
});

describe('moveInDraft', () => {
  it('moves a top-level category, its sub-categories staying with it', () => {
    const next = moveInDraft(draft, 'groceries', { delta: -1 });
    expect(next.top).toEqual(['groceries', 'food', 'transport']);
    expect(next.subs).toBe(draft.subs);
  });

  it('moves a sub-category within its parent only', () => {
    const next = moveInDraft(draft, 'parking', { to: 0 });
    expect(next.subs.transport).toEqual(['parking', 'fuel', 'cab']);
    expect(next.subs.food).toEqual(draft.subs.food);
    expect(next.top).toBe(draft.top);
  });

  it('returns the same draft when nothing moves or the id is unknown', () => {
    expect(moveInDraft(draft, 'food', { delta: -1 })).toBe(draft);
    expect(moveInDraft(draft, 'nope', { delta: 1 })).toBe(draft);
  });

  it('finds the group and says where the category went', () => {
    expect(groupOf(draft, 'food')).toBeNull();
    expect(groupOf(draft, 'cab')).toBe('transport');
    expect(groupOf(draft, 'nope')).toBeUndefined();
    const next = moveInDraft(draft, 'groceries', { delta: -1 });
    expect(movedMessage(next, 'groceries', 'Groceries')).toBe('Groceries moved to position 1 of 3');
    expect(movedMessage(draft, 'cab', 'Cab & auto')).toBe('Cab & auto moved to position 2 of 3');
  });
});

describe('changedGroups', () => {
  it('lists only the groups whose order changed, the top level first', () => {
    expect(changedGroups(draft, draft)).toEqual([]);
    let next = moveInDraft(draft, 'delivery', { delta: -1 });
    next = moveInDraft(next, 'transport', { to: 0 });
    expect(changedGroups(draft, next)).toEqual([
      { parentId: null, ids: ['transport', 'food', 'groceries'] },
      { parentId: 'food', ids: ['delivery', 'restaurants'] },
    ]);
  });

  it('a move undone by the opposite move changes nothing', () => {
    const back = moveInDraft(moveInDraft(draft, 'fuel', { delta: 1 }), 'fuel', { delta: -1 });
    expect(changedGroups(draft, back)).toEqual([]);
  });
});
