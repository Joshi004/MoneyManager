/**
 * The statement review (SPEC §6.8 "The review", Phase 11f), without its screen: what a statement
 * and the app's data become (`buildReview`), what the owner's choices make of each row
 * (`viewReview`), and Add with its Undo (`addTicked`, `undoAdd`), which survive a failure in the
 * middle without recording anything twice.
 *
 * Imports `@mm/parsers`, so only the lazy /statements page may import this file.
 */
import {
  INBOX_BATCH_MAX,
  STATEMENT_BATCH_MAX,
  STATEMENT_REF_MAX,
  STATEMENT_TEXT_MAX,
  isValidDate,
  monthOf,
  newId,
  todayLocal,
  type Category,
  type InboxConfirm,
  type StatementImportInput,
  type StatementImportPost,
  type StatementImportRow,
  type StatementTransactionInput,
  type Transaction,
  type TransactionUpdate,
} from '@mm/core';
import { buildInbox, type InboxItem } from '@mm/parsers';
import {
  StatementError,
  matchesToSend,
  missingFromDraft,
  reconcile,
  statementTransaction,
  type DraftMissing,
  type ParsedStatement,
  type Reconciliation,
  type ReconciledRow,
  type StatementDraft,
  type StatementRow,
} from '@mm/parsers/statements';
import type { AccountWithBalance, StatementReviewData } from '@/data';
import { ApiError } from '@/data/api';
import { itemEvent } from './inbox';
import { monthLabel, monthShortName, shortDate } from './dates';
import type { RowTxn } from './transaction-row';

// ---------- The statement against the app ----------

export interface Review {
  statement: ParsedStatement;
  account: AccountWithBalance;
  accounts: AccountWithBalance[];
  categories: Category[];
  /** The transactions given to matching, by id. A match from an earlier import may be missing. */
  ledger: ReadonlyMap<string, Transaction>;
  items: ReadonlyMap<string, InboxItem>;
  /** Why a date takes no new transaction here, or null: its month, or the account's start. */
  dateProblem: (date: string) => string | null;
  reconciliation: Reconciliation;
}

export function buildReview(
  statement: ParsedStatement,
  accountId: string,
  data: StatementReviewData,
): Review | null {
  const { accounts, categories, months, inbox, ledger, lines } = data;
  const account = accounts.find((a) => a.id === accountId);
  if (!account) return null;
  const { payeeCategories } = inbox;
  const items = buildInbox({
    messages: inbox.messages,
    accounts,
    categories,
    payeeCategories,
  }).items.filter((i) => i.messageIds.length > 0);
  return {
    statement,
    account,
    accounts,
    categories,
    ledger: new Map(ledger.map((t) => [t.id, t])),
    items: new Map(items.map((i) => [i.key, i])),
    dateProblem: (date) => {
      if (!isValidDate(date)) return 'Choose a date';
      if (date > todayLocal()) return 'Choose today or an earlier date';
      if (date < account.openingDate) return `Opened on ${shortDate(account.openingDate)}`;
      const month = months.find((m) => m.month === monthOf(date));
      if (month?.kind === 'snapshot_only') return `${monthLabel(month.month)} was imported`;
      return month?.status === 'locked' ? `${monthLabel(month.month)} is locked` : null;
    },
    reconciliation: reconcile({
      statement,
      account,
      accounts,
      ledger,
      inboxItems: items,
      lines,
      months,
      categories,
      payeeCategories,
    }),
  };
}

// ---------- The owner's choices ----------

/** What to do with a row To check: `correct` is the edit offered (the bank's amount, a transfer). */
export type Decision = 'same' | 'new' | 'correct';

/** By StatementRow.key, so they stay when the data behind the review is read again. */
export interface Choices {
  edits: Readonly<Record<string, Partial<StatementDraft>>>;
  unticked: Readonly<Record<string, boolean>>;
  decisions: Readonly<Record<string, Decision>>;
}
export const NO_CHOICES: Choices = { edits: {}, unticked: {}, decisions: {} };

/** Whether leaving would lose something: a choice for a row that is still open. */
export const hasOpenChoices = (c: Choices, view: Pick<ReviewView, 'toAdd' | 'toCheck'>) =>
  [...view.toAdd, ...view.toCheck].some(
    ({ key }) => c.edits[key] || c.unticked[key] || c.decisions[key],
  );

/** The draft with the owner's changes, holding only what its type records. */
export function withEdits(draft: StatementDraft, edits: Partial<StatementDraft> = {}) {
  const d: StatementDraft = { ...draft, ...edits };
  if (d.type === 'transfer') {
    return { ...d, categoryId: null, merchant: null, originalAmount: null, originalCurrency: null };
  }
  return {
    ...d,
    otherAccountId: null,
    otherAmount: null,
    categoryId: takesCategory(d.type) ? d.categoryId : null,
  };
}

const takesCategory = (type: StatementDraft['type']) =>
  type === 'expense' || type === 'income' || type === 'refund';

/** What changes with the type: the category stays while it fits, else the suggestion's returns. */
export function editType(
  now: StatementDraft,
  suggested: StatementDraft,
  type: StatementDraft['type'],
): Partial<StatementDraft> {
  const fits =
    takesCategory(now.type) &&
    takesCategory(type) &&
    (now.type === 'income') === (type === 'income');
  if (fits) return { type, categoryId: now.categoryId };
  return { type, categoryId: type === suggested.type ? suggested.categoryId : null };
}

type Offered = Extract<ReconciledRow, { state: 'new' | 'inbox' }>;
type Checked = Extract<ReconciledRow, { state: 'estimate' | 'possible' | 'other_side' }>;

export interface ViewRow<R extends ReconciledRow = ReconciledRow> {
  key: string;
  r: R;
  /** With the owner's changes; null for a row that becomes no new transaction. */
  draft: StatementDraft | null;
  missing: DraftMissing[];
  decision: Decision | null;
  /** Part of the next Add. */
  ticked: boolean;
}

export interface ReviewView {
  /** Each newest first. */
  toAdd: ViewRow<Offered>[];
  toCheck: ViewRow<Checked>[];
  matched: Extract<ReconciledRow, { state: 'matched' }>[];
  closed: Extract<ReconciledRow, { state: 'closed' }>[];
  appOnly: Reconciliation['appOnly'];
  ticked: ViewRow<Offered | Checked>[];
}

const newestFirst = <T>(rows: readonly T[], dateOf: (row: T) => string): T[] =>
  [...rows].reverse().sort((a, b) => dateOf(b).localeCompare(dateOf(a)));

/**
 * The review as shown: the rows in their groups, with the owner's choices. A row in `saved` was
 * recorded a moment ago, whatever the data (still being read again) says.
 */
export function viewReview(
  review: Review,
  choices: Choices,
  saved?: Pick<AddSession, 'saved' | 'ids'>,
): ReviewView {
  const { account, accounts, reconciliation } = review;
  const view: ReviewView = {
    toAdd: [],
    toCheck: [],
    matched: [],
    closed: [],
    appOnly: reconciliation.appOnly,
    ticked: [],
  };
  for (const r of reconciliation.rows) {
    const { key } = r.row;
    if (r.state !== 'matched' && saved?.saved.includes(key)) {
      const transactionId = 'transactionId' in r ? r.transactionId : null;
      const id = saved.ids[key] ?? transactionId ?? '';
      view.matched.push({ state: 'matched', row: r.row, transactionId: id, by: 'line' });
      continue;
    }
    const decision = choices.decisions[key] ?? null;
    switch (r.state) {
      case 'matched':
        view.matched.push(r);
        break;
      case 'closed':
        view.closed.push(r);
        break;
      case 'new':
      case 'inbox': {
        const draft = withEdits(r.draft, choices.edits[key]);
        const missing = missingFromDraft(draft, account, accounts);
        const ticked = missing.length === 0 && !choices.unticked[key];
        view.toAdd.push({ key, r, draft, missing, decision: null, ticked });
        break;
      }
      case 'possible': {
        const draft = withEdits(r.draft, choices.edits[key]);
        const missing = missingFromDraft(draft, account, accounts);
        const ticked = decision === 'same' || (decision === 'new' && missing.length === 0);
        view.toCheck.push({ key, r, draft, missing, decision, ticked });
        break;
      }
      case 'estimate':
      case 'other_side':
        view.toCheck.push({
          key,
          r,
          draft: null,
          missing: [],
          decision,
          ticked: decision === 'correct',
        });
    }
  }
  view.toAdd = newestFirst(view.toAdd, (v) => v.draft?.date ?? v.r.row.date);
  view.toCheck = newestFirst(view.toCheck, (v) => v.r.row.date);
  view.matched = newestFirst(view.matched, (r) => r.row.date);
  view.closed = newestFirst(view.closed, (r) => r.row.date);
  view.ticked = [...view.toAdd, ...view.toCheck].filter((v) => v.ticked);
  return view;
}

/**
 * For the balance (`align`): the matching with the owner's "Same transaction" applied, and the
 * keys of the rows whose Add changes the balance. A possible match that isn't decided counts as
 * the same payment too: it probably is, and listed as both a row to add and a transaction not on
 * the statement it would only add two lines that cancel out.
 */
export function forAlign(review: Review, view: ReviewView) {
  const same = new Set(
    view.toCheck.filter((v) => v.r.state === 'possible' && v.decision !== 'new').map((v) => v.key),
  );
  const rows = review.reconciliation.rows.map((r): ReconciledRow =>
    r.state === 'possible' && same.has(r.row.key)
      ? { state: 'matched', row: r.row, transactionId: r.transactionId, by: 'amount' }
      : r,
  );
  return {
    reconciliation: { ...review.reconciliation, rows },
    selected: new Set(view.ticked.filter((v) => !same.has(v.key)).map((v) => v.key)),
  };
}

/** The rows still without a category, by the kind of category they take. */
export function withoutCategory(rows: readonly ViewRow[]) {
  const keysOf = (income: boolean) =>
    rows
      .filter((v) => v.missing.includes('category') && (v.draft?.type === 'income') === income)
      .map((v) => v.key);
  return { expense: keysOf(false), income: keysOf(true) };
}

/** Money out and in (both ≥ 0) of the ticked rows that become transactions. */
export function tickedTotals(view: ReviewView) {
  let out = 0;
  let received = 0;
  for (const v of view.ticked) {
    if (v.decision === 'same' || v.r.state === 'estimate') continue;
    const { amount } = v.r.row;
    if (amount < 0) out -= amount;
    else received += amount;
  }
  return { out, received };
}

/** A draft as the ledger row it becomes: the same sides and amounts as `statementTransaction`. */
export function rowFromStatement(
  row: StatementRow,
  draft: StatementDraft,
  account: { id: string; currency: string },
  accounts: readonly { id: string; currency: string }[],
): RowTxn {
  const amount = Math.abs(row.amount);
  const shared: RowTxn = {
    type: draft.type,
    date: draft.date,
    accountId: account.id,
    counterAccountId: null,
    currency: account.currency,
    amount,
    counterAmount: null,
    categoryId: draft.categoryId,
    merchant: draft.merchant,
    note: draft.note,
    occurredAt: null,
    utcOffset: null,
    originalAmount: draft.originalAmount,
    originalCurrency: draft.originalCurrency,
    amountIsEstimate: false,
    instrumentId: null,
    folioId: null,
    quantity: null,
    labels: [],
    source: 'statement',
  };
  if (draft.type !== 'transfer') return shared;
  const other = accounts.find((a) => a.id === draft.otherAccountId);
  const otherAmount = other && other.currency !== account.currency ? draft.otherAmount : null;
  if (row.amount < 0)
    return { ...shared, counterAccountId: other?.id ?? null, counterAmount: otherAmount };
  const into = { ...shared, accountId: other?.id ?? '', counterAccountId: account.id };
  return other && otherAmount !== null
    ? { ...into, currency: other.currency, amount: otherAmount, counterAmount: amount }
    : into;
}

// ---------- Words ----------

/** Why a file was refused, and what to do next. The parsers' messages are whole sentences. */
export function refusalOf(e: unknown): { message: string; next: string | null } {
  if (!(e instanceof StatementError))
    return {
      message: "The file couldn't be opened.",
      next: 'Check your connection and choose it again.',
    };
  const figures = e.code === 'self_check' || e.code === 'unreadable';
  return {
    message: e.message,
    next: figures
      ? 'Download it from your bank again, or try another period. You can still add what is missing by hand.'
      : null,
  };
}

/** The file's hash, which recognises the same file in a later import. */
export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

const day = (date: string) => String(Number(date.slice(8, 10)));

/** "1 – 22 Dec 2026", "16 Nov – 15 Dec 2025", "16 Dec 2025 – 15 Jan 2026". */
export function periodText(from: string, to: string): string {
  if (from === to) return shortDate(to);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${day(from)} – ${shortDate(to)}`;
  if (from.slice(0, 4) === to.slice(0, 4))
    return `${day(from)} ${monthShortName(from)} – ${shortDate(to)}`;
  return `${shortDate(from)} – ${shortDate(to)}`;
}

const rowsText = (n: number) => (n === 1 ? '1 row' : `${n} rows`);

/** Where the rows that aren't offered are. Rows from before the account's start have no closed month. */
export const closedWhere = (closed: ReviewView['closed']) =>
  closed.some((r) => r.reason === 'before_start') ? 'not offered' : 'in closed months';

/** "9 rows · 3 already in the app · 5 to add · 1 to check". */
export function countsText(view: ReviewView): string {
  const { matched, toAdd, toCheck, closed } = view;
  const total = matched.length + toAdd.length + toCheck.length + closed.length;
  return [
    rowsText(total),
    matched.length > 0 ? `${matched.length} already in the app` : null,
    toAdd.length > 0 ? `${toAdd.length} to add` : null,
    toCheck.length > 0 ? `${toCheck.length} to check` : null,
    closed.length > 0 ? `${closed.length} ${closedWhere(closed)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What the button records: "Add 5", "Add 5, save 2 changes", "Save 1 change". */
export function addLabel(ticked: readonly ViewRow[]): string {
  const changes = ticked.filter((v) => v.decision === 'same' || v.decision === 'correct').length;
  const adds = ticked.length - changes;
  const save = `${changes} ${changes === 1 ? 'change' : 'changes'}`;
  if (changes === 0) return `Add ${adds}`;
  return adds === 0 ? `Save ${save}` : `Add ${adds}, save ${save}`;
}

/** Nothing to add and nothing to check: why, as a result and not as an error. */
export function nothingToAdd(
  view: ReviewView,
  statement: Pick<ParsedStatement, 'from' | 'to'>,
): { title: string; detail: string | null } | null {
  if (view.toAdd.length > 0 || view.toCheck.length > 0) return null;
  const matched = view.matched.length;
  const closed = view.closed.length;
  if (matched + closed === 0)
    return { title: 'Nothing to add', detail: 'This statement has no transactions.' };
  if (closed === 0) {
    const title =
      matched === 1
        ? 'The only row is already in the app'
        : `All ${matched} rows are already in the app`;
    return { title, detail: null };
  }
  const reasons = new Set(view.closed.map((r) => r.reason));
  const why = [
    reasons.has('imported')
      ? 'Months imported from the cash sheet already count their spending.'
      : null,
    reasons.has('locked') ? 'A locked month takes no new transactions.' : null,
    reasons.has('before_start') ? 'Rows before the account starts in the app are left out.' : null,
  ].filter(Boolean);
  if (matched === 0)
    return {
      title: reasons.has('before_start')
        ? 'Nothing to add'
        : `${periodText(statement.from, statement.to)} is closed. Nothing to add.`,
      detail: why.join(' '),
    };
  return {
    title: 'Nothing to add',
    detail: [
      `${rowsText(matched)} already in the app, ${closed} ${closedWhere(view.closed)}.`,
      ...why,
    ].join(' '),
  };
}

/** Why a closed row isn't offered. */
export function closedText(r: Extract<ReconciledRow, { state: 'closed' }>): string {
  const month = monthLabel(r.month);
  if (r.reason === 'imported') return `${month} was imported from the cash sheet`;
  if (r.reason === 'before_start') return 'Before the account starts in the app';
  return r.transactionId ? `In the app; ${month} is locked` : `Not recorded; ${month} is locked`;
}

/** "5 added and 2 changes saved". */
export function doneText(s: AddSession): string {
  const adds = s.added.length + s.confirmed.length;
  const changes = s.saved.length - adds;
  const parts = [
    adds > 0 ? `${adds} added` : null,
    changes > 0 ? `${changes} ${changes === 1 ? 'change' : 'changes'} saved` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' and ') : 'Everything was already in the app';
}

// ---------- Add ----------

/** What a ticked row does, before its id is known. Compared with JSON to see a change. */
export type RowAction = { key: string; row: StatementRow } & (
  | { kind: 'add'; transaction: Omit<StatementTransactionInput, 'id'> }
  | {
      kind: 'confirm';
      transaction: Omit<StatementTransactionInput, 'id'>;
      place: Extract<ReconciledRow, { state: 'inbox' }>['place'];
      messageIds: string[];
      itemKey: string;
    }
  | { kind: 'same'; transactionId: string }
  | { kind: 'correct'; transactionId: string; patch: TransactionUpdate }
);

/** What Add will do, from the rows as they are on the screen. */
export function actionsOf(review: Review, view: ReviewView): RowAction[] {
  const { account, accounts } = review;
  return view.ticked.map(({ key, r, draft, decision }): RowAction => {
    const { row } = r;
    if (r.state === 'estimate' || r.state === 'other_side')
      return { kind: 'correct', key, row, transactionId: r.transactionId, patch: r.patch };
    if (r.state === 'possible' && decision === 'same')
      return { kind: 'same', key, row, transactionId: r.transactionId };
    const { id: _, ...transaction } = statementTransaction(row, draft!, account, accounts, '');
    if (r.state !== 'inbox') return { kind: 'add', key, row, transaction };
    const { place, messageIds, itemKey } = r;
    return { kind: 'confirm', key, row, transaction, place, messageIds, itemKey };
  });
}

interface Correction {
  transactionId: string;
  /** What Undo puts back. */
  before: TransactionUpdate;
  /** The transaction's `updatedAt` once corrected: Undo leaves one changed since alone. */
  updatedAt: string | null;
}

/**
 * One import, from the first press of Add to its Undo. It keeps its ids through a failure, so a
 * request whose answer was lost is recognised and never recorded a second time.
 */
export interface AddSession {
  importId: string;
  /** By row key: the id its transaction gets. */
  ids: Readonly<Record<string, string>>;
  /** By row key: sent, so it may be stored even when no answer came. */
  sent: Readonly<Record<string, RowAction['kind']>>;
  /** Keys of the rows recorded, whatever they did. */
  saved: readonly string[];
  /** Ids of the transactions added, and of those confirmed from the Inbox. */
  added: readonly string[];
  confirmed: readonly string[];
  /** By row key. */
  corrections: Readonly<Record<string, Correction>>;
  /** An import request went out: there may be something to undo there. */
  posted: boolean;
}

export const newSession = (): AddSession => ({
  importId: newId(),
  ids: {},
  sent: {},
  saved: [],
  added: [],
  confirmed: [],
  corrections: {},
  posted: false,
});

export interface AddRequests {
  /** The app's data read again, matched to the same statement. */
  refresh: () => Promise<Review>;
  confirm: (input: { items: InboxConfirm[] }) => Promise<unknown>;
  correct: (id: string, patch: TransactionUpdate) => Promise<Transaction>;
  send: (post: StatementImportPost) => Promise<unknown>;
}

export type AddResult =
  | { status: 'done'; session: AddSession }
  /** Nothing (more) was sent: a ticked row isn't what the owner saw any more. */
  | { status: 'changed'; session: AddSession }
  | {
      status: 'failed';
      session: AddSession;
      message: string;
      /** The row the server refused, when it said which. */
      key: string | null;
    };

const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/** The row an import request was refused for: its `field` is `rows.N…`. */
function refusedRow(e: unknown, keys: readonly string[]): string | null {
  const n = e instanceof ApiError ? /^rows\.(\d+)/.exec(e.field ?? '')?.[1] : undefined;
  return n === undefined ? null : (keys[Number(n)] ?? null);
}

const rowOf = (review: Review, key: string) =>
  review.reconciliation.rows.find((r) => r.row.key === key);

function markSaved(s: AddSession, key: string, updatedAt: string | null = null): AddSession {
  if (s.saved.includes(key)) return s;
  const next = { ...s, saved: [...s.saved, key] };
  const id = s.ids[key];
  if (s.sent[key] === 'add' && id) return { ...next, added: [...s.added, id] };
  if (s.sent[key] === 'confirm' && id) return { ...next, confirmed: [...s.confirmed, id] };
  const correction = s.corrections[key];
  if (!correction) return next;
  return { ...next, corrections: { ...s.corrections, [key]: { ...correction, updatedAt } } };
}

/** Rows sent without an answer that turn out to be stored: matched to the transaction we made. */
function adopt(s: AddSession, review: Review): AddSession {
  let next = s;
  for (const [key, kind] of Object.entries(s.sent)) {
    const r = rowOf(review, key);
    if (r?.state !== 'matched') continue;
    const ours =
      kind === 'correct' ? s.corrections[key]?.transactionId : (s.ids[key] ?? r.transactionId);
    if (r.transactionId !== ours) continue;
    next = markSaved(next, key, review.ledger.get(r.transactionId)?.updatedAt ?? null);
  }
  return next;
}

/** The import row: what is sent of a statement row, besides what it becomes. */
const lineOf = (row: StatementRow) => ({
  fingerprint: row.key,
  date: row.date,
  amount: row.amount,
  balance: row.balance,
  description: row.description.trim().slice(0, STATEMENT_TEXT_MAX).trim(),
  refNo: row.refs[0]?.slice(0, STATEMENT_REF_MAX) ?? null,
});

export const importHead = (
  { statement, account }: Pick<Review, 'statement' | 'account'>,
  id: string,
  fileHash: string,
): StatementImportInput => ({
  id,
  accountId: account.id,
  parser: statement.parserId,
  parserVersion: statement.parserVersion,
  fileHash,
  from: statement.from,
  to: statement.to,
  opening: statement.opening,
  closing: statement.closing,
  rowCount: statement.rows.length,
});

/**
 * Records the ticked rows: Inbox items first (confirmed as themselves), then corrections, then
 * the new rows, 25 at a time. The app's data is read again first; a row recorded meanwhile is
 * left out, and one that would now become something else stops everything (`changed`).
 *
 * After a failure what was saved stays, and calling it again with the returned session goes on
 * with the rest: a row whose answer was lost is found in the fresh data (at once, or by the next
 * call) and not sent again.
 */
export async function addTicked({
  shown,
  planAgain,
  session,
  fileHash,
  api,
  onProgress,
}: {
  /** The actions of the rows on the screen. */
  shown: readonly RowAction[];
  /** The actions of the same choices over fresh data. */
  planAgain: (review: Review) => RowAction[];
  session: AddSession;
  fileHash: string;
  api: AddRequests;
  /** After every step, with what is recorded so far. */
  onProgress: (session: AddSession) => void;
}): Promise<AddResult> {
  let s = session;
  const update = (next: AddSession) => {
    s = next;
    onProgress(s);
  };
  /** An answer can be lost after the server stored the rows: look before saying what failed. */
  const failed = async (e: unknown, key: string | null = null): Promise<AddResult> => {
    try {
      update(adopt(s, await api.refresh()));
    } catch {
      // Still no connection: a later Add finds out.
    }
    const recorded = shown.every((a) => s.saved.includes(a.key));
    return recorded
      ? { status: 'done', session: s }
      : { status: 'failed', session: s, message: message(e), key };
  };
  /** What is left to do as shown, or null when a row changed. */
  const left = (review: Review): RowAction[] | null => {
    const now = new Map(planAgain(review).map((a) => [a.key, JSON.stringify(a)]));
    const todo: RowAction[] = [];
    for (const a of shown) {
      if (s.saved.includes(a.key) || rowOf(review, a.key)?.state === 'matched') continue;
      if (now.get(a.key) !== JSON.stringify(a)) return null;
      todo.push(a);
    }
    return todo;
  };

  let review: Review;
  try {
    review = await api.refresh();
  } catch (e) {
    return { status: 'failed', session: s, message: message(e), key: null };
  }
  update(adopt(s, review));
  const todo = left(review);
  if (!todo) return { status: 'changed', session: s };
  const ids = { ...s.ids };
  for (const a of todo) if (a.kind === 'add' || a.kind === 'confirm') ids[a.key] ??= newId();
  update({ ...s, ids });
  const sending = (list: readonly RowAction[]) =>
    update({ ...s, sent: { ...s.sent, ...Object.fromEntries(list.map((a) => [a.key, a.kind])) } });

  // 1. Items waiting in the Inbox.
  const confirms = todo.filter((a) => a.kind === 'confirm');
  for (const chunk of chunks(confirms, INBOX_BATCH_MAX)) {
    sending(chunk);
    try {
      await api.confirm({
        items: chunk.map((a): InboxConfirm => {
          const item = review.items.get(a.itemKey);
          return {
            messageIds: a.messageIds,
            transaction: { ...a.transaction, ...a.place, id: ids[a.key]! },
            ...(item ? { event: itemEvent(item) } : {}),
          };
        }),
      });
      update(chunk.reduce((next, a) => markSaved(next, a.key), s));
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) return failed(e);
      // Decided meanwhile, here or on another device: look again before calling it a failure.
      try {
        review = await api.refresh();
      } catch (again) {
        return failed(again);
      }
      const waiting = chunk.every((a) => rowOf(review, a.key)?.state === 'inbox');
      update(adopt(s, review));
      if (waiting) return failed(e);
      if (!chunk.every((a) => rowOf(review, a.key)?.state === 'matched'))
        return { status: 'changed', session: s };
    }
  }

  // 2. The two edits: the bank's amount, or one transfer out of two halves.
  for (const a of todo) {
    if (a.kind !== 'correct') continue;
    const now = review.ledger.get(a.transactionId);
    if (!now) return { status: 'changed', session: s };
    const before = Object.fromEntries(
      Object.keys(a.patch).map((field) => [field, now[field as keyof Transaction]]),
    ) as TransactionUpdate;
    const correction = { transactionId: a.transactionId, before, updatedAt: null };
    update({ ...s, corrections: { ...s.corrections, [a.key]: correction } });
    sending([a]);
    try {
      const { updatedAt } = await api.correct(a.transactionId, a.patch);
      update(markSaved(s, a.key, updatedAt));
    } catch (e) {
      return failed(e, a.key);
    }
  }

  // 3. New rows, and the ones the owner said are the same transaction.
  const post = (rows: StatementImportRow[]) => {
    if (!s.posted) update({ ...s, posted: true });
    return api.send({ import: importHead(review, s.importId, fileHash), rows });
  };
  const mine = todo.filter((a) => a.kind === 'add' || a.kind === 'same');
  for (const chunk of chunks(mine, STATEMENT_BATCH_MAX)) {
    sending(chunk);
    try {
      await post(
        chunk.map((a) =>
          a.kind === 'add'
            ? {
                action: 'add',
                ...lineOf(a.row),
                transaction: { ...a.transaction, id: ids[a.key]! },
              }
            : { action: 'match', ...lineOf(a.row), transactionId: a.transactionId },
        ),
      );
      update(chunk.reduce((next, a) => markSaved(next, a.key), s));
    } catch (e) {
      const keys = chunk.map((a) => a.key);
      return failed(e, refusedRow(e, keys));
    }
  }

  // 4. Remember which transactions the other rows stand for. Everything ticked is recorded by
  // now, and a later import finds these again by itself, so a refusal here isn't a failure.
  const links = new Map<string, StatementImportRow>();
  const link = (row: StatementRow, transactionId: string) =>
    links.set(row.key, { action: 'match', ...lineOf(row), transactionId });
  for (const r of matchesToSend(review.reconciliation.rows)) link(r.row, r.transactionId);
  for (const a of todo) {
    if (a.kind === 'confirm') link(a.row, ids[a.key]!);
    if (a.kind === 'correct') link(a.row, a.transactionId);
  }
  for (const a of mine) links.delete(a.key);
  try {
    for (const chunk of chunks([...links.values()], STATEMENT_BATCH_MAX)) await post(chunk);
  } catch {
    // See above.
  }
  return { status: 'done', session: s };
}

// ---------- Undo ----------

export interface UndoRequests {
  undoImport: (id: string) => Promise<unknown>;
  unconfirm: (transactionIds: string[]) => Promise<unknown>;
  transaction: (id: string) => Promise<Pick<Transaction, 'updatedAt'>>;
  correct: (id: string, patch: TransactionUpdate) => Promise<unknown>;
}

/**
 * Takes back everything an import did: its transactions, then the Inbox items (back to waiting),
 * then the corrected transactions, as they were. A transaction corrected again since is left
 * alone and counted in `kept`. Throws what the server refuses; `onProgress` has what is left.
 */
export async function undoAdd(
  session: AddSession,
  api: UndoRequests,
  onProgress: (session: AddSession) => void,
): Promise<{ kept: number }> {
  let s = session;
  const update = (patch: Partial<AddSession>) => {
    s = { ...s, ...patch };
    onProgress(s);
  };
  if (s.posted) {
    try {
      await api.undoImport(s.importId);
    } catch (e) {
      // It was never stored: only Inbox items or corrections were saved.
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
    }
    update({ posted: false, added: [] });
  }
  for (const chunk of chunks(s.confirmed, INBOX_BATCH_MAX)) {
    await api.unconfirm(chunk);
    update({ confirmed: s.confirmed.filter((id) => !chunk.includes(id)) });
  }
  let kept = 0;
  for (const [key, { transactionId, before, updatedAt }] of Object.entries(s.corrections)) {
    if (s.saved.includes(key)) {
      const now = await api.transaction(transactionId);
      if (now.updatedAt === updatedAt) await api.correct(transactionId, before);
      else kept += 1;
    }
    const corrections = { ...s.corrections };
    delete corrections[key];
    update({ corrections });
  }
  return { kept };
}
