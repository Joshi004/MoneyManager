/**
 * Filter cases shared by outbox.test.ts (`matchesTransactionQuery`) and an API test (the SQL of
 * GET /api/transactions), so the two filters can't drift (Phase 13). Synthetic data only. Not
 * exported from index.ts: a test imports this file by its path.
 *
 * `FILTER_ROWS` are payments as entered, some with somebody else's part (owed.ts). The API test
 * inserts `FILTER_ACCOUNTS`, `FILTER_CATEGORIES`, `FILTER_LABELS` and `FILTER_ROWS.flatMap(storedRows)`
 * (its columns only, with a `transaction_labels` row per label; "Value change" itself is a seeded
 * category), sends each case's `query` and compares the ids in order with `expected`.
 */
import { VALUE_CHANGE_ID } from './categories';
import type { Transaction, TransactionQuery } from './schemas';

const uuid = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

export const FILTER_ACCOUNTS = [
  { id: uuid(9001), name: 'Case bank', currency: 'INR', type: 'bank' },
  { id: uuid(9002), name: 'Case wallet', currency: 'INR', type: 'wallet' },
  { id: uuid(9003), name: 'Case friend', currency: 'INR', type: 'lent' },
] as const;
const [BANK, WALLET, FRIEND] = [uuid(9001), uuid(9002), uuid(9003)];

export const FILTER_CATEGORIES = [
  { id: uuid(9101), name: 'Case food', kind: 'expense', parentId: null },
  { id: uuid(9102), name: 'Case groceries', kind: 'expense', parentId: uuid(9101) },
  { id: uuid(9103), name: 'Case salary', kind: 'income', parentId: null },
] as const;
const [FOOD, GROCERIES, SALARY] = [uuid(9101), uuid(9102), uuid(9103)];

export const FILTER_LABELS = [
  { id: uuid(9201), name: 'Case trip' },
  { id: uuid(9202), name: 'Case event' },
] as const;
const [TRIP, EVENT] = FILTER_LABELS;

const row = (
  n: number,
  date: string,
  type: Transaction['type'],
  fields: Partial<Transaction> = {},
): Transaction => ({
  id: uuid(n),
  date,
  type,
  status: 'confirmed',
  source: 'manual',
  accountId: BANK,
  currency: 'INR',
  amount: 1000 * n,
  counterAccountId: null,
  counterAmount: null,
  categoryId: type === 'income' ? SALARY : type === 'transfer' ? null : FOOD,
  merchant: null,
  note: null,
  refNo: null,
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  baseAmount: 1000 * n,
  counterBaseAmount: null,
  baseRate: null,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  labels: [],
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  deletedAt: null,
  ...fields,
});

/** Somebody else's part: the linked entry of row n is row 100 + n. */
const part = (n: number, amount: number, note: string | null = null): Partial<Transaction> => ({
  part: { id: uuid(100 + n), accountId: FRIEND, amount, currency: 'INR', baseAmount: amount, note },
});

/** Not in the API's order, so the order is tested too. */
export const FILTER_ROWS: readonly Transaction[] = [
  row(1, '2026-11-30', 'expense', { merchant: 'Corner Shop', categoryId: GROCERIES }),
  row(2, '2026-12-01', 'expense', { merchant: ' corner shop ', labels: [TRIP] }),
  row(3, '2026-12-01', 'refund', { merchant: 'Corner Shop Annex', categoryId: GROCERIES }),
  // The same day as 2 and 3, created later: comes before them.
  row(4, '2026-12-01', 'income', { note: 'corner office', createdAt: '2026-12-02T08:00:00.000Z' }),
  row(5, '2026-12-10', 'transfer', { counterAccountId: WALLET, counterAmount: 5000 }),
  row(6, '2026-12-10', 'expense', {
    accountId: WALLET,
    merchant: '50% off',
    labels: [TRIP, EVENT],
  }),
  row(7, '2026-12-11', 'expense', { merchant: '50 pc off', note: 'a_b' }),
  row(8, '2026-12-11', 'expense', { note: 'a-b, back\\slash' }),
  row(9, '2026-12-12', 'expense', { categoryId: VALUE_CHANGE_ID, isAdjustment: true }),
  row(10, '2026-12-12', 'income', { categoryId: VALUE_CHANGE_ID, isAdjustment: true }),
  row(11, '2026-12-13', 'expense', { merchant: 'CAFÉ One', status: 'pending' }),
  row(12, '2026-12-13', 'expense', { merchant: 'café One', status: 'ignored' }),
  row(13, '2026-12-14', 'expense', {
    merchant: 'Corner Shop',
    deletedAt: '2026-12-14T09:00:00.000Z',
  }),
  row(14, '2026-12-31', 'expense', { categoryId: null }),
  row(15, '2027-01-01', 'expense', { categoryId: null }),
  // Payments with a part. 18 is stored as a transfer from the friend's balance, but is an income.
  row(16, '2026-10-01', 'expense', {
    merchant: 'Test Cafe',
    labels: [TRIP],
    note: 'team dinner',
    ...part(16, 6000, 'their half'),
  }),
  row(17, '2026-10-02', 'expense', {
    merchant: 'Test Cafe',
    categoryId: GROCERIES,
    ...part(17, 17000),
  }),
  row(18, '2026-10-03', 'income', { merchant: 'Test Co', labels: [EVENT], ...part(18, 4000) }),
  row(19, '2026-10-04', 'transfer', {
    accountId: FRIEND,
    counterAccountId: WALLET,
    counterAmount: 19000,
  }),
  row(20, '2026-10-05', 'expense', { accountId: FRIEND, merchant: 'Test Cafe' }),
];

export interface FilterCase {
  name: string;
  query: TransactionQuery;
  /** Row numbers in the order the API returns them. */
  expected: string[];
}

const c = (name: string, query: TransactionQuery, ...rows: number[]): FilterCase => ({
  name,
  query,
  expected: rows.map(uuid),
});

export const FILTER_CASES: readonly FilterCase[] = [
  c(
    'no filter: all but deleted rows, in order, and no linked entries',
    {},
    ...[15, 14, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 20, 19, 18, 17, 16],
  ),
  c('limit', { limit: 3 }, 15, 14, 12),
  c(
    'month, with its first and last day',
    { month: '2026-12', type: 'expense' },
    ...[14, 12, 11, 9, 8, 7, 6, 2],
  ),
  c('from', { from: '2026-12-31' }, 15, 14),
  c('to', { to: '2026-12-01' }, 4, 3, 2, 1, 20, 19, 18, 17, 16),
  c('from and to include both days', { from: '2026-12-10', to: '2026-12-11' }, 8, 7, 6, 5),
  c('type; an income with a part is no transfer', { type: 'transfer' }, 5, 19),
  c(
    'kind spending leaves Value change out',
    { kind: 'spending' },
    ...[15, 14, 12, 11, 8, 7, 6, 3, 2, 1, 20, 17, 16],
  ),
  c('kind income leaves Value change out', { kind: 'income' }, 4, 18),
  c('type income finds one with a part', { type: 'income' }, 10, 4, 18),
  c('type refund leaves linked entries out', { type: 'refund' }, 3),
  c('merchant is exact, trimmed, in any case', { merchant: ' CORNER shop' }, 2, 1),
  c('merchant folds only ASCII letters', { merchant: 'Café one' }, 12),
  c('merchant with a capital É finds nothing in SQLite', { merchant: 'CAFÉ One' }, 12),
  c('merchant finds the payment, not its linked entry', { merchant: 'test cafe' }, 20, 17, 16),
  c('merchant of an income with a part', { merchant: 'Test Co' }, 18),
  c('label', { label: TRIP.id }, 6, 2, 16),
  c('second label', { label: EVENT.id }, 6, 18),
  c('account on either side', { accountId: WALLET }, 6, 5, 19),
  c(
    'category with its sub-categories',
    { categoryId: FOOD },
    ...[12, 11, 8, 7, 6, 3, 2, 1, 20, 17, 16],
  ),
  c('sub-category', { categoryId: GROCERIES }, 3, 1, 17),
  c('category of an income with a part', { categoryId: SALARY }, 4, 18),
  c(
    'the account that paid or received has the payments, whole',
    { accountId: BANK, month: '2026-10' },
    ...[18, 17, 16],
  ),
  // On the friend's balance: the linked entry of an expense, and the income itself.
  c('an Owed balance', { accountId: FRIEND }, 20, 19, 18, 117, 116),
  c('an Owed balance, first page', { accountId: FRIEND, limit: 4 }, 20, 19, 18, 117),
  c('an Owed balance, type refund', { accountId: FRIEND, type: 'refund' }, 117, 116),
  c('an Owed balance, type expense', { accountId: FRIEND, type: 'expense' }, 20),
  c('an Owed balance, type income', { accountId: FRIEND, type: 'income' }, 18),
  c('an Owed balance, type transfer', { accountId: FRIEND, type: 'transfer' }, 19),
  c('an Owed balance, spending', { accountId: FRIEND, kind: 'spending' }, 20),
  c('an Owed balance, income', { accountId: FRIEND, kind: 'income' }, 18),
  c('an Owed balance and a category', { accountId: FRIEND, categoryId: GROCERIES }, 117),
  c('an Owed balance and a merchant', { accountId: FRIEND, merchant: 'Test Cafe' }, 20, 117, 116),
  c('an Owed balance and a label', { accountId: FRIEND, label: TRIP.id }, 116),
  c('an Owed balance and a day', { accountId: FRIEND, from: '2026-10-02', to: '2026-10-02' }, 117),
  c("a linked entry is searched by the part's note", { accountId: FRIEND, q: 'their' }, 116),
  c("elsewhere a payment is searched by its own note, not the part's", { q: 'their half' }),
  c('search finds the payment', { q: 'team dinner' }, 16),
  c('search in merchant and note, any case', { q: ' CORNER' }, 4, 3, 2, 1),
  c('search for a percent sign', { q: '50%' }, 6),
  c('search for an underscore', { q: 'a_b' }, 7),
  c('search for a backslash', { q: 'k\\s' }, 8),
  c('search folds only ASCII letters', { q: 'caFÉ' }, 11),
  c('empty search', { q: '  ', month: '2026-11' }, 1),
  c(
    'filters together',
    { month: '2026-12', accountId: BANK, categoryId: FOOD, q: 'shop', kind: 'spending', limit: 1 },
    3,
  ),
];
