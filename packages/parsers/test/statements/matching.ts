/** Builders for the matching tests: invented accounts, rows, transactions and Inbox items. */
import { STARTER_CATEGORIES, type StatementLine } from '@mm/core';
import type { InboxItem } from '../../src/items';
import type {
  LedgerTransaction,
  ParsedStatement,
  ReconcileInput,
  StatementAccount,
  StatementMonth,
  StatementRow,
} from '../../src/statements/index';

export const account = (
  over: Partial<StatementAccount> & Pick<StatementAccount, 'id' | 'name'>,
): StatementAccount => ({
  type: 'bank',
  institution: null,
  last4: null,
  cards: [],
  status: 'active',
  currency: 'INR',
  holderNames: [],
  openingDate: '2025-01-01',
  closedOn: null,
  hideBalance: false,
  ...over,
});

const names = { holderNames: ['Asha Rao'] };
export const HDFC = account({
  id: 'hdfc',
  name: 'Savings',
  institution: 'HDFC Bank',
  last4: '1111',
  ...names,
});
export const CARD = account({
  id: 'card',
  name: 'HDFC card',
  type: 'credit_card',
  last4: '2222',
  cards: [{ last4: '2323', name: null, closed: true }],
});
export const SBI = account({
  id: 'sbi',
  name: 'State Bank of India',
  last4: '3333',
  ...names,
});
export const BIZ = account({
  id: 'biz',
  name: 'Mashreq Biz',
  last4: '4444',
  currency: 'AED',
  holderNames: ['Rao Studio'],
});
export const NEO = account({
  id: 'neo',
  name: 'Mashreq Neo',
  last4: '5555',
  currency: 'AED',
  ...names,
});
export const CASH = account({ id: 'cash', name: 'Cash', type: 'cash' });
export const ACCOUNTS = [HDFC, CARD, SBI, BIZ, NEO, CASH];

/** October and November are imported; December is live. */
export const MONTHS: StatementMonth[] = [
  { month: '2026-10', status: 'locked', kind: 'snapshot_only' },
  { month: '2026-11', status: 'locked', kind: 'snapshot_only' },
];

/** The id of a starter category, by its path. */
export function categoryId(path: string): string {
  const [first, second] = path.split(' › ');
  const parent = STARTER_CATEGORIES.find((c) => c.name === first && c.parentId === null)!;
  if (!second) return parent.id;
  return STARTER_CATEGORIES.find((c) => c.name === second && c.parentId === parent.id)!.id;
}

export const row = (
  date: string,
  amount: number,
  over: Partial<Omit<StatementRow, 'key' | 'date' | 'amount'>> = {},
): StatementRow => ({
  key: '',
  date,
  amount,
  valueDate: null,
  purchaseDate: null,
  time: null,
  balance: null,
  description: 'PAYMENT',
  refs: [],
  merchant: null,
  party: null,
  counter: null,
  hint: null,
  original: null,
  ...over,
});

/** A statement with these rows, keyed as the contract says. */
export function statement(
  rows: readonly StatementRow[],
  over: Partial<ParsedStatement> = {},
): ParsedStatement {
  const seen = new Map<string, number>();
  const keyed = rows.map((r) => {
    const base = [
      r.date,
      r.amount,
      r.balance ?? r.time ?? '',
      r.refs[0] ?? r.description.toLowerCase().slice(0, 40),
    ].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...r, key: `${base}|${n}` };
  });
  const opening = over.opening ?? 0;
  return {
    parserId: 'hdfc-bank',
    parserVersion: 1,
    institution: 'hdfc',
    kind: 'bank',
    currency: 'INR',
    digits: '1111',
    from: '2026-12-01',
    to: '2026-12-23',
    asOf: null,
    check: 'full',
    closing: opening + rows.reduce((sum, r) => sum + r.amount, 0),
    ...over,
    opening,
    rows: keyed,
  };
}

let count = 0;
/** An expense on HDFC unless told otherwise. */
export const txn = (
  date: string,
  amount: number,
  over: Partial<LedgerTransaction> = {},
): LedgerTransaction => ({
  id: `t${++count}`,
  date,
  type: 'expense',
  status: 'confirmed',
  accountId: 'hdfc',
  counterAccountId: null,
  currency: 'INR',
  amount,
  counterAmount: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  isAdjustment: false,
  merchant: null,
  note: null,
  refNo: null,
  deletedAt: null,
  ...over,
});

/** A pending item; only what matching reads is filled in. */
export function item(
  date: string,
  amount: number | null,
  draft: Partial<InboxItem['draft']> = {},
  over: Partial<InboxItem> = {},
): InboxItem {
  const key = `m${++count}`;
  return {
    key,
    messageIds: [key],
    messages: [],
    flag: null,
    digits: null,
    why: null,
    suggestIgnore: false,
    recordedAs: null,
    time: 0,
    templateIds: [],
    spans: [],
    groupKind: 'single',
    parsed: {} as InboxItem['parsed'],
    ...over,
    draft: {
      type: 'expense',
      accountId: 'hdfc',
      counterAccountId: null,
      amount,
      currency: 'INR',
      originalAmount: null,
      originalCurrency: null,
      categoryId: null,
      merchant: null,
      note: null,
      refNo: null,
      date,
      occurredAt: `${date}T06:30:00.000Z`,
      utcOffset: 330,
      latitude: null,
      longitude: null,
      folioId: null,
      quantity: null,
      ...draft,
    },
  };
}

export const line = (fingerprint: string, transactionId: string, live = true): StatementLine => ({
  fingerprint,
  transactionId,
  live,
  status: 'matched',
});

export const input = (s: ParsedStatement, over: Partial<ReconcileInput> = {}): ReconcileInput => ({
  statement: s,
  account: HDFC,
  accounts: ACCOUNTS,
  ledger: [],
  inboxItems: [],
  lines: [],
  months: MONTHS,
  categories: STARTER_CATEGORIES.map((c) => ({ ...c, archivedAt: null })),
  payeeCategories: [],
  ...over,
});

/** A small seeded generator (mulberry32): a failing seed gives the same case again. */
export function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return {
    int,
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!,
  };
}
