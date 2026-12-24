import { describe, expect, it } from 'vitest';
import { lastExpenseFrom, owedActions, splitSettled } from './owed';

describe('splitSettled', () => {
  it('collapses the balances at 0 and keeps the order', () => {
    const { open, settled } = splitSettled([
      { id: 'a', balance: 0 },
      { id: 'b', balance: 200_00 },
      { id: 'c', balance: -50_00 },
      { id: 'd', balance: 0 },
    ]);
    expect(open.map((a) => a.id)).toEqual(['b', 'c']);
    expect(settled.map((a) => a.id)).toEqual(['a', 'd']);
  });
});

describe('lastExpenseFrom', () => {
  it("skips Reset balance's entries", () => {
    const rows = [
      { id: '3', accountId: 'b', isAdjustment: true },
      { id: '2', accountId: 'b', isAdjustment: false },
      { id: '1', accountId: 'b', isAdjustment: false },
    ];
    expect(lastExpenseFrom(rows, 'b')?.id).toBe('2');
    expect(lastExpenseFrom([], 'b')).toBeUndefined();
  });
});

describe('owedActions', () => {
  const last = { categoryId: 'rent', merchant: 'Acme Homes', amount: 2_000_00 };
  const hrefs = (balance: number, given: Partial<Parameters<typeof owedActions>[1]> = {}) =>
    owedActions({ id: 'b1', balance }, { bankId: 'bank', last, ...given }).map((a) => [
      a.label,
      decodeURIComponent(a.href),
    ]);

  it('they owe the owner: paid back, use for an expense, lend more, write off', () => {
    expect(hrefs(6_500_00)).toEqual([
      [
        'Got paid back',
        '/add?type=transfer&accountId=b1&toAccountId=bank&amount=650000&returnTo=/accounts/b1',
      ],
      [
        'Use for an expense',
        '/add?type=expense&accountId=b1&categoryId=rent&merchant=Acme+Homes&amount=200000&returnTo=/accounts/b1',
      ],
      ['Lend more', '/add?type=transfer&toAccountId=b1&returnTo=/accounts/b1'],
      ['Write off', '/add?type=expense&accountId=b1&amount=650000&returnTo=/accounts/b1'],
    ]);
  });

  it('the owner owes them: Pay back the amount without its sign, in place of the other two', () => {
    expect(hrefs(-50_00).map(([label]) => label)).toEqual([
      'Pay back',
      'Use for an expense',
      'Lend more',
    ]);
    expect(hrefs(-50_00)[0]![1]).toBe(
      '/add?type=transfer&toAccountId=b1&amount=5000&returnTo=/accounts/b1',
    );
  });

  it('settled: only Lend more', () => {
    expect(hrefs(0).map(([label]) => label)).toEqual(['Lend more']);
  });

  it('leaves out what it does not know', () => {
    const [paid, expense] = hrefs(10_00, { bankId: undefined, last: undefined });
    expect(paid![1]).toBe('/add?type=transfer&accountId=b1&amount=1000&returnTo=/accounts/b1');
    expect(expense![1]).toBe('/add?type=expense&accountId=b1&returnTo=/accounts/b1');
  });
});
