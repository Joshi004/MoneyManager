import { describe, expect, it } from 'vitest';
import { newId } from './ids';
import {
  AccountBalanceQuerySchema,
  MonthSnapshotsPutSchema,
  ResetBalanceSchema,
  ResetBalanceUndoSchema,
  STATEMENT_BATCH_MAX,
  STATEMENT_TEXT_MAX,
  StatementImportPostSchema,
  StatementLinesQuerySchema,
  StatementsQuerySchema,
  statementRef,
  type StatementImportInput,
  type StatementImportPost,
  type StatementImportRow,
} from './statements';

// Synthetic data only (R10).
const accountId = newId();

const header = (over: Partial<StatementImportInput> = {}): StatementImportInput => ({
  id: newId(),
  accountId,
  parser: 'hdfc-bank',
  parserVersion: 1,
  fileHash: '0f'.repeat(32),
  from: '2026-12-01',
  to: '2026-12-22',
  opening: 1_000_00,
  closing: -250_00,
  rowCount: 40,
  ...over,
});

const line = (n: number) => ({
  fingerprint: `2026-12-05|-45000|${n}|test shop|1`,
  date: '2026-12-05',
  amount: -450_00,
  balance: 550_00,
  description: 'TEST SHOP',
  refNo: 'TESTREF12345',
});
const add = (n = 1) =>
  ({
    action: 'add',
    ...line(n),
    transaction: {
      id: newId(),
      date: '2026-12-04',
      type: 'expense',
      accountId,
      amount: 450_00,
      categoryId: newId(),
    },
  }) satisfies StatementImportRow;
const match = (n = 1) =>
  ({ action: 'match', ...line(n), transactionId: newId() }) satisfies StatementImportRow;

const parse = (rows: unknown[], over: Partial<StatementImportInput> = {}) =>
  StatementImportPostSchema.safeParse({ import: header(over), rows });
const ok = (rows: unknown[], over: Partial<StatementImportInput> = {}) => parse(rows, over).success;

describe('statementRef', () => {
  it('drops zero padding, punctuation and case', () => {
    expect(statementRef('0000412345678901')).toBe('412345678901');
    expect(statementRef('testn-5202 6120/5abc')).toBe('TESTN520261205ABC');
  });
  it('is null when too short to identify a payment', () => {
    expect(statementRef('0000001234567')).toBeNull();
    expect(statementRef('')).toBeNull();
    expect(statementRef(null)).toBeNull();
  });
});

describe('StatementImportPostSchema', () => {
  it('takes 1 to 25 rows of both actions', () => {
    const post: StatementImportPost = { import: header(), rows: [add(1), match(2)] };
    expect(StatementImportPostSchema.safeParse(post).success).toBe(true);
    const rows = Array.from({ length: STATEMENT_BATCH_MAX }, (_, i) => add(i));
    expect(ok(rows)).toBe(true);
    expect(ok([...rows, add(99)])).toBe(false);
    expect(ok([])).toBe(false);
  });

  it("takes one action's fields only", () => {
    expect(ok([{ ...add(), transactionId: newId() }])).toBe(false);
    expect(ok([{ ...match(), transaction: add().transaction }])).toBe(false);
    expect(ok([{ ...add(), transaction: undefined }])).toBe(false);
    expect(ok([{ ...match(), transactionId: undefined }])).toBe(false);
    expect(ok([{ ...match(), action: 'skip' }])).toBe(false);
  });

  it('refuses a row or a transaction sent twice', () => {
    expect(ok([add(1), match(1)])).toBe(false);
    const first = add(1);
    expect(ok([first, { ...match(2), transactionId: first.transaction.id }])).toBe(false);
  });

  it('checks the row: a signed whole amount that is not zero, and text within limits', () => {
    expect(ok([{ ...match(), amount: 0 }])).toBe(false);
    expect(ok([{ ...match(), amount: 1.5 }])).toBe(false);
    expect(ok([{ ...match(), balance: null, refNo: null }])).toBe(true);
    expect(ok([{ ...match(), description: 'x'.repeat(STATEMENT_TEXT_MAX) }])).toBe(true);
    expect(ok([{ ...match(), description: 'x'.repeat(STATEMENT_TEXT_MAX + 1) }])).toBe(false);
  });

  it('needs an id on the transaction, refuses trades and ignores a source or status', () => {
    const row = add();
    const withTxn = (over: Record<string, unknown>) => ({
      ...row,
      transaction: { ...row.transaction, ...over },
    });
    expect(ok([withTxn({ id: undefined })])).toBe(false);
    expect(ok([withTxn({ type: 'investment' })])).toBe(false);
    expect(ok([withTxn({ type: 'redemption' })])).toBe(false);
    const parsed = StatementImportPostSchema.parse({
      import: header(),
      rows: [withTxn({ source: 'manual', status: 'pending' })],
    });
    const saved = parsed.rows[0]!;
    expect(saved.action === 'add' && Object.keys(saved.transaction)).not.toContain('source');
    expect(saved.action === 'add' && Object.keys(saved.transaction)).not.toContain('status');
  });

  it('checks the import', () => {
    expect(ok([match()], { from: '2026-12-23' })).toBe(false);
    expect(ok([match()], { fileHash: 'ABC' })).toBe(false);
    expect(ok([match()], { parser: 'HDFC Bank' })).toBe(false);
    expect(ok([match()], { rowCount: 0 })).toBe(false);
    expect(ok([match()], { rowCount: 2001 })).toBe(false);
  });
});

describe('the queries', () => {
  it('need an account and a period for lines, and a date for a balance', () => {
    expect(StatementsQuerySchema.parse({})).toEqual({});
    const q = { accountId, from: '2026-12-01', to: '2026-12-31' };
    expect(StatementLinesQuerySchema.safeParse(q).success).toBe(true);
    expect(StatementLinesQuerySchema.safeParse({ ...q, to: '2026-11-30' }).success).toBe(false);
    expect(AccountBalanceQuerySchema.safeParse({}).success).toBe(false);
  });
});

describe('Reset balance', () => {
  it('defaults to auto and needs a reason', () => {
    const input = { date: '2026-12-23', balance: -500_00, note: 'Balance per statement' };
    expect(ResetBalanceSchema.parse(input).mode).toBe('auto');
    expect(ResetBalanceSchema.safeParse({ ...input, note: ' ' }).success).toBe(false);
    expect(ResetBalanceSchema.safeParse({ ...input, mode: 'opening' }).success).toBe(true);
  });

  it('refuses an undo of nothing', () => {
    const undo = { transactionId: null, openingChange: 0, openingBalance: 0 };
    expect(ResetBalanceUndoSchema.safeParse(undo).success).toBe(false);
    expect(ResetBalanceUndoSchema.safeParse({ ...undo, openingChange: -100 }).success).toBe(true);
    expect(ResetBalanceUndoSchema.safeParse({ ...undo, transactionId: newId() }).success).toBe(
      true,
    );
  });
});

describe('MonthSnapshotsPutSchema', () => {
  it('takes a source per balance, manual when left out, never import', () => {
    const put = (source?: string) =>
      MonthSnapshotsPutSchema.safeParse({ balances: [{ accountId, balance: 0, source }] });
    expect(put().data?.balances[0]!.source).toBe('manual');
    expect(put('statement').data?.balances[0]!.source).toBe('statement');
    expect(put('import').success).toBe(false);
  });
});
