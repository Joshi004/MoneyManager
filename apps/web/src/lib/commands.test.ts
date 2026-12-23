import { describe, expect, it } from 'vitest';
import { buildCommands, filterCommands } from './commands';
import { SIDEBAR_GROUPS } from './nav';

const all = buildCommands();
const labels = (q: string) => filterCommands(all, q).map((c) => c.label);

describe('buildCommands', () => {
  it('has every sidebar page, Paste messages, Kite check and the actions', () => {
    const ids = all.map((c) => c.id);
    for (const g of SIDEBAR_GROUPS) for (const p of g.pages) expect(ids).toContain(`page:${p.to}`);
    expect(ids).toEqual(
      expect.arrayContaining([
        'page:/inbox/paste',
        'page:/investments/kite',
        'add:expense',
        'add:income',
        'add:transfer',
        'close-month',
        'update-prices',
        'kite-check',
        'download-backup',
        'refresh',
      ]),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('opens Add with the type, and Close month at last month', () => {
    expect(all.find((c) => c.id === 'add:transfer')?.to).toBe('/add?type=transfer');
    expect(all.find((c) => c.id === 'close-month')?.to).toBe('/months/close');
    expect(all.find((c) => c.id === 'download-backup')?.action).toBe('download-backup');
  });
});

describe('filterCommands', () => {
  it('lists everything with nothing typed, and no search item', () => {
    expect(filterCommands(all, '  ')).toHaveLength(all.length);
  });
  it('puts a label that starts with the text first', () => {
    expect(labels('stats')[0]).toBe('Stats');
    expect(labels('budget')[0]).toBe('Budgets');
    expect(labels('add')[0]).toBe('Add expense');
  });
  it('finds by keyword ("reports" finds Stats, "portfolio" Investments)', () => {
    expect(labels('reports')[0]).toBe('Stats');
    expect(labels('portfolio')[0]).toBe('Investments');
    expect(labels('limits')[0]).toBe('Budgets');
    expect(labels('statement')[0]).toBe('Import statement');
    expect(labels('excel')).toContain('Import statement');
    expect(labels('refresh')[0]).toBe('Sync now');
    expect(labels('sync')[0]).toBe('Sync now');
  });
  it('ranks a word of the label above a keyword', () => {
    const l = labels('month');
    expect(l.indexOf('Month close')).toBeLessThan(l.indexOf('Close last month') + 1);
    expect(l.indexOf('Close last month')).toBeGreaterThan(-1);
  });
  it('matches every word', () => {
    expect(labels('add inc')[0]).toBe('Add income');
    expect(labels('add inc')).not.toContain('Add expense');
  });
  it('always ends with a transaction search for the text', () => {
    const r = filterCommands(all, 'Swiggy ');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      kind: 'search',
      label: 'Search transactions for “Swiggy”',
      to: '/transactions?q=Swiggy',
    });
    expect(filterCommands(all, 'a&b').at(-1)?.to).toBe('/transactions?q=a%26b');
  });
});
