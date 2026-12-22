import { describe, expect, it } from 'vitest';
import {
  crumbs,
  periodParams,
  readStatsParams,
  selectParams,
  selectionDepth,
  selectionKey,
  showParams,
  statsQuery,
  withSelection,
} from './stats-url';

const read = (q: string) => readStatsParams(new URLSearchParams(q), '2026-12');

describe('readStatsParams', () => {
  it('defaults: 12M, no filters, amounts, ranked, nothing selected', () => {
    expect(read('')).toEqual({
      period: '12m',
      range: { from: '2026-01', to: '2026-12' },
      filters: {},
      trend: 'amounts',
      where: 'ranked',
      selection: { explain: false },
    });
  });

  it('old /reports links keep their meaning', () => {
    expect(read('period=custom&from=2019-01&to=2019-06')).toMatchObject({
      period: 'custom',
      range: { from: '2019-01', to: '2019-06' },
    });
    expect(read('period=year&categoryId=food')).toMatchObject({
      period: 'ytd',
      range: { from: '2026-01', to: '2026-12' },
      filters: { categoryId: 'food' },
    });
    expect(read('period=all&accountId=a1&label=l1&currency=aed')).toMatchObject({
      period: 'all',
      range: { from: undefined, to: '2026-12' },
      filters: { accountId: 'a1', labelId: 'l1' },
      currency: 'AED',
    });
  });

  it('invalid values read as defaults', () => {
    const p = read('period=weekly&currency=dirhams&trend=pie&where=map&month=2026-13');
    expect(p).toMatchObject({ period: '12m', trend: 'amounts', where: 'ranked' });
    expect(p.currency).toBeUndefined();
    expect(p.selection).toEqual({ explain: false });
    expect(read('trend=rate&where=months')).toMatchObject({ trend: 'rate', where: 'months' });
  });

  it('the selection: a quarter, a merchant without a scope, explain only under a month', () => {
    expect(read('month=2019-Q2').selection).toEqual({ month: '2019-Q2', explain: false });
    expect(read('merchant=swiggy').selection).toEqual({ merchant: 'swiggy', explain: false });
    expect(read('month=2026-08&explain=1&part=market').selection).toEqual({
      month: '2026-08',
      explain: true,
      part: 'market',
    });
    // `part` without `explain`, `explain` without a month or beside a category: ignored.
    expect(read('month=2026-08&part=market').selection).toEqual({
      month: '2026-08',
      explain: false,
    });
    expect(read('explain=1').selection).toEqual({ explain: false });
    expect(read('month=2026-08&cat=food&explain=1').selection).toEqual({
      month: '2026-08',
      cat: 'food',
      explain: false,
    });
    expect(read('month=2026-08&explain=1&part=sideways').selection.part).toBeUndefined();
  });
});

describe('statsQuery', () => {
  it('the report query: All without `from`, the currency only when it isn’t the base', () => {
    expect(statsQuery(read('period=all&currency=INR&label=l1'), 'INR')).toEqual({
      to: '2026-12',
      labelId: 'l1',
    });
    expect(statsQuery(read('period=3m&currency=AED'), 'INR')).toEqual({
      from: '2026-10',
      to: '2026-12',
      currency: 'AED',
    });
  });
});

describe('periodParams', () => {
  it('sets or removes the period and keeps the filters and views', () => {
    const next = new URLSearchParams('period=custom&from=2019-01&to=2019-06&categoryId=food');
    periodParams(next, '3m');
    expect(next.toString()).toBe('period=3m&categoryId=food');
    periodParams(next, '12m');
    expect(next.toString()).toBe('categoryId=food');
    periodParams(next, 'custom', { from: '2019-01', to: '2019-06' });
    expect(next.toString()).toBe('categoryId=food&period=custom&from=2019-01&to=2019-06');
  });
});

describe('selection', () => {
  const sel = (q: string) => read(q).selection;

  it('depth', () => {
    expect(selectionDepth(sel(''))).toBe(0);
    expect(selectionDepth(sel('month=2026-08'))).toBe(1);
    expect(selectionDepth(sel('month=2026-08&cat=food&merchant=swiggy'))).toBe(3);
    expect(selectionDepth(sel('month=2026-08&explain=1&part=saved'))).toBe(3);
    expect(selectionDepth(sel('cat=food'))).toBe(1);
  });

  it('a first or deeper pick pushes, the same level replaces, picks clear what is under them', () => {
    const p = (q: string) => new URLSearchParams(q);
    const first = selectParams(p('period=3m'), 'month', '2026-08');
    expect(first).toMatchObject({ mode: 'push' });
    expect(first.next.toString()).toBe('period=3m&month=2026-08');

    const other = selectParams(p('month=2026-08&cat=food&merchant=swiggy'), 'month', '2026-09');
    expect(other.mode).toBe('replace');
    expect(other.next.toString()).toBe('month=2026-09');

    const cat = selectParams(p('month=2026-08&explain=1&part=saved'), 'cat', 'food');
    expect(cat.mode).toBe('push');
    expect(cat.next.toString()).toBe('month=2026-08&cat=food');

    // A sub-category under its category: the same parameter, one step deeper.
    const sub = selectParams(p('month=2026-08&cat=food'), 'cat', 'groceries', { deeper: true });
    expect(sub.mode).toBe('push');
    expect(sub.next.toString()).toBe('month=2026-08&cat=groceries');

    const explain = selectParams(p('month=2026-08&cat=food'), 'explain', '1');
    expect(explain).toMatchObject({ mode: 'push' });
    expect(explain.next.toString()).toBe('month=2026-08&explain=1');

    const part = selectParams(p('month=2026-08&explain=1'), 'part', 'market');
    expect(part.mode).toBe('push');
    expect(selectParams(part.next, 'part', 'saved')).toMatchObject({ mode: 'replace' });
  });

  it('a card’s pick shows the period’s item: push the first, replace while one is shown', () => {
    const p = (q: string) => new URLSearchParams(q);
    const first = showParams(p('period=3m'), { cat: 'food', explain: false });
    expect(first.mode).toBe('push');
    expect(first.next.toString()).toBe('period=3m&cat=food');
    // A month in the pane: the period's merchant replaces it (its month is dropped).
    const swap = showParams(p('period=3m&month=2026-08&cat=food'), {
      merchant: 'Swiggy',
      explain: false,
    });
    expect(swap.mode).toBe('replace');
    expect(swap.next.toString()).toBe('period=3m&merchant=Swiggy');
    expect(selectionKey({ month: '2026-08', explain: true })).toBe('month=2026-08&explain=1');
    expect(selectionKey({ explain: false })).toBe('');
  });

  it('withSelection rewrites only the selection', () => {
    const next = withSelection(new URLSearchParams('period=3m&month=2026-08&cat=food'), {
      month: '2026-08',
      explain: true,
    });
    expect(next.toString()).toBe('period=3m&month=2026-08&explain=1');
    expect(withSelection(next, { explain: false }).toString()).toBe('period=3m');
  });

  it('crumbs: Stats › month › parent › category › merchant', () => {
    const names = {
      month: (m: string) => (m === '2026-08' ? 'Aug 2026' : m),
      category: (id: string) => ({ food: 'Food', groceries: 'Groceries' })[id] ?? id,
      parentOf: (id: string) => (id === 'groceries' ? 'food' : undefined),
      merchant: (key: string) => (key === 'swiggy' ? 'Swiggy' : key),
      part: () => 'Market',
    };
    const path = crumbs(sel('month=2026-08&cat=groceries&merchant=swiggy'), names);
    expect(path.map((c) => [c.label, c.depth])).toEqual([
      ['Stats', 0],
      ['Aug 2026', 1],
      ['Food', 2],
      ['Groceries', 3],
      ['Swiggy', 4],
    ]);
    expect(path[2]!.selection).toEqual({ month: '2026-08', cat: 'food', explain: false });
    expect(crumbs(sel('month=2026-08&explain=1&part=market'), names).map((c) => c.label)).toEqual([
      'Stats',
      'Aug 2026',
      'Net worth change',
      'Market',
    ]);
    expect(crumbs(sel('cat=none'), names).map((c) => c.label)).toEqual(['Stats', 'Uncategorized']);
  });
});
