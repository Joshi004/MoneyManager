import type { InboxDraft, MessageEventIn } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  draftToCreate,
  groupByDay,
  ignoreEvent,
  mergeAdds,
  quickFixFor,
  rowFromDraft,
  undoEvent,
  keyAfter,
  selectedIndex,
  stepKey,
} from './inbox-ui';

// Synthetic draft (R10).
const draft: InboxDraft = {
  type: 'expense',
  accountId: 'acc-card',
  counterAccountId: 'acc-other',
  amount: 45000,
  currency: 'INR',
  originalAmount: null,
  originalCurrency: null,
  categoryId: 'cat-food',
  merchant: 'SWIGGY',
  note: null,
  refNo: '123456',
  date: '2026-12-20',
  occurredAt: '2026-12-20T07:35:00.000Z',
  utcOffset: 330,
  latitude: 12.9,
  longitude: 77.6,
  folioId: null,
  quantity: null,
};
const accounts = [
  { id: 'acc-card', currency: 'INR' },
  { id: 'acc-usd', currency: 'USD' },
];

describe('draftToCreate', () => {
  it('saves the fields of its type only', () => {
    expect(draftToCreate(draft)).toMatchObject({
      type: 'expense',
      accountId: 'acc-card',
      counterAccountId: null,
      amount: 45000,
      categoryId: 'cat-food',
      merchant: 'SWIGGY',
      refNo: '123456',
      occurredAt: draft.occurredAt,
    });
    const transfer = draftToCreate({ ...draft, type: 'transfer' });
    expect(transfer).toMatchObject({
      counterAccountId: 'acc-other',
      categoryId: null,
      merchant: null,
    });
  });
});

describe('rowFromDraft', () => {
  it('is the row Confirm records: same fields, in the account’s currency', () => {
    const row = rowFromDraft(draft, accounts);
    expect(row).toMatchObject({
      type: 'expense',
      accountId: 'acc-card',
      counterAccountId: null,
      currency: 'INR',
      amount: 45000,
      categoryId: 'cat-food',
      merchant: 'SWIGGY',
      occurredAt: draft.occurredAt,
      amountIsEstimate: false,
      labels: [],
      source: 'sms',
    });
    expect(rowFromDraft({ ...draft, type: 'transfer' }, accounts)).toMatchObject({
      counterAccountId: 'acc-other',
      categoryId: null,
      merchant: null,
    });
  });

  it('a draft with only a foreign amount keeps it, marked as an estimate', () => {
    const row = rowFromDraft(
      { ...draft, accountId: null, amount: null, originalAmount: 1200, originalCurrency: 'USD' },
      accounts,
    );
    expect(row).toMatchObject({
      accountId: '',
      amount: null,
      originalAmount: 1200,
      originalCurrency: 'USD',
      amountIsEstimate: true,
      currency: 'INR',
    });
  });
});

describe('groupByDay', () => {
  it('groups by date in the order given', () => {
    const at = (key: string, date: string) => ({ key, draft: { date } });
    const groups = groupByDay([
      at('a', '2026-12-21'),
      at('b', '2026-12-21'),
      at('c', '2026-12-20'),
      at('d', '2026-12-21'),
    ]);
    expect(groups.map((g) => [g.date, g.items.map((i) => i.key)])).toEqual([
      ['2026-12-21', ['a', 'b', 'd']],
      ['2026-12-20', ['c']],
    ]);
    expect(groupByDay([])).toEqual([]);
  });
});

describe('Ignore reasons and Undo', () => {
  const event: MessageEventIn = {
    groupKind: 'single',
    templateIds: ['hdfc-card-spent'],
    parserVersion: 'test',
    proposal: null,
    editorOpened: false,
  };
  it('sets the reason, or none', () => {
    expect(ignoreEvent(event, 'not_mine').ignoreReason).toBe('not_mine');
    expect(ignoreEvent(event).ignoreReason).toBeNull();
    expect(ignoreEvent(event, 'duplicate')).toMatchObject({ templateIds: ['hdfc-card-spent'] });
  });
  it('Undo proposes nothing and clears the reason', () => {
    expect(undoEvent(ignoreEvent({ ...event, editorOpened: true }, 'other'))).toMatchObject({
      proposal: null,
      editorOpened: false,
      ignoreReason: null,
    });
  });
});

describe('quickFixFor', () => {
  it('fixes one missing account or category on the card, else the form', () => {
    expect(quickFixFor(['category'])).toBe('category');
    expect(quickFixFor(['account'])).toBe('account');
    expect(quickFixFor(['counterAccount'])).toBe('counterAccount');
    expect(quickFixFor([])).toBeNull();
    expect(quickFixFor(['account', 'category'])).toBeNull();
    expect(quickFixFor(['form'])).toBeNull();
    expect(quickFixFor(['folio'])).toBeNull();
  });
});

describe('mergeAdds', () => {
  it('says which gaps the message fills', () => {
    expect(mergeAdds(draft, { occurredAt: null, latitude: null })).toMatch(
      /^Adds the time \(13:05[^)]*\) and where it happened\.$/,
    );
    expect(mergeAdds(draft, { occurredAt: null, latitude: 1 })).toMatch(/^Adds the time/);
    expect(mergeAdds(draft, { occurredAt: 'x', latitude: null })).toBe('Adds where it happened.');
    expect(mergeAdds(draft, { occurredAt: 'x', latitude: 1 })).toBe(
      'Links the message to it; nothing on it changes.',
    );
  });
});

describe('the Mac selection (U8.7)', () => {
  const keys = ['a', 'b', 'c'];
  it('selects the item asked for, else the one at the last position, else the first', () => {
    expect(selectedIndex(keys, 'b', 0)).toBe(1);
    expect(selectedIndex(keys, null, 0)).toBe(0);
    // b was confirmed: c moved up to its place.
    expect(selectedIndex(['a', 'c'], 'b', 1)).toBe(1);
    // The last one went: the one before it.
    expect(selectedIndex(['a', 'b'], 'c', 2)).toBe(1);
    expect(selectedIndex([], 'a', 0)).toBe(-1);
  });
  it('j and k step through the list and stop at its ends', () => {
    expect(stepKey(keys, 'a', 1)).toBe('b');
    expect(stepKey(keys, 'c', 1)).toBe('c');
    expect(stepKey(keys, 'b', -1)).toBe('a');
    expect(stepKey(keys, 'a', -1)).toBe('a');
    expect(stepKey(keys, null, 1)).toBe('a');
    expect(stepKey([], 'a', 1)).toBeNull();
  });
  it('after Confirm or Ignore, the next item, else the previous', () => {
    expect(keyAfter(keys, 'a')).toBe('b');
    expect(keyAfter(keys, 'c')).toBe('b');
    expect(keyAfter(['a'], 'a')).toBeNull();
    expect(keyAfter(keys, 'x')).toBeNull();
  });
});
