/**
 * Statement import and Reset balance (SPEC §6.1, §6.8, v0.54; Phases 11 and 12): the request
 * schemas and response types shared by the API and the web app (R12). Reading and matching a
 * statement happen in the browser (`@mm/parsers/statements`); only the rows the owner adds or
 * links are sent. Money is in the account's minor units and signed like the app's balances:
 * money in is positive, card debt is negative.
 */
import { z } from 'zod';
import {
  DateSchema,
  IdSchema,
  MinorSchema,
  MonthSchema,
  TransactionCreateSchema,
  UpdateValueSchema,
  type Transaction,
} from './schemas';

/** The most rows one POST /api/statements/import takes (as many as Confirm all ready). */
export const STATEMENT_BATCH_MAX = 25;
/** The most rows a statement may have, and the most lines GET /api/statements/lines returns. */
export const STATEMENT_ROWS_MAX = 2000;
/** How many imports GET /api/statements returns, newest first. */
export const STATEMENT_RECENT = 20;
/** The longest bank text kept with a line (and as a new transaction's note). */
export const STATEMENT_TEXT_MAX = 500;
/** The longest reference kept (`transactions.ref_no`). */
export const STATEMENT_REF_MAX = 60;

/**
 * A bank reference in the one form in which references are compared and stored: upper case,
 * letters and digits only, leading zeros dropped (HDFC pads UPI references with zeros, SMS
 * don't). Null when fewer than 8 characters are left: too short to identify a payment.
 */
export function statementRef(text: string | null | undefined): string | null {
  const ref = (text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^0+/, '');
  return ref.length >= 8 ? ref : null;
}

// ---------- POST /api/statements/import ----------

/** What a statement row can become through the import. Trades need their holding (Add). */
export const STATEMENT_TXN_TYPES = ['expense', 'income', 'transfer', 'refund'] as const;
export type StatementTxnType = (typeof STATEMENT_TXN_TYPES)[number];

/**
 * The transaction a row is added as: TransactionCreate without what an import can't set. The
 * server stores it as `confirmed` with `source: 'statement'`. `id` is required (UUIDv7 from the
 * browser), so sending a request again never adds twice.
 */
export const StatementTransactionSchema = TransactionCreateSchema.omit({
  status: true,
  source: true,
  amountIsEstimate: true,
  location: true,
  occurredAt: true,
  utcOffset: true,
  latitude: true,
  longitude: true,
  instrumentId: true,
  folioId: true,
  quantity: true,
  charges: true,
  labelIds: true,
}).extend({ id: IdSchema, type: z.enum(STATEMENT_TXN_TYPES) });
export type StatementTransactionInput = z.input<typeof StatementTransactionSchema>;

const FingerprintSchema = z.string().min(1).max(200);

/**
 * One import (`statement_imports`): one per press of Add. Every request of that press sends the
 * same object; the first one stores it. Neither the file nor its name is sent (SPEC Q7).
 */
export const StatementImportSchema = z
  .object({
    /** UUIDv7 from the browser. */
    id: IdSchema,
    accountId: IdSchema,
    /** The parser's id, e.g. `hdfc-bank`: any slug, so a new parser needs no server change. */
    parser: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'Unknown parser' })
      .max(40),
    parserVersion: z.int().positive(),
    /** SHA-256 of the file, lower-case hex. */
    fileHash: z.string().regex(/^[0-9a-f]{64}$/, { message: 'Invalid file hash' }),
    /** The days the statement covers, both included. */
    from: DateSchema,
    to: DateSchema,
    opening: MinorSchema,
    closing: MinorSchema,
    /** Every row of the statement, sent or not. */
    rowCount: z.int().min(1).max(STATEMENT_ROWS_MAX),
  })
  .refine((v) => v.from <= v.to, { message: 'The period ends before it starts', path: ['to'] });
export type StatementImportInput = z.input<typeof StatementImportSchema>;

const lineFields = {
  fingerprint: FingerprintSchema,
  /** The booking date. */
  date: DateSchema,
  /** The signed effect on the statement's account, never 0. */
  amount: MinorSchema.refine((n) => n !== 0, { message: "A row's amount can't be zero" }),
  /** The running balance after the row, or null when the statement prints none. */
  balance: MinorSchema.nullable(),
  /** The bank's text; the sender cuts it to STATEMENT_TEXT_MAX. */
  description: z
    .string()
    .trim()
    .max(STATEMENT_TEXT_MAX, { message: `At most ${STATEMENT_TEXT_MAX} characters` }),
  /** The row's first reference (`statementRef` form), or null. */
  refNo: z.string().trim().min(1).max(STATEMENT_REF_MAX).nullable(),
};

/**
 * A row to store. `add` creates `transaction`, whose effect on the statement's account must equal
 * `amount`. `match` links the row to a transaction already in the app, which is not changed (an
 * Inbox item confirmed just before is sent as a `match`, so its Undo still works). The two take
 * different fields, and any other field is refused.
 */
export const StatementImportRowSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('add'),
    ...lineFields,
    transaction: StatementTransactionSchema,
  }),
  z.strictObject({ action: z.literal('match'), ...lineFields, transactionId: IdSchema }),
]);
export type StatementImportRow = z.input<typeof StatementImportRowSchema>;

const rowTransactionId = (r: z.output<typeof StatementImportRowSchema>) =>
  r.action === 'add' ? r.transaction.id : r.transactionId;
const allDifferent = (values: readonly string[]) => new Set(values).size === values.length;

/** POST /api/statements/import: up to 25 rows, recorded all or nothing. */
export const StatementImportPostSchema = z.object({
  import: StatementImportSchema,
  rows: z
    .array(StatementImportRowSchema)
    .min(1, { message: 'Pick a row' })
    .max(STATEMENT_BATCH_MAX, { message: `At most ${STATEMENT_BATCH_MAX} rows at a time` })
    .refine((rows) => allDifferent(rows.map((r) => r.fingerprint)), {
      message: 'Each row once',
    })
    .refine((rows) => allDifferent(rows.map(rowTransactionId)), {
      message: 'A transaction can match one row only',
    }),
});
export type StatementImportPost = z.input<typeof StatementImportPostSchema>;

/** 201. */
export interface StatementImportResult {
  /** The `add` rows, in the order sent. */
  added: { fingerprint: string; transactionId: string }[];
  /** How many `match` rows were linked. */
  matched: number;
}

/** POST /api/statements/:id/undo. */
export interface StatementUndoResult {
  /** How many transactions were deleted (only ones this import added). */
  undone: number;
}

// ---------- GET /api/statements, GET /api/statements/lines ----------

export const StatementsQuerySchema = z.object({ accountId: IdSchema.optional() });
export type StatementsQuery = z.infer<typeof StatementsQuerySchema>;

/** An import in the recent list. */
export interface StatementImportSummary {
  id: string;
  accountId: string;
  parser: string;
  parserVersion: number;
  from: string;
  to: string;
  opening: number;
  closing: number;
  rowCount: number;
  /** Its stored lines by status, counted now. */
  added: number;
  matched: number;
  createdAt: string;
}
/** GET /api/statements: the last STATEMENT_RECENT imports not undone, newest first. */
export interface StatementsResponse {
  imports: StatementImportSummary[];
}

/** The booking dates to look at, both included: the statement's period. */
export const StatementLinesQuerySchema = z
  .object({ accountId: IdSchema, from: DateSchema, to: DateSchema })
  .refine((v) => v.from <= v.to, { message: 'The period ends before it starts', path: ['to'] });
export type StatementLinesQuery = z.infer<typeof StatementLinesQuerySchema>;

export const STATEMENT_LINE_STATUSES = ['added', 'matched'] as const;
export type StatementLineStatus = (typeof STATEMENT_LINE_STATUSES)[number];

/** A row handled by an earlier import. */
export interface StatementLine {
  fingerprint: string;
  status: StatementLineStatus;
  transactionId: string;
  /** False once its transaction was deleted: the row may be added again. */
  live: boolean;
}
export interface StatementLinesResponse {
  lines: StatementLine[];
}

// ---------- GET /api/accounts/:id/balance ----------

export const AccountBalanceQuerySchema = z.object({ date: DateSchema });
export type AccountBalanceQuery = z.infer<typeof AccountBalanceQuerySchema>;

/** `imported`: a snapshot_only month, locked or not. A month without a close row is `open`. */
export type LedgerMonthState = 'open' | 'locked' | 'imported';

/** An account's balance in the app at the end of `date`, with what Reset balance needs (§6.1). */
export interface AccountBalanceAt {
  date: string;
  /** Opening balance + every confirmed transaction up to `date`. */
  ledger: number;
  /** `ledger − startOffset`: what the month tally expects. */
  expected: number;
  /** The ledger at the end of the anchor's month − the anchor's balance; 0 without an anchor. */
  startOffset: number;
  /** The latest actual balance recorded for a month before `date`'s, if any (SPEC v0.56). */
  anchor: { month: string; balance: number } | null;
  /**
   * Nothing in the app has checked it: no actual balance, adjustment or lock in a live month, and
   * no corrected starting balance (SPEC v0.59). The sheet then asks which part the difference is.
   */
  neverChecked: boolean;
  /** The cash sheet's figure the first live month opens from, while a reset may correct it. */
  sheet: SheetBalance | null;
  /** The state of `date`'s month. */
  month: LedgerMonthState;
  /**
   * The live month (`YYYY-MM`) that keeps the opening balance from changing, or null: a locked one
   * that opens from it, or an open one that does or has a gap not recorded yet (`openingBlocker`).
   */
  openingBlockedBy: string | null;
  /** Confirmed transactions on the account after `date`. */
  laterCount: number;
  /**
   * The account's live adjustments up to `date` and after the anchor's month (all of them without
   * an anchor), newest first. `effect` is signed.
   */
  adjustments: { id: string; date: string; effect: number; note: string | null }[];
}

/** An imported account's last month-end balance in the cash sheet (SPEC v0.59). */
export interface SheetBalance {
  month: string;
  /** The sheet's own figure. */
  balance: number;
  /** What the first live month opens from instead, once corrected. */
  corrected: number | null;
  /** What the app has between that month's end and `date`: a balance on `date` means it was
   * `balance − flows` then. */
  flows: number;
}

// ---------- POST /api/accounts/:id/value (Reset balance) and its undo ----------

export const RESET_MODES = ['auto', 'opening'] as const;
export type ResetMode = (typeof RESET_MODES)[number];

/**
 * Reset balance: the account's right balance at the end of `date` (signed: a card's debt is
 * negative) and why. `auto` corrects the opening balance by the starting offset and records the
 * rest as one adjustment; `opening` corrects the starting balance by the whole difference (an
 * account never checked before, or a date in an imported month).
 */
export const ResetBalanceSchema = UpdateValueSchema.extend({
  mode: z.enum(RESET_MODES).default('auto'),
  /** `AccountBalanceAt.ledger` as the owner saw it: 409 when it no longer holds. */
  expectedLedger: MinorSchema.optional(),
});
export type ResetBalanceInput = z.input<typeof ResetBalanceSchema>;

/** The live starting balance of an imported account, as a reset sets it (SPEC v0.59). */
const StartCorrectionSchema = z.object({
  /** The imported month at whose end it holds; the next month opens from it. */
  month: MonthSchema,
  balance: MinorSchema,
  /** The corrected balance before the reset, or null when the sheet's figure held. */
  previous: MinorSchema.nullable(),
});
export type StartCorrection = z.infer<typeof StartCorrectionSchema>;

/** 201: what was recorded. */
export interface ResetBalanceResult {
  /** Added to the opening balance, signed; 0 when it didn't change. */
  openingChange: number;
  /** The opening balance now. */
  openingBalance: number;
  /** The imported account's live starting balance, when the reset set it. */
  start: StartCorrection | null;
  /** The adjustment, or null when the starting balance explained everything. */
  transaction: Transaction | null;
}

/**
 * Undo (204): the figures of ResetBalanceResult, with the transaction's id. 409 when the
 * adjustment was edited or deleted since, or the opening or the live starting balance changed.
 */
export const ResetBalanceUndoSchema = z
  .object({
    transactionId: IdSchema.nullable(),
    openingChange: MinorSchema,
    openingBalance: MinorSchema,
    start: StartCorrectionSchema.nullable().default(null),
  })
  .refine((v) => v.transactionId !== null || v.openingChange !== 0 || v.start !== null, {
    message: 'Nothing to undo',
  });
export type ResetBalanceUndo = z.input<typeof ResetBalanceUndoSchema>;

// ---------- PUT /api/months/:month/snapshots ----------

/**
 * Actual month-end balances, each with an optional source: `statement` for one taken from an
 * imported statement, `manual` when left out.
 */
export const MonthSnapshotsPutSchema = z.object({
  balances: z
    .array(
      z.object({
        accountId: IdSchema,
        balance: MinorSchema,
        source: z.enum(['manual', 'statement']).default('manual'),
      }),
    )
    .min(1, { message: 'Enter at least one balance' })
    .max(200),
});
export type MonthSnapshotsPut = z.input<typeof MonthSnapshotsPutSchema>;
