/**
 * Offline entry (SPEC §7.4, v0.53; Phase 13): the outbox's operations as pure functions. An entry
 * made on this device is an operation; it is folded with others for the same transaction, sent in
 * order, and laid over the server's cached answers until they contain it. Storage, requests and
 * timers are the web app's. The balances and totals use the functions the server uses, so an entry
 * counts the same before and after it is sent. A payment with somebody else's part (owed.ts) is one
 * operation: its row is the payment as entered, and what adds up reads `storedRows` of it.
 *
 * In the main bundle: import only types from schemas.ts (Zod stays out of the web app).
 */
import { accountBalance, countsTowardBalance, type BalanceAccount } from './balance';
import { VALUE_CHANGE_ID } from './categories';
import { validationError } from './errors';
import { baseAmounts, foreignSide, type RateTable } from './fx';
import { isTradeType } from './investment-transactions';
import {
  owedNamed,
  owedStart,
  partBaseAmount,
  partCurrency,
  partTotal,
  storedRows,
  withMovedStart,
} from './owed';
import type {
  Account,
  Category,
  LabelRef,
  NewOwed,
  RawMessage,
  SpendingResponse,
  Transaction,
  TransactionCreate,
  TransactionPartInput,
  TransactionQuery,
  TransactionUpdate,
} from './schemas';
import { counterAmountFor, normalizeTxnDraft } from './validate';

const OP_KINDS = ['create', 'update', 'delete', 'confirm', 'ignore'] as const;
const OP_STATES = ['waiting', 'rejected', 'sent'] as const;
export type OutboxKind = (typeof OP_KINDS)[number];
export type OutboxState = (typeof OP_STATES)[number];

export interface OutboxError {
  code: string;
  message: string;
  field?: string | undefined;
}

export interface OutboxOp {
  v: 1;
  opId: string;
  kind: OutboxKind;
  /** The transaction's id; for `ignore`, the first message's id. */
  entityId: string;
  /** Exactly what is sent: a TransactionCreate with its id, the changed fields, an InboxConfirm… */
  body: unknown;
  /** How the transaction will look; null for `delete` and `ignore`. */
  row: Transaction | null;
  /** The row it changes, as shown when it was made (`update`, `delete`). */
  before: Transaction | null;
  /** `confirm` and `ignore`. */
  messageIds: string[];
  createdAt: string;
  state: OutboxState;
  /** Raised and saved before each request, so 0 means the server can't have it. */
  attempts: number;
  lastAttemptAt: number | null;
  /** When the server's answer arrived (state `sent`). */
  ackedAt: number | null;
  /** The last failure. Null while a request is running. */
  error: OutboxError | null;
}

/** A new operation, ready for `foldOp`. */
export function newOp(
  op: Pick<OutboxOp, 'opId' | 'kind' | 'entityId' | 'createdAt'> &
    Partial<Pick<OutboxOp, 'body' | 'row' | 'before' | 'messageIds'>>,
): OutboxOp {
  return waiting({ body: null, row: null, before: null, messageIds: [], ...op });
}

type OpContent = Omit<OutboxOp, 'v' | 'state' | 'attempts' | 'lastAttemptAt' | 'ackedAt' | 'error'>;

/** The operation as if never attempted. */
const waiting = (op: OpContent): OutboxOp => ({
  ...op,
  v: 1,
  state: 'waiting',
  attempts: 0,
  lastAttemptAt: null,
  ackedAt: null,
  error: null,
});

// ---------- Reading what is stored ----------

const UNKNOWN_VERSION = 'UNKNOWN_VERSION';
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  (list as readonly unknown[]).includes(v);

function isOp(v: unknown): v is OutboxOp {
  return (
    isRecord(v) &&
    v.v === 1 &&
    typeof v.opId === 'string' &&
    typeof v.entityId === 'string' &&
    typeof v.createdAt === 'string' &&
    typeof v.attempts === 'number' &&
    oneOf(OP_KINDS, v.kind) &&
    oneOf(OP_STATES, v.state) &&
    Array.isArray(v.messageIds) &&
    (v.row === null || isRecord(v.row)) &&
    (v.before === null || isRecord(v.before))
  );
}

/** Made by another version of the app: kept as it was in `body`, never sent or folded. */
export const isUnreadable = (op: OutboxOp) => op.error?.code === UNKNOWN_VERSION;

/**
 * The stored operations. One this version can't read is never dropped: it is kept whole inside a
 * rejected operation, and read again on every call, so the version that knows it gets it back.
 */
export function readOps(stored: unknown): OutboxOp[] {
  if (stored === undefined || stored === null) return [];
  return (Array.isArray(stored) ? stored : [stored]).map((item: unknown, i) => {
    const raw = isOp(item) && isUnreadable(item) ? item.body : item;
    if (isOp(raw)) return raw;
    if (raw !== item) return item as OutboxOp;
    const known = isRecord(raw) ? raw : {};
    const text = (v: unknown, otherwise: string) => (typeof v === 'string' ? v : otherwise);
    const opId = text(known.opId, `unreadable-${i}`);
    return {
      ...newOp({
        opId,
        kind: oneOf(OP_KINDS, known.kind) ? known.kind : 'update',
        entityId: text(known.entityId, opId),
        createdAt: text(known.createdAt, ''),
        body: raw,
      }),
      state: 'rejected',
      error: { code: UNKNOWN_VERSION, message: 'Made by another version of the app' },
    };
  });
}

// ---------- What an edit sends, and how it will look ----------

/** The fields an entry and a stored row share (labels and the rate are handled apart). */
const FIELDS = [
  'date',
  'type',
  'status',
  'accountId',
  'counterAccountId',
  'amount',
  'counterAmount',
  'originalAmount',
  'originalCurrency',
  'amountIsEstimate',
  'categoryId',
  'merchant',
  'note',
  'refNo',
  'location',
  'occurredAt',
  'utcOffset',
  'latitude',
  'longitude',
  'instrumentId',
  'folioId',
  'quantity',
  'charges',
] as const satisfies readonly (keyof TransactionUpdate & keyof Transaction)[];

/** The input's given fields as the server stores them: text trimmed, empty text null. */
function givenFields(input: TransactionUpdate): Partial<Transaction> {
  const out: Record<string, unknown> = {};
  for (const key of FIELDS) {
    const value = input[key];
    if (value !== undefined) out[key] = typeof value === 'string' ? value.trim() || null : value;
  }
  return out;
}

/**
 * The part a payment has after an entry or edit: the given one, else the one it had; null without
 * one, or for a type that can't have any. An edit keeps the linked entry's id.
 */
function partAfter(
  input: TransactionUpdate,
  before: Transaction | null,
  type: Transaction['type'],
) {
  const part = input.part === undefined ? before?.part : input.part;
  if (!part || (type !== 'expense' && type !== 'income')) return null;
  return {
    id: before?.part?.id ?? part.id,
    accountId: part.accountId,
    amount: part.amount,
    note: (type === 'expense' && part.note?.trim()) || null,
  } satisfies TransactionPartInput;
}

/** The new balance (`newOwed`) that these fields use, on either side or in the part. */
const usedOwed = (
  fields: Pick<TransactionUpdate, 'accountId' | 'counterAccountId' | 'part'>,
  ...known: (NewOwed | null | undefined)[]
) =>
  known.find(
    (o) => o && [fields.accountId, fields.counterAccountId, fields.part?.accountId].includes(o.id),
  ) ?? undefined;

const sameSet = (a: readonly string[], b: readonly string[]) =>
  new Set(a).size === new Set([...a, ...b]).size && new Set(b).size === new Set(a).size;

/**
 * The fields of an edit that differ from the row it changes: what a PATCH sends, so edits of
 * different fields on two devices both survive. Empty when nothing changed.
 */
export function changedInput(input: TransactionUpdate, before: Transaction): TransactionUpdate {
  const given = givenFields(input);
  const next: Transaction = normalizeTxnDraft({ ...before, ...given });
  const out: Record<string, unknown> = {};
  for (const key of FIELDS) {
    if (key in given && (next[key] ?? null) !== (before[key] ?? null)) out[key] = next[key];
  }
  // The server takes a trade's instrument from its folio.
  if (isTradeType(next.type)) delete out.instrumentId;
  // A same-currency transfer is entered without a received amount; it is stored as the amount sent.
  if (
    Object.keys(out).length === 1 &&
    out.counterAmount === null &&
    before.counterAmount === before.amount
  ) {
    delete out.counterAmount;
  }
  const part = partAfter(input, before, next.type);
  const had = before.part;
  // Also with a new type: what an unchanged part means depends on it.
  if (
    (had && out.type) ||
    part?.accountId !== had?.accountId ||
    part?.amount !== had?.amount ||
    (part?.note ?? null) !== (had?.note ?? null)
  ) {
    out.part = part;
  }
  const newOwed = usedOwed(out, input.newOwed);
  if (newOwed) out.newOwed = newOwed;
  if (
    input.labelIds &&
    !sameSet(
      input.labelIds,
      before.labels.map((l) => l.id),
    )
  ) {
    out.labelIds = input.labelIds;
  }
  // A given rate goes with any other change: a new account may need it even if the number is equal.
  if (
    input.baseRate != null &&
    (input.baseRate !== before.baseRate || Object.keys(out).length > 0)
  ) {
    out.baseRate = input.baseRate;
  }
  return out;
}

/** A row as an entry that would record it (`addAgain` gives it new ids). */
export function inputFromRow(row: Transaction): TransactionCreate {
  const input: Record<string, unknown> = {
    source: row.source,
    baseRate: row.baseRate,
    labelIds: row.labels.map((l) => l.id),
    part: partAfter({}, row, row.type),
  };
  for (const key of FIELDS) input[key] = row[key];
  return input as TransactionCreate;
}

/** What `buildRow` looks up, all from the cache. */
export interface RowContext {
  now: string;
  baseCurrency: string;
  accounts: readonly Pick<Account, 'id' | 'currency'>[];
  labels: readonly LabelRef[];
  /** For investments and redemptions. */
  folios?: readonly { id: string; instrumentId: string }[];
  /** The current rate "1 from = x to" (scaled) when known and at most 7 days old. */
  rate?: (from: string, to: string) => number | null | undefined;
  /** Per-USD rates: only for the received side of a transfer between two foreign currencies. */
  perUsd?: RateTable;
}

const BLANK = {
  status: 'confirmed',
  source: 'manual',
  counterAccountId: null,
  counterAmount: null,
  categoryId: null,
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
  baseRate: null,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  part: null,
  labels: [],
  deletedAt: null,
} satisfies Partial<Transaction>;

const MONEY_FIELDS = [
  'type',
  'accountId',
  'counterAccountId',
  'amount',
  'counterAmount',
  'originalAmount',
  'originalCurrency',
] as const satisfies readonly (keyof Transaction)[];

/**
 * The row an entry or edit will become, with the steps the server takes (apps/api
 * lib/transactions.ts): normalised, the received amount, the rate (given, else the row's own while
 * its foreign currency is the same, else the current one) and the base amounts, null without a
 * rate; the part at the payment's own rate. Run `validateTransaction` first. A `confirm` needs
 * `source: 'sms'`, as the server stores.
 */
export function buildRow(
  input: TransactionUpdate & Pick<TransactionCreate, 'id' | 'source'>,
  before: Transaction | null,
  ctx: RowContext,
): Transaction {
  const id = before?.id ?? input.id;
  if (!id) throw new Error('A new entry needs its id');
  const currencyOf = (accountId: string | null | undefined) =>
    ctx.accounts.find((a) => a.id === accountId)?.currency;
  const draft = normalizeTxnDraft({
    ...BLANK,
    ...(before ?? { source: input.source ?? 'manual' }),
    ...givenFields(input),
  } as Transaction);

  const currency = currencyOf(draft.accountId);
  if (!currency) throw validationError('Account not found', 'accountId');
  const counterCurrency = currencyOf(draft.counterAccountId);
  if (draft.counterAccountId && !counterCurrency) {
    throw validationError('Account not found', 'counterAccountId');
  }
  const counterAmount = counterAmountFor(draft, currency, counterCurrency);
  const base = ctx.baseCurrency;
  const foreign = foreignSide(currency, counterCurrency, base);
  const stored =
    before && foreignSide(before.currency, currencyOf(before.counterAccountId), base) === foreign
      ? before.baseRate
      : null;
  const baseRate = foreign ? (input.baseRate ?? stored ?? ctx.rate?.(foreign, base) ?? null) : null;

  const next = { ...draft, counterAmount };
  // An edit of anything else leaves the amounts as they were valued; one without any gets them.
  const amounts =
    before &&
    before.baseAmount !== null &&
    (draft.type !== 'transfer' || before.counterBaseAmount !== null) &&
    MONEY_FIELDS.every((key) => next[key] === before[key]) &&
    (input.baseRate ?? before.baseRate) === before.baseRate
      ? before
      : baseAmounts(
          { currency, amount: draft.amount, counterCurrency, counterAmount },
          base,
          baseRate,
          ctx.perUsd,
        );
  const part = partAfter(input, before, draft.type);
  const partId = part?.id;
  if (part && !partId) throw new Error('A new part needs its id');
  const total = partTotal(draft);

  const labelIds = input.labelIds;
  return {
    ...draft,
    id,
    currency,
    counterAmount,
    baseRate: amounts === before ? before.baseRate : baseRate,
    baseAmount: amounts.baseAmount,
    counterBaseAmount: amounts.counterBaseAmount,
    part: part && {
      // First what it was, so an unchanged part reads the same.
      ...before?.part,
      ...part,
      id: partId!,
      currency: partCurrency({ ...draft, currency }),
      baseAmount: total > 0 ? partBaseAmount(amounts.baseAmount, part.amount, total) : null,
    },
    instrumentId: isTradeType(draft.type)
      ? (ctx.folios?.find((f) => f.id === draft.folioId)?.instrumentId ??
        (before?.folioId === draft.folioId ? before.instrumentId : null))
      : draft.instrumentId,
    labels: labelIds
      ? ctx.labels
          .filter((l) => labelIds.includes(l.id))
          .map(({ id: labelId, name }) => ({ id: labelId, name }))
          .sort((a, b) => compare(asciiLower(a.name), asciiLower(b.name)))
      : draft.labels,
    createdAt: before?.createdAt ?? ctx.now,
    updatedAt: ctx.now,
  };
}

// ---------- Folding ----------

/** The server can't have it: it may still be changed or dropped (Undo) on the device. */
export const neverAttempted = (op: OutboxOp) => op.state === 'waiting' && op.attempts === 0;

/** An edit of a transaction that no longer exists on the server ("Deleted on another device"). */
export const isGone = (op: OutboxOp) =>
  op.kind === 'update' && op.state === 'rejected' && op.error?.code === 'NOT_FOUND';

/**
 * A confirm whose messages were confirmed, merged or ignored on another device: the money is
 * recorded there, or isn't money, so this entry counts nowhere. It can only be discarded.
 */
export const isHandledElsewhere = (op: OutboxOp) =>
  op.kind === 'confirm' &&
  op.state === 'rejected' &&
  op.error?.code === 'CONFLICT' &&
  op.error.field === 'messageIds';

const canFold = (op: OutboxOp) =>
  neverAttempted(op) || (op.state === 'rejected' && !isUnreadable(op));

/** A typed rate still stands when the row now shown uses it; otherwise the server picks one. */
function typedRate(op: { baseRate?: number | null }, next: TransactionUpdate, row: Transaction) {
  const rate = next.baseRate ?? op.baseRate ?? null;
  return rate === row.baseRate ? rate : null;
}

/** `op` with a later operation on the same transaction folded in; null when nothing is left. */
function mergeOps(op: OutboxOp, next: OutboxOp): OutboxOp | null {
  const adds = op.kind === 'create' || op.kind === 'confirm';
  const place = { opId: op.opId, createdAt: op.createdAt };
  if (next.kind === 'delete') {
    return adds || isGone(op) ? null : waiting({ ...next, ...place, before: op.before });
  }
  const row = next.row;
  if (next.kind !== 'update' || !row) return waiting({ ...next, ...place });
  if (op.kind === 'delete') return waiting({ ...next, ...place, before: op.before });

  const edit = next.body as TransactionUpdate;
  if (adds) {
    const whole = op.body as { transaction: TransactionCreate };
    const entry = op.kind === 'confirm' ? whole.transaction : (op.body as TransactionCreate);
    const labelIds = edit.labelIds ?? entry.labelIds;
    const body: TransactionCreate = {
      ...entry,
      ...inputFromRow(row),
      baseRate: typedRate(entry, edit, row),
    };
    body.newOwed = usedOwed(body, edit.newOwed, entry.newOwed);
    if (labelIds) body.labelIds = labelIds;
    return waiting({
      ...op,
      row,
      body: op.kind === 'confirm' ? { ...whole, transaction: body } : body,
    });
  }

  // Two edits: the difference between the server's row and the row now shown.
  const earlier = op.body as TransactionUpdate;
  const all: TransactionUpdate = {
    ...inputFromRow(row),
    baseRate: typedRate(earlier, edit, row),
    labelIds: edit.labelIds ?? earlier.labelIds,
  };
  all.newOwed = usedOwed(all, edit.newOwed, earlier.newOwed);
  const body = changedInput(all, op.before ?? row);
  if (neverAttempted(op)) {
    if (Object.keys(body).length === 0) return null;
  } else {
    // An earlier try may have reached the server: send every field it touched again.
    for (const key of Object.keys(earlier) as (keyof TransactionUpdate)[]) {
      if (all[key] != null || key !== 'baseRate') Object.assign(body, { [key]: all[key] });
    }
  }
  const merged = { ...op, row, body };
  return isGone(op) ? merged : waiting(merged);
}

/**
 * Add an operation. It is folded into the last one of the same transaction when the server can't
 * have that one (never attempted, or rejected): an edit changes it, a delete cancels an entry and
 * replaces an edit. One whose outcome is unknown is left as it is and followed by the new one,
 * because the server ignores a changed body for an id it already has. A folded operation keeps
 * its `opId` and its place, so find the result by `entityId`.
 */
export function foldOp(ops: readonly OutboxOp[], next: OutboxOp): OutboxOp[] {
  const at = ops.findLastIndex((op) => op.entityId === next.entityId && op.state !== 'sent');
  const last = ops[at];
  if (!last || !canFold(last)) return [...ops, next];
  const merged = mergeOps(last, next);
  if (!merged) return ops.filter((op) => op !== last);
  const earlier = ops.findLast(
    (op, i) => i < at && op.entityId === next.entityId && op.state !== 'sent',
  );
  // A rejected entry with an edit waiting behind it: both become one again.
  if (earlier && canFold(earlier)) {
    return foldOp(
      ops.filter((op) => op !== last),
      merged,
    );
  }
  return ops.with(at, merged);
}

/**
 * Discard (or Undo) an operation and the later ones of the same transaction. An entry the server
 * may already have can't just be dropped: a delete with `deleteOpId` is sent after it.
 */
export function discardOp(
  ops: readonly OutboxOp[],
  opId: string,
  deletion: { opId: string; createdAt: string },
): OutboxOp[] {
  const at = ops.findIndex((op) => op.opId === opId);
  const op = ops[at];
  if (!op) return [...ops];
  const kept = ops.filter((o, i) => i < at || o.entityId !== op.entityId || o.state === 'sent');
  const adds = op.kind === 'create' || op.kind === 'confirm';
  if (!adds || op.state === 'rejected' || neverAttempted(op)) return kept;
  return [
    ...kept.toSpliced(at, 0, op),
    newOp({ ...deletion, kind: 'delete', entityId: op.entityId, before: op.row }),
  ];
}

/** "Add as new": what an edit made of a transaction deleted elsewhere, as an entry of its own. */
export function addAgain(
  op: OutboxOp & { row: Transaction },
  ids: { opId: string; id: string; partId: string; createdAt: string },
): OutboxOp {
  const { opId, id, partId, createdAt } = ids;
  const row = { ...op.row, id, part: op.row.part ? { ...op.row.part, id: partId } : null };
  const body = { ...inputFromRow(row), id };
  body.newOwed = usedOwed(body, sentEntry(op)?.newOwed);
  return newOp({ opId, kind: 'create', entityId: id, createdAt, body, row });
}

// ---------- Owed balances made on the device ----------
// An entry carries the balance it creates (`newOwed`), and so does every later one that uses it
// before the server has it: they can be sent in any order, or after one is discarded.

type KnownAccount = Pick<Account, 'id' | 'name' | 'type' | 'currency' | 'status' | 'deletedAt'>;

/** What an operation sends about its transaction. */
const sentEntry = ({ kind, body }: OutboxOp) =>
  (kind === 'confirm'
    ? (body as { transaction: TransactionUpdate }).transaction
    : body) as TransactionUpdate | null;

/** The balance an operation creates. */
const owedOf = (op: OutboxOp) => (op.row && sentEntry(op)?.newOwed) || null;

/** Ids are unique, so replacing the text reaches every place that names it. */
const swapId = <T>(value: T, from: string, to: string) =>
  JSON.parse(JSON.stringify(value).replaceAll(from, to)) as T;

/**
 * An entry or edit with the balance it creates, as it is sent: a new name that already has an open
 * balance, on the server (`accounts`) or waiting here, uses that one; one that uses a balance the
 * server doesn't have yet carries it.
 */
export function withOwed<T extends TransactionUpdate>(
  input: T,
  accounts: readonly KnownAccount[],
  ops: readonly OutboxOp[],
): T {
  const given = input.newOwed;
  const known: readonly KnownAccount[] = withNewOwed([...accounts], ops, 0);
  const twin = given && !known.some((a) => a.id === given.id) && owedNamed(known, given);
  const entry = twin ? swapId(input, given.id, twin.id) : input;
  const newOwed = usedOwed(entry, given, ...ops.map(owedOf));
  return { ...entry, newOwed: accounts.some((a) => a.id === newOwed?.id) ? undefined : newOwed };
}

/** The account the server makes of `newOwed` in an entry of this date. */
export const newOwedAccount = ({ id, name, currency }: NewOwed, date: string, at: string) => ({
  id,
  name: name.trim(),
  type: 'lent' as const,
  institution: null,
  currency,
  last4: null,
  cards: [],
  holderNames: [],
  openingBalance: 0,
  openingDate: owedStart(date),
  status: 'active' as const,
  closedOn: null,
  notes: null,
  hideBalance: false,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  balance: 0,
  baseBalance: 0,
});

/** The server's accounts and those that entries on this device will create, still at 0. */
export function withNewOwed<T extends { id: string }>(
  accounts: T[],
  ops: readonly OutboxOp[],
  fetchedAt: number,
): (T | ReturnType<typeof newOwedAccount>)[] {
  const known = new Set(accounts.map((a) => a.id));
  const made = applying(ops, fetchedAt).flatMap((op) => {
    const owed = owedOf(op);
    if (!owed || known.has(owed.id)) return [];
    known.add(owed.id);
    return [newOwedAccount(owed, op.row!.date, op.createdAt)];
  });
  return made.length > 0 ? [...accounts, ...made] : accounts;
}

/**
 * The server had an open balance of the same name: what still waits here uses that one too.
 * Returns `ops` itself when nothing changes.
 */
export function followOwed(ops: OutboxOp[], accounts: readonly KnownAccount[]): OutboxOp[] {
  const next = ops.map((op) => {
    const owed = op.state === 'sent' ? null : owedOf(op);
    if (!owed || accounts.some((a) => a.id === owed.id)) return op;
    const twin = owedNamed(accounts, owed);
    return twin ? swapId(op, owed.id, twin.id) : op;
  });
  return next.some((op, i) => op !== ops[i]) ? next : ops;
}

// ---------- Sending ----------

/** A request older than this was interrupted; a younger one may be running in another tab. */
export const IN_FLIGHT_MS = 30_000;
/** Server errors in a row after which an entry is shown as needing attention. */
export const ATTENTION_ATTEMPTS = 5;

/** The wait after the given number of attempts: 5 s, 15 s, 60 s, then 5 min. */
export function retryDelay(attempts: number): number {
  return attempts <= 0 ? 0 : ([5_000, 15_000, 60_000][attempts - 1] ?? 300_000);
}

const inFlight = (op: OutboxOp) => op.lastAttemptAt !== null && op.error === null;

/** When the operation may be sent (0: at once). `force` skips the backoff, not a running request. */
function dueAt(op: OutboxOp, force: boolean): number {
  if (op.lastAttemptAt === null) return 0;
  if (inFlight(op)) return op.lastAttemptAt + IN_FLIGHT_MS;
  // An expired session counts no attempt, but the timer mustn't ask again at once.
  return force ? 0 : op.lastAttemptAt + retryDelay(Math.max(1, op.attempts));
}

/** The waiting operations with no earlier unsent one of the same transaction, oldest first. */
function unblocked(ops: readonly OutboxOp[]): OutboxOp[] {
  const seen = new Set<string>();
  return ops.filter((op) => {
    if (op.state === 'sent') return false;
    const first = !seen.has(op.entityId);
    seen.add(op.entityId);
    return first && op.state === 'waiting';
  });
}

/**
 * The next operation to send, or undefined. `force` (back online, visible again, Sync now) ignores
 * the backoff; `tried` holds the ids already sent in this run.
 */
export function nextOp(
  ops: readonly OutboxOp[],
  now: number,
  options: { force?: boolean; tried?: ReadonlySet<string> } = {},
): OutboxOp | undefined {
  return unblocked(ops).find((op) => {
    if (options.tried?.has(op.opId)) return false;
    const clockMovedBack = op.lastAttemptAt !== null && op.lastAttemptAt > now;
    return clockMovedBack || dueAt(op, options.force ?? false) <= now;
  });
}

/** When the runner should look again (epoch ms), or null when nothing can be sent. */
export function nextDueAt(ops: readonly OutboxOp[]): number | null {
  const times = unblocked(ops).map((op) => dueAt(op, false));
  return times.length ? Math.min(...times) : null;
}

/** Save the result before sending: a killed app must know the server may have it. */
export const startAttempt = (op: OutboxOp, now: number): OutboxOp => ({
  ...op,
  attempts: op.attempts + 1,
  lastAttemptAt: now,
  error: null,
});

/**
 * How a request ended: `{ status: 201 }`, or the client's error as it is (it has `status`, `code`,
 * `message` and `field`). Status 0 means no answer (offline, network error, timeout).
 */
export interface OutboxAnswer {
  status: number;
  code?: string | undefined;
  message?: string | undefined;
  field?: string | undefined;
}

/**
 * - `sent`: the server has it.
 * - `rejected`: the server refused it; the owner decides.
 * - `unknown`: it may or may not have been recorded; send again.
 * - `login`: the session has expired and nothing was processed; send again after logging in.
 */
export type OutboxOutcome = 'sent' | 'rejected' | 'unknown' | 'login';

export function classifyAnswer(kind: OutboxKind, answer: OutboxAnswer): OutboxOutcome {
  const { status, code } = answer;
  // The login page can come as a redirect (status 0) or a 200, so the client's code decides.
  if (status === 401 || code === 'SESSION_EXPIRED') return 'login';
  if (status >= 200 && status < 300 && !code) return 'sent';
  // Already deleted; already gone from the Inbox.
  if (status === 404 && (kind === 'delete' || kind === 'ignore')) return 'sent';
  if (status === 409 && kind === 'ignore') return 'sent';
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return 'rejected';
  return 'unknown';
}

/** The run stops when the next request would fail too; a 5xx may be about this entry only. */
export const endsRun = (answer: OutboxAnswer) =>
  answer.status < 500 && ['login', 'unknown'].includes(classifyAnswer('update', answer));

/** The operation after its answer. */
export function settleOp(op: OutboxOp, answer: OutboxAnswer, now: number): OutboxOp {
  const outcome = classifyAnswer(op.kind, answer);
  if (outcome === 'sent') return { ...op, state: 'sent', ackedAt: now, error: null };
  const error: OutboxError = {
    code: answer.code ?? (answer.status === 0 ? 'NETWORK' : 'INTERNAL'),
    message: answer.message ?? 'Could not save',
    ...(answer.field ? { field: answer.field } : {}),
  };
  if (outcome === 'rejected') return { ...op, state: 'rejected', error };
  return { ...op, attempts: outcome === 'login' ? op.attempts - 1 : op.attempts, error };
}

/** Retry a rejected operation. */
export const retryOp = (op: OutboxOp): OutboxOp =>
  op.state === 'rejected' && !isUnreadable(op) ? waiting(op) : op;

/** Rejected, or answered with server errors again and again. */
export const needsAttention = (op: OutboxOp) =>
  op.state === 'rejected' ||
  (op.state === 'waiting' &&
    op.attempts >= ATTENTION_ATTEMPTS &&
    op.error !== null &&
    !['NETWORK', 'OFFLINE', 'SESSION_EXPIRED'].includes(op.error.code));

// ---------- Filters, as GET /api/transactions applies them ----------

/** SQLite's lower() and LIKE fold only ASCII letters. */
const asciiLower = (s: string) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export type CategoryParent = Pick<Category, 'id' | 'parentId'>;

/**
 * A payment as the list of this account has it: on the balance its part is owed on, only the linked
 * entry. The payment itself is never on that account.
 */
const asListed = (t: Transaction, accountId: string | undefined): Transaction =>
  (t.type === 'expense' && accountId && t.part?.accountId === accountId && storedRows(t)[1]) || t;

/**
 * Whether the API's list would hold this row: a payment as entered, or a linked entry (only in the
 * list of its own balance, and never by `kind`). An income with a part is also on the balance it
 * pays back. Kept equal to the SQL in apps/api routes/transactions.ts by the shared cases in
 * outbox-cases.ts.
 */
export function matchesTransactionQuery(
  t: Transaction,
  query: TransactionQuery,
  categories: readonly CategoryParent[],
): boolean {
  const { month, from, to, type, kind, label, accountId, categoryId } = query;
  const merchant = query.merchant?.trim();
  const q = query.q?.trim();
  if (t.deletedAt !== null) return false;
  if (t.partOfId && (t.type !== 'refund' || t.accountId !== accountId || kind)) return false;
  if (month && !t.date.startsWith(`${month}-`)) return false;
  if (from && t.date < from) return false;
  if (to && t.date > to) return false;
  if (type && t.type !== type) return false;
  if (kind === 'spending' && t.type !== 'expense' && t.type !== 'refund') return false;
  if (kind === 'income' && t.type !== 'income') return false;
  if (kind && t.categoryId === VALUE_CHANGE_ID) return false;
  if (merchant) {
    // SQLite's trim() removes spaces only.
    const own = t.merchant === null ? null : asciiLower(t.merchant.replace(/^ +| +$/g, ''));
    if (own !== merchant.toLowerCase()) return false;
  }
  if (label && !t.labels.some((l) => l.id === label)) return false;
  if (
    accountId &&
    t.accountId !== accountId &&
    t.counterAccountId !== accountId &&
    !(t.type === 'income' && t.part?.accountId === accountId)
  ) {
    return false;
  }
  if (
    categoryId &&
    t.categoryId !== categoryId &&
    !categories.some((c) => c.id === t.categoryId && c.parentId === categoryId)
  ) {
    return false;
  }
  if (q) {
    const term = asciiLower(q);
    if (![t.merchant, t.note].some((s) => s !== null && asciiLower(s).includes(term))) return false;
  }
  return true;
}

/** The API's order: the latest date first, then the latest created, then by id. */
export function compareTransactions(a: Transaction, b: Transaction): number {
  return compare(b.date, a.date) || compare(b.createdAt, a.createdAt) || compare(b.id, a.id);
}

/**
 * A list filtered, ordered and cut from the payments already on the device, as entered (the offline
 * window).
 */
export function selectTransactions(
  rows: readonly Transaction[],
  query: TransactionQuery,
  categories: readonly CategoryParent[],
): Transaction[] {
  const found = rows
    .map((t) => asListed(t, query.accountId))
    .filter((t) => matchesTransactionQuery(t, query, categories));
  return found.sort(compareTransactions).slice(0, query.limit || undefined);
}

// ---------- Laying operations over the server's answers ----------
// `fetchedAt` is when that answer arrived (TanStack's dataUpdatedAt).

/**
 * Whether an operation still shows on data fetched at `fetchedAt`: waiting and rejected ones do,
 * except a rejected delete (its row comes back); a sent one only on data from before its answer.
 */
function applies(op: OutboxOp, fetchedAt: number): boolean {
  if (op.state === 'sent') return fetchedAt <= (op.ackedAt ?? 0);
  return !(op.kind === 'delete' && op.state === 'rejected');
}

/** Those that show, without the transactions whose messages were handled on another device. */
function applying(ops: readonly OutboxOp[], fetchedAt: number): OutboxOp[] {
  const handled = new Set(ops.filter(isHandledElsewhere).map((op) => op.entityId));
  return ops.filter((op) => applies(op, fetchedAt) && !handled.has(op.entityId));
}

/**
 * Drop the sent operations that the data on the device already contains: the ledger fetched at
 * `fetchedAt`, and for those about messages the Inbox fetched at `inboxAt`.
 */
export const dropSent = (
  ops: readonly OutboxOp[],
  fetchedAt: number,
  inboxAt: number,
): OutboxOp[] =>
  ops.filter(
    (op) =>
      op.state !== 'sent' ||
      (op.kind !== 'ignore' && applies(op, fetchedAt)) ||
      (op.messageIds.length > 0 && applies(op, inboxAt)),
  );

/** Only the fields an edit changes, so another device's change of other fields stays visible. */
function changedFields(before: Transaction, row: Transaction): Partial<Transaction> {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([key, value]) =>
        JSON.stringify(value ?? null) !== JSON.stringify(before[key as keyof Transaction] ?? null),
    ),
  );
}

/** The payment a row belongs to. */
const paymentId = (t: Transaction) => t.partOfId ?? t.id;

/**
 * Applies the operations to `byId` (by `paymentId`), the rows of a list, of `accountId` if it is
 * one account's; returns the ids they touch.
 */
function applyOps(
  byId: Map<string, Transaction>,
  ops: readonly OutboxOp[],
  fetchedAt: number,
  accountId?: string,
): Set<string> {
  const touched = new Set<string>();
  for (const op of applying(ops, fetchedAt)) {
    const id = op.entityId;
    const row = op.row && asListed(op.row, accountId);
    const before = op.before && asListed(op.before, accountId);
    if (op.kind === 'delete') byId.delete(id);
    else if (!row) continue;
    else {
      const current = byId.get(id);
      // Also when the payment takes its linked entry's place in this list, or the other way round.
      if (!current || (before && before.id !== row.id)) byId.set(id, row);
      // A new entry the server already returned: its row wins.
      else if (before) byId.set(id, { ...current, ...changedFields(before, row) });
    }
    touched.add(id);
  }
  return touched;
}

/** A list from the API with the operations in it. Returns `rows` itself when nothing applies. */
export function overlayTransactions(
  rows: Transaction[],
  ops: readonly OutboxOp[],
  fetchedAt: number,
  query: TransactionQuery,
  categories: readonly CategoryParent[],
): Transaction[] {
  const byId = new Map(rows.map((t) => [paymentId(t), t]));
  const touched = applyOps(byId, ops, fetchedAt, query.accountId);
  if (touched.size === 0) return rows;
  // A full list ends at its last row: what sorts after it belongs to the part that was cut.
  const last = query.limit && rows.length >= query.limit ? rows.at(-1) : undefined;
  return [...byId.values()]
    .filter(
      (t) =>
        !touched.has(paymentId(t)) ||
        (matchesTransactionQuery(t, query, categories) &&
          (!last || compareTransactions(t, last) <= 0)),
    )
    .sort(compareTransactions)
    .slice(0, query.limit || undefined);
}

/**
 * One transaction with its operations: null when it is deleted here, undefined when neither the
 * server's answer (`data`) nor the outbox has it.
 */
export function overlayTransaction<T extends Transaction>(
  id: string,
  data: T | undefined,
  ops: readonly OutboxOp[],
  fetchedAt: number,
): T | Transaction | null | undefined {
  const byId = new Map<string, T | Transaction>(data ? [[id, data]] : []);
  const own = ops.filter((op) => op.entityId === id);
  if (applyOps(byId, own, fetchedAt).size === 0) return data;
  return byId.get(id) ?? null;
}

/**
 * The stored rows to add to (+1) and take from (−1) the server's totals. Nothing for one that
 * was deleted elsewhere: the server no longer counts it, so an edit has nothing to move.
 */
function moves(ops: readonly OutboxOp[], fetchedAt: number): { t: Transaction; sign: 1 | -1 }[] {
  const gone = new Set(ops.filter(isGone).map((op) => op.entityId));
  return applying(ops, fetchedAt)
    .filter((op) => !gone.has(op.entityId))
    .flatMap((op) => [
      ...(op.before ? storedRows(op.before).map((t) => ({ t, sign: -1 as const })) : []),
      ...(op.row ? storedRows(op.row).map((t) => ({ t, sign: 1 as const })) : []),
    ]);
}

/**
 * Accounts with the operations in their balances, exactly as the server will compute them
 * (`accountBalance`: confirmed, from the opening date on). The base-currency value of a foreign
 * account moves by the entry's own base amounts; the server revalues the whole balance later. An
 * entry before the start of an Owed balance moves that start (`withMovedStart`).
 */
export function overlayAccounts<
  T extends BalanceAccount & {
    type: Account['type'];
    currency: string;
    balance: number;
    baseBalance?: number | null;
  },
>(accounts: T[], ops: readonly OutboxOp[], fetchedAt: number, baseCurrency: string): T[] {
  const list = moves(ops, fetchedAt);
  if (list.length === 0) return accounts;
  return accounts.map((known) => {
    const account = list.reduce(
      (a, { t, sign }) =>
        sign === 1 && [t.accountId, t.counterAccountId].includes(a.id)
          ? withMovedStart(a, t.date)
          : a,
      known,
    );
    const { id, openingDate, currency } = account;
    const empty = { id, openingDate, openingBalance: 0 };
    let delta = 0;
    let baseDelta: number | null = 0;
    for (const { t, sign } of list) {
      const effect = accountBalance(empty, [t]);
      if (effect === 0) continue;
      delta += sign * effect;
      if (t.baseAmount === null || baseDelta === null) baseDelta = null;
      else {
        const inBase = { ...t, amount: t.baseAmount, counterAmount: t.counterBaseAmount };
        baseDelta += sign * accountBalance(empty, [inBase]);
      }
    }
    if (delta === 0) return account;
    const balance = account.balance + delta;
    if (account.baseBalance == null) return { ...account, balance };
    const baseBalance =
      currency === baseCurrency
        ? balance
        : baseDelta === null
          ? null
          : account.baseBalance + baseDelta;
    return { ...account, balance, baseBalance };
  });
}

/**
 * A month's spending with the operations in it, by the rules of GET /api/spending: confirmed
 * expenses − refunds without "Value change", at the base amount; a row without one is counted in
 * `unconvertedCount`.
 */
export function overlaySpending(
  data: SpendingResponse,
  ops: readonly OutboxOp[],
  fetchedAt: number,
): SpendingResponse {
  const list = moves(ops, fetchedAt).filter(
    ({ t }) =>
      countsTowardBalance(t) &&
      t.date.startsWith(`${data.month}-`) &&
      (t.type === 'expense' || t.type === 'refund') &&
      t.categoryId !== VALUE_CHANGE_ID,
  );
  if (list.length === 0) return data;
  const byCategory = new Map(data.byCategory.map((c) => [c.categoryId, c.amount]));
  const daily = new Map(data.daily.map((d) => [d.date, d.amount]));
  let { total, unconvertedCount } = data;
  for (const { t, sign } of list) {
    const inBase = t.baseAmount ?? (t.currency === data.baseCurrency ? t.amount : null);
    if (inBase === null) {
      unconvertedCount += sign;
      continue;
    }
    const amount = sign * (t.type === 'expense' ? inBase : -inBase);
    total += amount;
    byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + amount);
    daily.set(t.date, (daily.get(t.date) ?? 0) + amount);
  }
  return {
    ...data,
    total,
    byCategory: [...byCategory]
      .filter(([, amount]) => amount !== 0)
      .map(([categoryId, amount]) => ({ categoryId, amount })),
    daily: [...daily]
      .filter(([, amount]) => amount !== 0)
      .sort(([a], [b]) => compare(a, b))
      .map(([date, amount]) => ({ date, amount })),
    unconvertedCount,
  };
}

/**
 * The Inbox's messages with the operations in them: those of a confirm or ignore show as the
 * server will have them once it is sent, so they leave the Inbox and a late twin still finds the
 * transaction. Those handled on another device do so until the Inbox is fetched again. Returns
 * `messages` itself when nothing applies.
 */
export function overlayMessages(
  messages: RawMessage[],
  ops: readonly OutboxOp[],
  fetchedAt: number,
): RawMessage[] {
  const decided = new Map<string, Pick<RawMessage, 'status' | 'transactionId' | 'decidedAt'>>();
  for (const op of ops) {
    const shows = isHandledElsewhere(op)
      ? fetchedAt <= (op.lastAttemptAt ?? 0)
      : applies(op, fetchedAt);
    if (!shows) continue;
    const confirmed = op.kind === 'confirm';
    for (const id of op.messageIds) {
      decided.set(id, {
        status: confirmed ? 'confirmed' : 'ignored',
        transactionId: confirmed ? op.entityId : null,
        decidedAt: op.createdAt,
      });
    }
  }
  if (!messages.some((m) => decided.has(m.id))) return messages;
  return messages.map((m) => ({ ...m, ...decided.get(m.id) }));
}
