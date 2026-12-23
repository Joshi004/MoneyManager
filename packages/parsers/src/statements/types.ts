/**
 * The contract of statement import (SPEC §6.8, v0.54; Phases 11 and 12): what the reader and the
 * parsers produce, what matching takes and returns, and how the balance is explained. The
 * function types at the end of each section are the signatures each file implements, so the parts
 * can be built separately.
 *
 * Everywhere: money is integer minor units, dates are `YYYY-MM-DD`, and an amount without another
 * word is the signed effect on the statement's account (money in > 0, a card's debt < 0).
 */
import type {
  Account,
  AccountBalanceAt,
  Category,
  MonthListItem,
  PayeeCategory,
  StatementLine,
  StatementTransactionInput,
  Transaction,
  TransactionUpdate,
  TxnType,
} from '@mm/core';
import type { InboxAccount, InboxItem } from '../items';

// ---------- Reading a file (read.ts) ----------

/** Text exactly as the file holds it, a number, or null when empty. A real date is text `YYYY-MM-DD`. */
export type Cell = string | number | null;

/** One sheet. Parsers find rows by content, never by index: leading empty rows may be missing. */
export interface Table {
  name: string;
  rows: Cell[][];
}

export type StatementErrorCode =
  /** Over 5 MB, or over STATEMENT_ROWS_MAX rows. */
  | 'too_large'
  /** An Apple Numbers file. */
  | 'numbers'
  /** Password-protected Excel. */
  | 'password'
  | 'pdf'
  /** Not an Excel file, or a damaged one. */
  | 'not_excel'
  /** Excel, but no parser recognises it. */
  | 'unknown'
  /** Recognised, but a cell or a needed part (account, period, header) can't be read. */
  | 'unreadable'
  /** Recognised and read, but the figures don't add up. */
  | 'self_check';

/** Why a file can't be imported. `message` is the whole sentence shown to the owner. */
export class StatementError extends Error {
  readonly code: StatementErrorCode;
  /** Where in the statement: the 1-based position in `Table.rows`. */
  readonly row: number | undefined;

  constructor(code: StatementErrorCode, message: string, row?: number) {
    super(message);
    this.name = 'StatementError';
    this.code = code;
    this.row = row;
  }
}

/** Every sheet of the file, in order. Rejects with a StatementError. Loads SheetJS on first use. */
export type ReadTables = (bytes: Uint8Array) => Promise<Table[]>;

// ---------- Parsing (registry.ts, hdfc-bank.ts, …) ----------

/** Adding a bank or card adds its id here, its file and its entry in PARSERS. */
export type StatementParserId = 'axis-bank' | 'hdfc-bank' | 'hdfc-card' | 'mashreq' | 'sbi';

/** A key of BANK_ALIASES (match.ts), which holds what the owner may call that bank. */
export type StatementInstitution = 'axis' | 'hdfc' | 'mashreq' | 'sbi';

export type RowHint =
  'card_payment' | 'atm' | 'interest' | 'fees' | 'cashback' | 'refund' | 'fuel_waiver';

export interface StatementRow {
  /**
   * The fingerprint, unique in the statement and the same in every statement that has the row:
   * `date|amount|<balance, else time, else empty>|<refs[0], else the first 40 letters of the
   * description in lower case>|n`, where n counts rows with the same first four parts, from 1, in
   * the order of `rows`. At most 200 characters. Built from these parsed values only, so `.xls`
   * and `.xlsx` copies agree.
   */
  key: string;
  /** The booking date. */
  date: string;
  valueDate: string | null;
  /** When the money was spent, if the bank prints it (Mashreq card spends). */
  purchaseDate: string | null;
  /** `HH:MM`; a printed 00:00 is null (HDFC card). */
  time: string | null;
  /** Never 0. */
  amount: number;
  /** The running balance after the row; null on cards. */
  balance: number | null;
  /** The bank's text, with broken words joined and spaces collapsed. Not cut. */
  description: string;
  /** Every bank reference in the row, in `statementRef` form (core), the row's own first. */
  refs: string[];
  /** The shop, for a card or UPI spend, before `cleanMerchant`. */
  merchant: string | null;
  /** The person or company on the other side, as printed. */
  party: string | null;
  /**
   * The other account as printed: its last digits (`card` when they are a card's) and its bank as
   * a BANK_ALIASES key. Whether it is the owner's is decided in matching.
   */
  counter: { digits?: string; bank?: string; card?: boolean } | null;
  hint: RowHint | null;
  /** A spend in another currency: what the merchant charged (> 0). */
  original: { amount: number; currency: string } | null;
}

export interface ParsedStatement {
  parserId: StatementParserId;
  parserVersion: number;
  institution: StatementInstitution;
  kind: 'bank' | 'card';
  currency: string;
  /** The last 4 digits of the account or card. */
  digits: string;
  /** The days covered, both included. */
  from: string;
  to: string;
  /** The balance before the first row and after the last, exact even where the bank rounds. */
  opening: number;
  closing: number;
  /** A balance the bank prints for a day after `to` (SBI's "Clear Balance"); else null. */
  asOf: { date: string; balance: number } | null;
  /** Banks: oldest first. Cards: the file's order. */
  rows: StatementRow[];
  /** `chain`: only the running balances could be checked, the bank prints no totals (Mashreq, Axis). */
  check: 'full' | 'chain';
}

export interface StatementParser {
  id: StatementParserId;
  /** Raised when a change alters what the parser returns. */
  version: number;
  /** As shown, e.g. "HDFC credit card". */
  label: string;
  /** Bank name or layout markers, and the exact header row. Never throws. */
  detect(table: Table): boolean;
  /** Runs the self-check too: what it returns adds up. Throws a StatementError. */
  parse(table: Table): ParsedStatement;
}

/** The first sheet exactly one parser recognises, else null. */
export type DetectParser = (
  tables: readonly Table[],
) => { parser: StatementParser; table: Table } | null;

/** Read, detect and parse a file. Rejects with a StatementError. */
export type ReadStatement = (bytes: Uint8Array) => Promise<ParsedStatement>;

// ---------- The account (match.ts) ----------

/** An own account, closed ones included, as matching needs it. */
export type StatementAccount = InboxAccount &
  Pick<Account, 'openingDate' | 'closedOn' | 'hideBalance'>;

export interface StatementAccountMatch {
  /** The account whose digits, bank, kind and currency fit, when there is exactly one. */
  accountId: string | null;
  /** Active accounts of the statement's kind and currency to pick from (the match included). */
  candidates: string[];
}
export type MatchStatementAccount = (
  statement: Pick<ParsedStatement, 'institution' | 'kind' | 'currency' | 'digits'>,
  accounts: readonly StatementAccount[],
) => StatementAccountMatch;

// ---------- Matching (match.ts) ----------

/** A transaction as matching needs it: any row of GET /api/transactions. */
export type LedgerTransaction = Pick<
  Transaction,
  | 'id'
  | 'date'
  | 'type'
  | 'status'
  | 'accountId'
  | 'counterAccountId'
  | 'currency'
  | 'amount'
  | 'counterAmount'
  | 'originalAmount'
  | 'originalCurrency'
  | 'amountIsEstimate'
  | 'isAdjustment'
  | 'merchant'
  | 'note'
  | 'refNo'
  | 'deletedAt'
>;

/** From GET /api/months. A month not listed is open and live. */
export type StatementMonth = Pick<MonthListItem, 'month' | 'status' | 'kind'>;

export type StatementCategory = Pick<Category, 'id' | 'name' | 'parentId' | 'kind' | 'archivedAt'>;

/**
 * The days to load transactions for, on every account: 10 days (the reference window) around the
 * statement's period, starting no earlier than the first month that isn't imported. Null when the
 * whole period is imported: there is nothing to match.
 */
export type LedgerWindow = (
  statement: Pick<ParsedStatement, 'from' | 'to'>,
  months: readonly StatementMonth[],
) => { from: string; to: string } | null;

export interface ReconcileInput {
  statement: ParsedStatement;
  /** The statement's account. */
  account: StatementAccount;
  /** Every own account, `account` and closed ones included. */
  accounts: readonly StatementAccount[];
  /** The transactions of every account in the LedgerWindow; only confirmed, live ones count. */
  ledger: readonly LedgerTransaction[];
  /** The pending items of `buildInbox`. */
  inboxItems: readonly InboxItem[];
  /** GET /api/statements/lines for this account and period. */
  lines: readonly StatementLine[];
  months: readonly StatementMonth[];
  categories: readonly StatementCategory[];
  payeeCategories: readonly PayeeCategory[];
}

/**
 * What a row would be recorded as, seen from the statement's account: the row gives the amount
 * and the direction, so only the rest can be edited. `statementTransaction` makes the
 * transaction. Text fields already fit the API's limits.
 */
export interface StatementDraft {
  /** `investment` and `redemption` only through Add, with their holding. */
  type: TxnType;
  /** The transaction's date (purchase or booking, SPEC §6.8). */
  date: string;
  /** Transfers: the other own account; null when it isn't known. Null on other types. */
  otherAccountId: string | null;
  /** A transfer to or from another currency: the other account's amount (> 0), else null. */
  otherAmount: number | null;
  categoryId: string | null;
  merchant: string | null;
  note: string | null;
  refNo: string | null;
  originalAmount: number | null;
  originalCurrency: string | null;
}

/** What keeps a draft from being added. A row is ticked by default when nothing is missing. */
export type DraftMissing =
  /** An expense, income or refund without a category ("Category?"). */
  | 'category'
  /** A transfer without its other account ("Account?"). */
  | 'account'
  /** A transfer between currencies without the other side's amount. */
  | 'otherAmount'
  /** An investment or redemption: "Add with its holding" opens Add. */
  | 'holding';

/** When and where an Inbox item's payment happened, kept when it is confirmed. */
export interface InboxPlace {
  occurredAt: string | null;
  utcOffset: number | null;
  latitude: number | null;
  longitude: number | null;
}

/** One statement row with its state. Transactions are given by id (in `ledger`). */
export type ReconciledRow =
  /** Already in the app. `line`: handled by an earlier import, so it isn't sent again. */
  | {
      state: 'matched';
      row: StatementRow;
      transactionId: string;
      by: 'line' | 'reference' | 'amount';
    }
  | { state: 'new'; row: StatementRow; draft: StatementDraft; missing: DraftMissing[] }
  /** Waiting in the Inbox: Add confirms `messageIds` with the bank's amount. */
  | {
      state: 'inbox';
      row: StatementRow;
      /** InboxItem.key, for the item's messages and decision log. */
      itemKey: string;
      messageIds: string[];
      draft: StatementDraft;
      missing: DraftMissing[];
      place: InboxPlace;
    }
  /** An estimated amount the bank charged differently: `patch` is the PATCH that corrects it. */
  | {
      state: 'estimate';
      row: StatementRow;
      transactionId: string;
      /** The transaction's effect on this account as recorded (the row has the bank's). */
      appAmount: number;
      patch: Pick<TransactionUpdate, 'amount' | 'counterAmount' | 'amountIsEstimate'>;
    }
  /**
   * The same effect 3–7 days apart, or nearer with references of one kind that differ (v0.55):
   * Same transaction (sent as a match) or Add as new (`draft`).
   */
  | {
      state: 'possible';
      row: StatementRow;
      transactionId: string;
      draft: StatementDraft;
      missing: DraftMissing[];
    }
  /** Only the other own account's half is recorded: `patch` turns it into the transfer. */
  | {
      state: 'other_side';
      row: StatementRow;
      transactionId: string;
      /** The other own account. */
      otherAccountId: string;
      patch: Pick<
        TransactionUpdate,
        'type' | 'accountId' | 'counterAccountId' | 'amount' | 'counterAmount' | 'categoryId'
      >;
    }
  /** Never offered (SPEC §6.8 "Closed months"). */
  | {
      state: 'closed';
      row: StatementRow;
      reason: 'imported' | 'locked' | 'before_start';
      month: string;
      /** In a locked live month: the transaction it matches, or null ("Not recorded"). */
      transactionId: string | null;
    };
export type RowState = ReconciledRow['state'];

/** A transaction of this account in the period, in an open live month, that no row matches. */
export interface AppOnlyTransaction {
  transactionId: string;
  date: string;
  effect: number;
  /** Dated in the last 4 days of the period (`to` and the 3 days before). */
  mayPostLater: boolean;
}

export interface Reconciliation {
  /** One per statement row, in the statement's order. */
  rows: ReconciledRow[];
  /** Newest first. Adjustments are never listed. */
  appOnly: AppOnlyTransaction[];
}

export type Reconcile = (input: ReconcileInput) => Reconciliation;

// ---------- Drafts (draft.ts) ----------

/** What a draft still needs, also after an edit in the review. */
export type MissingFromDraft = (
  draft: StatementDraft,
  account: StatementAccount,
  accounts: readonly StatementAccount[],
) => DraftMissing[];

/**
 * The transaction a complete draft is saved as; its effect on `account` is `row.amount`. For a
 * transfer into the account, the other account is the source. Throws when something is missing.
 * An Inbox row's `place` is added by the caller.
 */
export type StatementTransaction = (
  row: StatementRow,
  draft: StatementDraft,
  account: StatementAccount,
  accounts: readonly StatementAccount[],
  /** A UUIDv7. */
  id: string,
) => StatementTransactionInput;

// ---------- Explaining the balance (align.ts) ----------

/** The day and the bank's balance to compare: `asOf` when it is later than `to`, else `closing`. */
export interface ComparePoint {
  date: string;
  balance: number;
  source: 'closing' | 'as_of';
}
export type ComparePointOf = (
  statement: Pick<ParsedStatement, 'to' | 'closing' | 'asOf'>,
) => ComparePoint;

export interface AlignInput {
  statement: ParsedStatement;
  account: StatementAccount;
  reconciliation: Reconciliation;
  /** GET /api/accounts/:id/balance on the ComparePoint's date. */
  balance: AccountBalanceAt;
  /**
   * With a point after the period (`as_of`): the app's balance on the statement's last day
   * (`ledger` of the same endpoint). Null when the point is that day.
   */
  endLedger: number | null;
  /** The ledger given to `reconcile`, for matched transactions dated after that day. */
  ledger: readonly LedgerTransaction[];
  /** The keys of the rows ticked in the review: `afterAdding` counts these only. */
  selected: ReadonlySet<string>;
}

export type AlignLineKind =
  /** Rows not in the app and not in a closed month: new, inbox, possible, other_side. */
  | 'rows_to_add'
  /** Estimates against the bank's amounts. */
  | 'amounts_to_correct'
  /** The app-only transactions up to the day, taken out. */
  | 'app_only'
  /** Matched rows whose transaction is dated after the day, so the app counts them later. */
  | 'dated_later'
  /**
   * The starting balance is off: `−startOffset`, less what the other lines already explain in
   * the anchor's month or before it (adding those rows shrinks the offset).
   */
  | 'starting_balance'
  /**
   * The cash sheet's last month-end figure isn't the bank's (SPEC v0.59): only while no live month
   * has checked the account, and only when the statement has the bank's figure for that day.
   */
  | 'sheet_balance'
  /** With an `as_of` point: what moved after the period, less what the app has for those days. */
  | 'after_period';

export interface AlignLine {
  kind: AlignLineKind;
  /** Signed: what the line moves the app's balance by to reach the bank's. Never 0. */
  amount: number;
  /** How many rows or transactions; 0 for the lines that aren't about any. */
  count: number;
}

export interface Alignment {
  point: ComparePoint;
  /** `balance.ledger`. */
  app: number;
  /** `point.balance − app`; always the sum of the lines and `unexplained`. */
  difference: number;
  /** In AlignLineKind's order, without zero lines. */
  lines: AlignLine[];
  /** What no line explains: what Reset balance records as unaccounted, unless the start is off. */
  unexplained: number;
  /** `app` once the ticked rows are added. */
  afterAdding: number;
  /**
   * The balance to prefill Reset balance with: the bank's, less what the lines about rows and
   * transactions explain, and less what moved after the period. So a reset records the starting
   * balance and the unexplained part only: a row added later, or a payment that posts later, isn't
   * counted twice.
   */
  resetTo: number;
  /**
   * Rows or transactions of the anchor's month or before it are still to settle: until then the
   * starting balance can't be told from them, and a reset would split the difference wrongly.
   */
  unsettledBefore: boolean;
  /** App-only transactions that may post later ("Matches once 2 recent payments post"). */
  mayPostCount: number;
}

export type Align = (input: AlignInput) => Alignment;

/**
 * The bank's balance at the end of a day, or null for a day the statement can't tell: before the
 * day before `from`, or after `to`. For a month's closing balance, and to check an earlier one.
 */
export type StatementBalanceOn = (
  statement: Pick<ParsedStatement, 'from' | 'to' | 'opening' | 'rows'>,
  date: string,
) => number | null;
