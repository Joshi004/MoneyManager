import { describe, expect, it } from 'vitest';
import {
  accountAmount,
  accountDetail,
  accountLinks,
  cardCount,
  cardLabel,
  groupAccounts,
  groupTotal,
  latestMonth,
  nextId,
  withCardClosed,
} from './accounts';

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
      a('Ravi', 'lent', 5_00),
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

describe('Owed balances (SPEC §6.2, v0.63)', () => {
  const owed = (name: string, currency: string) => ({ ...a(name, 'lent'), currency });

  it('sorts by name, one person’s two currencies next to each other', () => {
    const [group] = groupAccounts([
      owed('Test Co', 'INR'),
      owed('Ravi', 'INR'),
      owed('test co', 'AED'),
      owed('Acme Homes', 'AED'),
    ]);
    expect(group!.accounts.map((x) => `${x.name} ${x.currency}`)).toEqual([
      'Acme Homes AED',
      'Ravi INR',
      'test co AED',
      'Test Co INR',
    ]);
  });

  it('reads the balance in words, without its sign', () => {
    expect(accountAmount({ type: 'lent', balance: 200_00 })).toEqual({
      label: 'Owes you',
      minor: 200_00,
    });
    expect(accountAmount({ type: 'lent', balance: -50_00 })).toEqual({
      label: 'You owe',
      minor: 50_00,
    });
    expect(accountAmount({ type: 'lent', balance: 0 })).toEqual({ label: 'Settled', minor: 0 });
    // The group's subtotal is a plain figure, as before.
    expect(groupTotal({ type: 'lent', totalBase: -5_00 })).toEqual({ label: null, minor: -5_00 });
  });

  it('has the words in place of bank details; a settled one names a foreign currency', () => {
    const balance = {
      type: 'lent' as const,
      institution: 'HDFC Bank',
      last4: '4321',
      status: 'active' as const,
      currency: 'AED',
      balance: 200_00,
    };
    const detail = (over: Partial<Omit<typeof balance, 'status'>> & { status?: 'closed' } = {}) =>
      accountDetail({ ...balance, ...over }, { type: true, base: 'INR' });
    expect(detail()).toBe('Owes you');
    expect(detail({ balance: -1 })).toBe('You owe');
    expect(detail({ balance: 0 })).toBe('Settled · AED');
    expect(detail({ balance: 0, currency: 'INR' })).toBe('Settled');
    expect(detail({ balance: 0, currency: 'INR', status: 'closed' })).toBe('Closed');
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

describe('accountAmount and groupTotal (SPEC v0.40)', () => {
  it('reads a credit card as Outstanding, or In credit when overpaid', () => {
    expect(accountAmount({ type: 'credit_card', balance: -38_500_00 })).toEqual({
      label: 'Outstanding',
      minor: 38_500_00,
    });
    expect(accountAmount({ type: 'credit_card', balance: 0 })).toEqual({
      label: 'Outstanding',
      minor: 0,
    });
    expect(Object.is(accountAmount({ type: 'credit_card', balance: 0 }).minor, 0)).toBe(true);
    expect(accountAmount({ type: 'credit_card', balance: 250_00 })).toEqual({
      label: 'In credit',
      minor: 250_00,
    });
    expect(accountAmount({ type: 'bank', balance: -5_00 })).toEqual({ label: null, minor: -5_00 });
  });

  it('reads the card group’s subtotal the same way; none without a rate', () => {
    expect(groupTotal({ type: 'credit_card', totalBase: -40_00 })).toEqual({
      label: 'Outstanding',
      minor: 40_00,
    });
    expect(groupTotal({ type: 'bank', totalBase: 60_00 })).toEqual({ label: null, minor: 60_00 });
    expect(groupTotal({ type: 'bank', totalBase: null })).toBeNull();
  });
});

describe('accountDetail', () => {
  const base = {
    type: 'bank' as const,
    institution: 'HDFC Bank',
    last4: '4321',
    status: 'active' as const,
  };

  it('joins the institution, the digits and the open cards', () => {
    expect(
      accountDetail({
        ...base,
        cards: [
          { last4: '1111', name: null, closed: false },
          { last4: '2222', name: null, closed: false },
          { last4: '3333', name: null, closed: true },
        ],
      }),
    ).toBe('HDFC Bank · ··4321 · 2 cards');
    expect(accountDetail({ ...base, institution: null, last4: null })).toBe('');
  });

  it('puts the type first when asked, and says when it closed', () => {
    expect(accountDetail(base, { type: true })).toBe('Bank · HDFC Bank · ··4321');
    expect(accountDetail({ ...base, status: 'closed', closedOn: '2026-12-03' })).toBe(
      'HDFC Bank · ··4321 · Closed 3 Dec 2026',
    );
    expect(accountDetail({ ...base, status: 'closed' })).toBe('HDFC Bank · ··4321 · Closed');
  });
});

describe('latestMonth and nextId', () => {
  it('finds the latest transaction’s month', () => {
    expect(
      latestMonth([{ date: '2026-10-31' }, { date: '2026-11-02' }, { date: '2026-09-01' }]),
    ).toBe('2026-11');
    expect(latestMonth([])).toBeNull();
  });

  it('moves through a list and stops at its ends', () => {
    const ids = ['a', 'b', 'c'];
    expect(nextId(ids, 'b', 1)).toBe('c');
    expect(nextId(ids, 'c', 1)).toBe('c');
    expect(nextId(ids, 'a', -1)).toBe('a');
    expect(nextId(ids, null, 1)).toBe('a');
    expect(nextId(ids, 'gone', -1)).toBe('a');
    expect(nextId([], null, 1)).toBeNull();
  });
});

describe('the account page (SPEC v0.40)', () => {
  it('names a linked card by the account type', () => {
    expect(cardLabel('bank', '8891')).toBe('Debit ··8891');
    expect(cardLabel('credit_card', '1234')).toBe('Card ··1234');
  });

  it('closes or reopens one card and keeps the others', () => {
    const cards = [
      { last4: '1111', name: 'Main', closed: false },
      { last4: '2222', name: null },
    ];
    const closed = withCardClosed(cards, 1, true);
    expect(closed).toEqual([
      { last4: '1111', name: 'Main', closed: false },
      { last4: '2222', name: null, closed: true },
    ]);
    expect(withCardClosed(closed, 1, false)[1]).toEqual({
      last4: '2222',
      name: null,
      closed: false,
    });
    // The input is left as it was (Undo sends it back).
    expect(cards[1]).toEqual({ last4: '2222', name: null });
  });

  it('prefills Add, Transfer and Pay bill, and opens the latest month', () => {
    const bank = accountLinks({ id: 'acc1', type: 'bank' });
    expect(bank.add).toBe('/add?accountId=acc1');
    expect(bank.transfer).toEqual({
      label: 'Transfer',
      href: '/add?type=transfer&accountId=acc1',
    });
    expect(bank.all('2026-11')).toBe('/transactions?accountId=acc1&month=2026-11');
    expect(bank.all(null)).toBe('/transactions?accountId=acc1');
    expect(accountLinks({ id: 'cc', type: 'credit_card' }).transfer).toEqual({
      label: 'Pay bill',
      href: '/add?type=transfer&toAccountId=cc',
    });
  });
});
