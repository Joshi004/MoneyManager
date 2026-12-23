/** The review's balance card without its screen (SPEC §6.8 "Balance", Phase 11g), on invented data. */
import type { AccountBalanceAt, MonthListItem, Transaction } from '@mm/core';
import { reconcile } from '@mm/parsers/statements';
import { describe, expect, it } from 'vitest';
import {
  CARD,
  HDFC,
  categoryId,
  input,
  row,
  statement,
  txn,
} from '../../../../packages/parsers/test/statements/matching';
import { adviceText, balanceSummary, closingBalances, leftText } from './statement-balance';
import { NO_CHOICES, viewReview, type Choices, type Review } from './statements';

const money = (minor: number) => `₹${minor / 100}`;
const FOOD = categoryId('Groceries');
const DEC = statement([row('2026-12-10', -500_00), row('2026-12-15', -40_00)], {
  opening: 5_000_00,
});

type Ledger = ReturnType<typeof txn>[];
function summary({
  s = DEC,
  ledger = [],
  at = {},
  choices = {},
  account = HDFC,
  endLedger,
}: {
  s?: typeof DEC;
  ledger?: Ledger;
  at?: Partial<AccountBalanceAt>;
  choices?: Partial<Choices>;
  account?: typeof HDFC;
  endLedger?: number;
}) {
  const review: Review = {
    statement: s,
    account: account as Review['account'],
    accounts: [account] as Review['accounts'],
    categories: [],
    ledger: new Map(ledger.map((t) => [t.id, t as unknown as Transaction])),
    items: new Map(),
    dateProblem: () => null,
    reconciliation: reconcile({ ...input(s, { ledger }), account }),
  };
  const view = viewReview(review, { ...NO_CHOICES, ...choices });
  const balance: AccountBalanceAt = {
    date: s.to,
    ledger: 0,
    expected: 0,
    startOffset: 0,
    anchor: { month: '2026-11', balance: s.opening },
    neverChecked: false,
    sheet: null,
    month: 'open',
    openingBlockedBy: null,
    laterCount: 0,
    adjustments: [],
    ...at,
  };
  const got = balanceSummary(review, view, balance, endLedger)!;
  // Whatever it says, the sum goes from the app's balance to the bank's.
  if (got) expect(got.app + got.lines.reduce((n, l) => n + l.amount, 0)).toBe(got.bank);
  return got;
}
const words = (s: ReturnType<typeof summary>, account = HDFC) => adviceText(s, account, money);
/** Both rows are in the app. */
const RECORDED: Ledger = [txn('2026-12-10', 500_00), txn('2026-12-15', 40_00)];
const categorized = {
  edits: Object.fromEntries(DEC.rows.map((r) => [r.key, { categoryId: FOOD }])),
};
const entry = (effect: number) => ({ id: 'gap', date: '2026-12-05', effect, note: 'Cash' });

describe('the balance card', () => {
  it('says that they match, and how many later transactions stay on top', () => {
    const got = summary({ ledger: RECORDED, at: { ledger: 4_460_00, laterCount: 3 } });
    expect(got).toMatchObject({ advice: { kind: 'match' }, bank: 4_460_00, lines: [], later: 3 });
  });

  it('rows to add: what is left after adding', () => {
    const got = summary({ at: { ledger: 5_000_00 }, choices: categorized });
    expect(got.lines.map((l) => [l.label, l.amount])).toEqual([
      ['2 rows not in the app yet', -540_00],
    ]);
    expect(got).toMatchObject({ afterAdding: 4_460_00, left: 0, advice: { kind: 'explained' } });
    expect(words(got)).toBe('Nothing is missing.');
  });

  it('payments that post later explain what is left', () => {
    const ledger = [...RECORDED, txn('2026-12-22', 70_00)];
    const got = summary({ ledger, at: { ledger: 4_390_00 } });
    expect(got).toMatchObject({ afterAdding: null, left: 70_00 });
    expect(words(got)).toBe('It matches once the recent payment posts.');
  });

  it('a possible match that isn’t decided is one payment, not two lines', () => {
    const ledger = [txn('2026-12-05', 500_00), txn('2026-12-15', 40_00)];
    const got = summary({ ledger, at: { ledger: 4_460_00 } });
    expect(got).toMatchObject({ advice: { kind: 'match' }, undecided: 1 });
  });

  it('something is left: rows first, then a reset to the bank’s balance', () => {
    const at = { ledger: 5_300_00 };
    const before = summary({ at, choices: categorized });
    expect(before).toMatchObject({ advice: { kind: 'add_first' }, left: -300_00 });
    expect(leftText(before.left, 'INR', money)).toBe('₹300 more than the bank');
    const after = summary({ ledger: RECORDED, at: { ledger: 4_760_00 } });
    expect(after.advice).toEqual({
      kind: 'reset',
      target: 4_460_00,
      other: false,
      neverChecked: false,
      sheet: null,
    });
    expect(words(after)).toMatch(/^Reset balance sets ₹4460 on .*\d\.$/);
  });

  it('a reset leaves out the rows that were left out', () => {
    const got = summary({ ledger: [RECORDED[1]!], at: { ledger: 5_260_00 } });
    expect(got.advice).toMatchObject({ kind: 'reset', target: 4_960_00, other: true });
    expect(words(got)).toContain('without the rows and payments listed above');
  });

  it('an earlier unaccounted entry with the same amount is named instead of a reset', () => {
    // ₹540 were reset on 5 December; now the statement brings the two rows, and they are added.
    const at = { ledger: 3_920_00, adjustments: [entry(-540_00)] };
    const got = summary({ ledger: RECORDED, at });
    expect(got.advice).toEqual({ kind: 'entry', entry: entry(-540_00) });
    expect(words(got)).toContain('₹540 was recorded as unaccounted');
    // Before they are added, too.
    const before = summary({ at: { ...at, ledger: 4_460_00 } });
    expect(before.advice.kind).toBe('entry');
    // Another amount: a reset is offered, and the entry mentioned.
    const other = summary({
      ledger: RECORDED,
      at: { ledger: 4_060_00, adjustments: [entry(-700_00)] },
    });
    expect(other).toMatchObject({ advice: { kind: 'reset' }, maybeEntry: entry(-700_00) });
    // Money recorded as spent doesn't explain more spending.
    const same = summary({
      ledger: RECORDED,
      at: { ledger: 4_760_00, adjustments: [entry(-300_00)] },
    });
    expect(same).toMatchObject({ advice: { kind: 'reset' }, maybeEntry: null });
  });

  it('an unrecorded gap of the last closed month comes first; a locked month takes no reset', () => {
    const at = { ledger: 4_760_00, startOffset: 300_00, openingBlockedBy: '2026-11' };
    const got = summary({ ledger: RECORDED, at });
    expect(got.advice).toEqual({ kind: 'close_first', month: '2026-11' });
    expect(summary({ ledger: RECORDED, at: { ...at, month: 'locked' } }).advice.kind).toBe(
      'locked',
    );
  });

  it('says when the last closed month doesn’t agree with the bank', () => {
    const at = { ledger: 4_260_00, anchor: { month: '2026-11', balance: 4_800_00 } };
    expect(summary({ ledger: RECORDED, at }).closedDifferently).toEqual({
      month: '2026-11',
      closed: 4_800_00,
      bank: 5_000_00,
    });
  });

  describe('an account whose last figure is the cash sheet’s (SPEC v0.59)', () => {
    // The sheet had ₹4,700 at the end of November, the bank ₹5,000. The app has both rows.
    const sheet = { month: '2026-11', balance: 4_700_00, corrected: null, flows: -540_00 };
    const at = {
      ledger: 4_160_00,
      anchor: { month: '2026-11', balance: 4_700_00 },
      neverChecked: true,
      sheet,
    };

    it('names the sheet’s figure, not something unexplained', () => {
      const got = summary({ ledger: RECORDED, at });
      expect(got.lines.map((l) => [l.label, l.amount])).toEqual([
        ['The cash sheet’s November balance was off', 300_00],
      ]);
      expect(got).toMatchObject({
        closedDifferently: null,
        advice: {
          kind: 'reset',
          target: 4_460_00,
          sheet: { day: '2026-11-30', had: 4_700_00, bank: 5_000_00 },
        },
      });
      expect(words(got)).toContain('The cash sheet had ₹4700 on 30 Nov');
      expect(words(got)).toContain('the bank ₹5000');
      expect(words(got)).toContain('isn’t spending or income');
      // Rows still go first.
      const before = summary({ at: { ...at, ledger: 4_700_00 }, choices: categorized });
      expect(before.advice.kind).toBe('add_first');
    });

    it('a file that starts later can’t name it, but the question comes', () => {
      const s = { ...DEC, from: '2026-12-05' };
      const got = summary({ s, ledger: RECORDED, at });
      expect(got.lines.map((l) => l.label)).toEqual(['Not explained']);
      expect(got.advice).toMatchObject({ kind: 'reset', sheet: { bank: null } });
      expect(words(got)).toContain('may be what is off');
    });

    it('one that ends in the sheet’s last month, with the bank’s balance of a later day', () => {
      // As SBI prints it: September to 30 November, and the balance on 20 December.
      const s = statement([row('2026-11-20', -500_00)], {
        from: '2026-09-01',
        to: '2026-11-30',
        opening: 5_500_00,
        asOf: { date: '2026-12-20', balance: 4_100_00 },
      });
      const first = summary({
        s,
        at: { ...at, ledger: 4_700_00, sheet: { ...sheet, flows: 0 } },
        endLedger: 4_700_00,
      });
      expect(first.lines.map((l) => [l.label.replace(/ \d{4}/, ''), l.amount])).toEqual([
        ['The cash sheet’s November balance was off', 300_00],
        ['After 30 Nov, not on this file', -900_00],
      ]);
      // November's end, not December's payments.
      expect(first.advice).toMatchObject({ kind: 'reset', target: 5_000_00, other: true });
      // Corrected: the payments since are named, and nothing is left to reset.
      const after = summary({
        s,
        at: { ledger: 5_000_00, anchor: { month: '2026-11', balance: 5_000_00 } },
        endLedger: 5_000_00,
      });
      expect(after.advice.kind).toBe('explained');
      expect(words(after)).toContain('comes with the next statement');
    });

    it('one that ends before the sheet’s day can’t tell, so there is no reset', () => {
      const s = statement([row('2026-11-10', -500_00)], {
        from: '2026-09-01',
        to: '2026-11-20',
        opening: 5_500_00,
        asOf: { date: '2026-12-20', balance: 4_100_00 },
      });
      const got = summary({
        s,
        at: { ...at, ledger: 4_700_00, sheet: { ...sheet, flows: 0 } },
        endLedger: 4_700_00,
      });
      expect(got.advice).toEqual({
        kind: 'ends_early',
        ends: '2026-11-20',
        sheetDay: '2026-11-30',
      });
      expect(words(got)).toContain('Use a file that includes that day');
    });
  });

  it('shows a card’s figures as outstanding amounts', () => {
    const s = { ...statement([row('2026-12-10', -500_00)], { opening: -100_00 }) };
    const got = summary({ s, account: CARD, at: { ledger: -100_00 } });
    expect(got).toMatchObject({ app: 100_00, bank: 600_00 });
    expect(got.lines[0]!.amount).toBe(500_00);
  });

  it('is left out where the figures are the sheet’s, or before the account starts', () => {
    expect(summary({ at: { month: 'imported' } })).toBeNull();
    const late = { ...HDFC, openingDate: '2027-01-01' };
    expect(summary({ account: late })).toBeNull();
    expect(summary({ account: { ...HDFC, hideBalance: true } as typeof HDFC })).toBeNull();
  });
});

describe('closing balances', () => {
  const month = (m: string, over: Partial<MonthListItem> = {}) =>
    ({ month: m, status: 'open', kind: 'full', ...over }) as MonthListItem;
  const s = statement([row('2026-11-20', -100_00), row('2027-01-02', -40_00)], {
    from: '2026-11-15',
    to: '2027-01-05',
    opening: 1_000_00,
  });

  it('gives each ended, open month whose last day is covered', () => {
    const months = [month('2026-11', { kind: 'snapshot_only' }), month('2026-12')];
    const account = { openingDate: '2020-01-01' };
    expect(closingBalances(s, account, months, '2027-01')).toEqual([
      { month: '2026-12', balance: 900_00 },
    ]);
    expect(closingBalances(s, account, [], '2027-01').map((c) => c.month)).toEqual([
      '2026-11',
      '2026-12',
    ]);
    const locked = [month('2026-11', { status: 'locked' }), month('2026-12', { status: 'locked' })];
    expect(closingBalances(s, account, locked, '2027-02')).toEqual([]);
    // Not ended, or before the account.
    expect(closingBalances(s, account, [], '2026-12').map((c) => c.month)).toEqual(['2026-11']);
    expect(closingBalances(s, { openingDate: '2027-01-01' }, [], '2027-01')).toEqual([]);
  });
});
