import { formatMoney, type CloseProgress, type TallyAccountRow, type Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  actualFromInput,
  balanceRows,
  balanceText,
  closeHref,
  coveredText,
  differenceText,
  findItHref,
  inputFromActual,
  lastEntryText,
  progressItems,
  remainingText,
  sectionFromParams,
  shownBalance,
} from './month-close';

// Synthetic figures only (R10).
const bank = { type: 'bank', currency: 'INR' } as const;
const card = { type: 'credit_card', currency: 'INR' } as const;
const money = (minor: number, currency: string) => formatMoney(minor, currency);

describe('balance inputs', () => {
  it('a bank balance as typed: grouping, zero, negative and a small sum', () => {
    expect(actualFromInput(bank, '5,40,000')).toEqual({ ok: true, actual: 540_000_00 });
    expect(actualFromInput(bank, '0')).toEqual({ ok: true, actual: 0 });
    expect(actualFromInput(bank, '-120.50')).toEqual({ ok: true, actual: -120_50 });
    expect(actualFromInput(bank, '1000+250')).toEqual({ ok: true, actual: 1_250_00 });
    expect(actualFromInput(bank, '').ok).toBe(false);
    expect(actualFromInput(bank, 'abc').ok).toBe(false);
  });

  it('a card takes the outstanding amount, saved negative; a minus means in credit', () => {
    expect(actualFromInput(card, '38,950')).toEqual({ ok: true, actual: -38_950_00 });
    expect(actualFromInput(card, '−200')).toEqual({ ok: true, actual: 200_00 });
    const zero = actualFromInput(card, '0');
    expect(zero.ok && Object.is(zero.actual, 0)).toBe(true);
  });

  it('round-trips through the input both ways', () => {
    expect(inputFromActual(bank, 540_000_00)).toBe('540000.00');
    expect(inputFromActual(card, -38_950_00)).toBe('38950.00');
    expect(inputFromActual(card, 200_00)).toBe('-200.00');
    expect(inputFromActual(card, 0)).toBe('0.00');
    for (const [row, actual] of [
      [bank, -120_50],
      [card, -38_950_00],
      [card, 1_00],
    ] as const) {
      expect(actualFromInput(row, inputFromActual(row, actual))).toEqual({ ok: true, actual });
    }
    expect(shownBalance(card, -38_500_00)).toBe(38_500_00);
    expect(shownBalance(bank, 1)).toBe(1);
  });
});

describe('Owed balances (SPEC §6.4, v0.63)', () => {
  const lent = { type: 'lent', currency: 'AED' } as const;

  it('says who owes; other balances are figures', () => {
    expect(balanceText(lent, 4_000_00, money)).toBe(`Owes you ${money(4_000_00, 'AED')}`);
    expect(balanceText(lent, -50_00, money)).toBe(`You owe ${money(50_00, 'AED')}`);
    expect(balanceText(lent, 0, money)).toBe('Settled');
    expect(balanceText(bank, -50_00, money)).toBe(money(-50_00, 'INR'));
    expect(balanceText(card, -50_00, money)).toBe(money(50_00, 'INR'));
  });

  it('come after the accounts the owner has to check', () => {
    const r = (accountId: string, type: TallyAccountRow['type'], over = {}) =>
      ({ accountId, type, openAtMonthEnd: true, actual: null, ...over }) as TallyAccountRow;
    expect(
      balanceRows([
        r('acme', 'lent', { actual: 1, filled: true }),
        r('hdfc', 'bank'),
        r('closed', 'bank', { openAtMonthEnd: false }),
        r('closed-entered', 'bank', { openAtMonthEnd: false, actual: 5 }),
      ]).map((x) => x.accountId),
    ).toEqual(['hdfc', 'closed-entered', 'acme']);
  });

  it('name their last entry, with the year when it isn’t the month’s', () => {
    const accounts = [
      {
        id: 'acme',
        name: 'Acme Homes',
        type: 'lent' as const,
        currency: 'AED',
        last4: null,
        institution: null,
      },
    ];
    const rent = {
      id: 't1',
      type: 'expense',
      date: '2026-12-05',
      accountId: 'acme',
      counterAccountId: null,
      amount: 2_000_00,
      currency: 'AED',
      categoryId: null,
      merchant: 'Rent',
      note: null,
      originalAmount: null,
      originalCurrency: null,
      folioId: null,
    } as Transaction;
    const text = (entry: Transaction | undefined, month = '2026-12') =>
      lastEntryText(entry, { balanceId: 'acme', month }, { accounts, categories: [] }, money);
    expect(text(rent)).toBe(`Last: 5 Dec · Rent · −${money(2_000_00, 'AED')}`);
    expect(text(rent, '2027-01')).toBe(`Last: 5 Dec 2026 · Rent · −${money(2_000_00, 'AED')}`);
    expect(text(undefined)).toBe('No entries yet');
  });
});

describe('differenceText', () => {
  const cash = { expected: 48_000_00, currency: 'INR', inTotalCash: true };
  it('matches, unaccounted or more than expected', () => {
    expect(differenceText(cash, 48_000_00, money)).toBe('Matches');
    expect(differenceText(cash, 47_500_00, money)).toBe('₹500 unaccounted');
    expect(differenceText(cash, 48_300_00, money)).toBe('₹300 more than expected');
  });
  it('a card: more outstanding than expected is unaccounted', () => {
    const c = { expected: -38_500_00, currency: 'INR', inTotalCash: true };
    expect(differenceText(c, -38_950_00, money)).toBe('₹450 unaccounted');
  });
  it('an other account: its value up or down, in its currency', () => {
    const gold = { expected: 100_000_00, currency: 'USD', inTotalCash: false };
    expect(differenceText(gold, 112_000_00, money)).toBe('value up $12,000');
    expect(differenceText(gold, 98_000_00, money)).toBe('value down $2,000');
  });
});

describe('remainingText', () => {
  const p = (over: Partial<CloseProgress> = {}): CloseProgress => ({
    balances: { done: 9, total: 9, rows: [] },
    rates: { done: 1, total: 1, missing: [] },
    prices: { done: 2, total: 2, missing: [] },
    gaps: { open: 0, accountIds: [] },
    unconverted: 0,
    remaining: 0,
    canLock: true,
    ...over,
  });
  it('names what is left, with plurals', () => {
    expect(remainingText(p())).toBe('');
    expect(remainingText(p({ gaps: { open: 1, accountIds: ['a'] } }))).toBe('1 gap left');
    expect(
      remainingText(
        p({
          balances: { done: 7, total: 9, rows: [] },
          prices: { done: 1, total: 2, missing: ['Fund One'] },
          gaps: { open: 1, accountIds: ['a'] },
        }),
      ),
    ).toBe('2 balances, 1 price and 1 gap left');
    expect(
      remainingText(p({ rates: { done: 0, total: 2, missing: ['AED', 'USD'] }, unconverted: 1 })),
    ).toBe('2 rates and 1 foreign transaction to convert left');
  });
});

describe('sections and links', () => {
  const s = (q: string) => sectionFromParams(new URLSearchParams(q));
  it('?section= first, then the old ?step=', () => {
    expect(s('section=prices')).toBe('prices');
    expect(s('section=nope')).toBeNull();
    expect(s('step=balances')).toBe('balances');
    expect(s('step=review')).toBe('gaps');
    expect(s('step=lock')).toBe('gaps');
    expect(s('section=rates&step=review')).toBe('rates');
    expect(s('')).toBeNull();
  });
  it('Find it opens Add for the account on the last day, back to Gaps', () => {
    const href = findItHref('2026-11', 'acc-1');
    const url = new URL(href, 'https://x.test');
    expect(url.pathname).toBe('/add');
    expect(url.searchParams.get('accountId')).toBe('acc-1');
    expect(url.searchParams.get('date')).toBe('2026-11-30');
    expect(url.searchParams.get('returnTo')).toBe('/months/2026-11/close?section=gaps');
    expect(closeHref('2026-11')).toBe('/months/2026-11/close');
  });
});

describe('progressItems', () => {
  const base: CloseProgress = {
    balances: { done: 7, total: 9, rows: [] },
    rates: { done: 0, total: 0, missing: [] },
    prices: { done: 12, total: 14, missing: ['A', 'B'] },
    gaps: { open: 1, accountIds: ['a'] },
    unconverted: 0,
    remaining: 5,
    canLock: false,
  };
  it('counts each section, hides Rates without foreign accounts, says the state in words', () => {
    expect(progressItems(base)).toEqual([
      { section: 'balances', label: 'Balances', count: '7/9', done: false, status: '7 of 9 done' },
      { section: 'prices', label: 'Prices', count: '12/14', done: false, status: '12 of 14 done' },
      { section: 'gaps', label: 'Gaps', count: '1', done: false, status: '1 to explain' },
    ]);
  });
  it('Gaps done when nothing is left; unconverted transactions count as one more', () => {
    const none = progressItems({ ...base, gaps: { open: 0, accountIds: [] } }).at(-1);
    expect(none).toMatchObject({ count: '', done: true, status: 'nothing to explain' });
    const foreign = progressItems({
      ...base,
      rates: { done: 1, total: 1, missing: [] },
      unconverted: 2,
    });
    expect(foreign.map((i) => i.section)).toEqual(['balances', 'rates', 'prices', 'gaps']);
    expect(foreign.at(-1)).toMatchObject({ count: '2', status: '2 to explain' });
  });
});

describe('coveredText', () => {
  const row = { unaccounted: 300_00, currency: 'INR', inTotalCash: true };
  const covered = (effect: number, remaining: number | null, over = {}) => ({
    accountId: 'a',
    entry: {
      id: 'e',
      date: '2027-01-05',
      effect,
      note: 'Bank app',
      monthEnd: false,
      locked: false,
      ...over,
    },
    remaining,
  });
  const rupees = (minor: number) => `₹${minor / 100}`;
  const text = (c: ReturnType<typeof covered>, r = row) => coveredText(c, r, '2026-12', rupees);

  it('names the entry, and what moving it does', () => {
    expect(text(covered(-300_00, 0))).toBe(
      'Already covered by the balance reset on 5 Jan 2027 (₹300). Move it here, so it counts once, in December.',
    );
    expect(text(covered(-400_00, -100_00))).toContain('(₹400). Move this part here');
    expect(text(covered(-400_00, -100_00))).toContain('₹100 stays on 5 Jan 2027');
  });

  it('says what to do when it can’t be moved', () => {
    expect(text(covered(-300_00, 0, { locked: true }))).toContain('January 2027 is locked');
    expect(text(covered(-100_00, null))).toMatch(
      /^The balance reset on 5 Jan 2027 \(₹100\) already/,
    );
    expect(text(covered(-100_00, null, { locked: true }))).toContain('Unlock January 2027, delete');
  });

  it('calls a gap of a close, and a value update, what they are', () => {
    expect(text(covered(-300_00, 0, { monthEnd: true }))).toContain('the gap recorded on');
    expect(text(covered(-300_00, 0), { ...row, inTotalCash: false })).toContain('the value update');
  });
});
