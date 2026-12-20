import { describe, expect, it } from 'vitest';
import { cardCount, groupAccounts } from './accounts';

type T = Parameters<typeof groupAccounts>[0][number];
const a = (
  name: string,
  type: T['type'],
  baseBalance: number | null = 0,
  hideBalance = false,
  status: T['status'] = 'active',
) => ({ name, type, baseBalance, hideBalance, status }) as T;

describe('groupAccounts', () => {
  it('groups by type in a fixed order, sorts by name and skips empty groups', () => {
    const groups = groupAccounts([
      a('Lent', 'lent', 5_00),
      a('pnb', 'bank', 10_00),
      a('HDFC Infinia', 'credit_card', -40_00),
      a('Axis', 'bank', 20_00),
      a('Mashreq', 'bank', 30_00),
    ]);
    expect(groups.map((g) => g.type)).toEqual(['bank', 'credit_card', 'lent']);
    expect(groups[0]!.accounts.map((x) => x.name)).toEqual(['Axis', 'Mashreq', 'pnb']);
    expect(groups.map((g) => g.totalBase)).toEqual([60_00, -40_00, 5_00]);
  });

  it('lists closed accounts after active ones in a group', () => {
    const [bank] = groupAccounts([
      a('Axis', 'bank', 0, false, 'closed'),
      a('SBI', 'bank'),
      a('HDFC', 'bank'),
    ]);
    expect(bank!.accounts.map((x) => x.name)).toEqual(['HDFC', 'SBI', 'Axis']);
  });

  it('has no total when an account has no rate, and leaves hidden balances out', () => {
    const [bank] = groupAccounts([a('HDFC', 'bank', 10_00), a('Mashreq', 'bank', null)]);
    expect(bank!.totalBase).toBeNull();
    const [other] = groupAccounts([
      a('Imported expenses', 'other', null, true),
      a('PF', 'other', 7_00),
    ]);
    expect(other!.accounts).toHaveLength(2);
    expect(other!.totalBase).toBe(7_00);
  });
});

describe('cardCount', () => {
  it('counts cards', () => {
    expect(cardCount({ cards: [] })).toBeNull();
    expect(cardCount({ cards: [{ last4: '3164', name: null }] })).toBe('1 card');
    expect(
      cardCount({
        cards: [
          { last4: '3164', name: null },
          { last4: '2136', name: null },
        ],
      }),
    ).toBe('2 cards');
  });

  it('leaves closed cards out (SPEC v0.26)', () => {
    expect(
      cardCount({
        cards: [
          { last4: '3164', name: null, closed: true },
          { last4: '2136', name: null, closed: false },
        ],
      }),
    ).toBe('1 card');
    expect(cardCount({ cards: [{ last4: '3164', name: null, closed: true }] })).toBeNull();
  });
});
