/**
 * Writing a transaction (SPEC §6.2), shared by `POST` and `PATCH /api/transactions` and the
 * Inbox's Confirm (Phase 9b), so all run the same rules: month locks, the business rules, exchange
 * rates, the trade of an investment or redemption, and an owed part with its balance (Phase 15).
 *
 * Everything here works on a payment **as entered**; core `storedRows` turns it into the rows that
 * are written (the payment, and its linked entry when it has a part).
 */
import {
  conflict,
  counterAmountFor,
  foreignSide,
  isTradeType,
  newId,
  normalizeTxnDraft,
  nowIso,
  owedNamed,
  owedStart,
  partBaseAmount,
  partCurrency,
  partTotal,
  storedRows,
  validatePart,
  validateTransaction,
  validationError,
  withMovedStart,
  type NewOwed,
  type Transaction,
  type TransactionCreateSchema,
  type TransactionUpdateSchema,
  type TxnDraft,
} from '@mm/core';
import type { BatchItem } from 'drizzle-orm/batch';
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { z } from 'zod';
import {
  accounts,
  categories,
  folios,
  instruments,
  labels,
  transactions,
  type AccountRow,
  type CategoryRow,
} from '../db/schema';
import type { AppEnv } from '../env';
import type { Db } from './db';
import { currentCross, currentRates, resolveBase, type CurrentRates } from './fx';
import { labelStatements, type TransactionWithLabels } from './labels';
import { assertMonthsOpen } from './months';
import { readSettings } from './settings';
import { liveTradeOf, tradeStatements } from './trades';

type Env = AppEnv['Bindings'];
type Statement = BatchItem<'sqlite'>;
type CreateInput = z.output<typeof TransactionCreateSchema>;
type UpdateInput = z.output<typeof TransactionUpdateSchema>;

/** A payment to write, as entered: its fields for the rules, and its owed part. */
interface EntryDraft extends TxnDraft {
  part: { id: string; accountId: string; amount: number; note: string | null } | null;
  isAdjustment?: boolean;
}

/** The accounts a payment uses, after the rules accepted it. */
interface EntryAccounts {
  account: AccountRow;
  counterAccount: AccountRow | undefined;
}

const isId = (v: string | null | undefined): v is string => typeof v === 'string' && v !== '';

/**
 * The accounts a payment names (`ids`) in one query, and with a new balance (`newOwed`) the open
 * Owed balances in its currency, one of which may have its name.
 */
async function loadEntryAccounts(
  db: Db,
  ids: readonly (string | null | undefined)[],
  newOwed: NewOwed | null | undefined,
): Promise<Map<string, AccountRow>> {
  const wanted = [...new Set([...ids, newOwed?.id].filter(isId))];
  const rows = await db
    .select()
    .from(accounts)
    .where(
      or(
        inArray(accounts.id, wanted),
        newOwed
          ? and(
              eq(accounts.type, 'lent'),
              eq(accounts.status, 'active'),
              eq(accounts.currency, newOwed.currency),
              isNull(accounts.deletedAt),
            )
          : undefined,
      ),
    );
  return new Map(rows.map((a) => [a.id, a]));
}

/**
 * The balance to create with an entry (SPEC §6.2 *Owed*, v0.64). Nothing is created when its id
 * exists already, and when an open balance has its name and currency the entry uses that one:
 * the draft gets its id wherever it named the new one.
 */
function withNewOwed(
  db: Db,
  draft: EntryDraft,
  newOwed: NewOwed,
  byId: Map<string, AccountRow>,
  now: string,
): { draft: EntryDraft; statements: Statement[] } {
  const uses = [draft.accountId, draft.counterAccountId, draft.part?.accountId];
  if (!uses.includes(newOwed.id)) {
    throw validationError(`Nothing in this entry uses ${newOwed.name}'s balance`, 'newOwed');
  }
  if (byId.has(newOwed.id)) return { draft, statements: [] };
  const named = owedNamed([...byId.values()], newOwed);
  if (named) {
    const swap = <T extends string | null>(id: T) => (id === newOwed.id ? named.id : id);
    return {
      draft: {
        ...draft,
        accountId: swap(draft.accountId),
        counterAccountId: swap(draft.counterAccountId),
        part: draft.part && { ...draft.part, accountId: swap(draft.part.accountId) },
      },
      statements: [],
    };
  }
  const row: AccountRow = {
    id: newOwed.id,
    name: newOwed.name,
    type: 'lent',
    institution: null,
    currency: newOwed.currency,
    last4: null,
    cards: [],
    holderNames: [],
    openingBalance: 0,
    openingDate: owedStart(draft.date),
    status: 'active',
    closedOn: null,
    notes: null,
    hideBalance: false,
    importBatchId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  byId.set(row.id, row);
  return { draft, statements: [db.insert(accounts).values(row)] };
}

/**
 * Move back the start of the Owed balances an entry uses, when it is dated before it and they
 * opened at 0 (core `withMovedStart`): no figure changes, so locked months don't matter.
 */
function moveStarts(
  db: Db,
  draft: EntryDraft,
  byId: Map<string, AccountRow>,
  now: string,
): Statement[] {
  const statements: Statement[] = [];
  for (const id of new Set([draft.accountId, draft.counterAccountId, draft.part?.accountId])) {
    const account = id ? byId.get(id) : undefined;
    if (!account) continue;
    const moved = withMovedStart(account, draft.date);
    if (moved === account) continue;
    byId.set(account.id, moved);
    statements.push(
      db
        .update(accounts)
        .set({ openingDate: moved.openingDate, updatedAt: now })
        .where(and(eq(accounts.id, account.id), gt(accounts.openingDate, moved.openingDate))),
    );
  }
  return statements;
}

/**
 * Load what the business rules need and run them (packages/core validate.ts and owed.ts), for a
 * normalised draft. An investment or redemption takes its instrument from its folio. Answers with
 * the draft to write (its new balance's id settled) and the statements its accounts need first.
 */
async function checkRules(
  db: Db,
  input: EntryDraft,
  opts: {
    newOwed: NewOwed | null | undefined;
    now: string;
    previous?: TransactionWithLabels;
    ctx?: BatchContext | undefined;
  },
): Promise<
  EntryAccounts & { draft: EntryDraft; statements: Statement[]; previousCounter: string | null }
> {
  const { newOwed, now, previous, ctx } = opts;
  const byId =
    ctx?.accounts ??
    (await loadEntryAccounts(
      db,
      [input.accountId, input.counterAccountId, input.part?.accountId, previous?.counterAccountId],
      newOwed,
    ));
  const owed = newOwed
    ? withNewOwed(db, input, newOwed, byId, now)
    : { draft: input, statements: [] };
  const { draft } = owed;
  const statements = [...owed.statements, ...moveStarts(db, draft, byId, now)];

  const folio = draft.folioId
    ? await db.query.folios.findFirst({ where: eq(folios.id, draft.folioId) })
    : undefined;
  if (isTradeType(draft.type)) draft.instrumentId = folio?.instrumentId ?? null;
  const [category, instrument] = await Promise.all([
    ctx
      ? ctx.categories.get(draft.categoryId ?? '')
      : draft.categoryId
        ? db.query.categories.findFirst({ where: eq(categories.id, draft.categoryId) })
        : undefined,
    draft.instrumentId
      ? db.query.instruments.findFirst({ where: eq(instruments.id, draft.instrumentId) })
      : undefined,
  ]);
  const account = byId.get(draft.accountId);
  const counterAccount = draft.counterAccountId ? byId.get(draft.counterAccountId) : undefined;
  validateTransaction(draft, { account, counterAccount, category, instrument, folio, previous });
  if (draft.part) {
    validatePart(
      {
        ...draft,
        currency: account!.currency,
        originalAmount: draft.originalAmount ?? null,
        originalCurrency: draft.originalCurrency ?? null,
      },
      draft.part,
      byId.get(draft.part.accountId),
      previous?.part?.accountId,
    );
  }
  const previousCounter = byId.get(previous?.counterAccountId ?? '')?.currency ?? null;
  // validateTransaction throws when the account is missing.
  return { draft, statements, account: account!, counterAccount, previousCounter };
}

/** What a payment is worth: an edit that leaves all of these alone leaves its base amounts too. */
const MONEY_FIELDS = [
  'type',
  'accountId',
  'counterAccountId',
  'amount',
  'originalAmount',
  'originalCurrency',
] as const;

/**
 * The derived amounts stored with a transaction: the account's currency, the received amount
 * for transfers, the rate for its foreign side and the base amounts (SPEC §6.3, v0.5).
 * `previous` is the payment being edited: when nothing of its money changes they stay as they are
 * (v0.64), and else its stored rate is kept while its foreign currency is the same and no new
 * rate is given.
 */
async function derivedAmounts(
  db: Db,
  env: Env,
  draft: TxnDraft,
  rules: EntryAccounts & { previousCounter: string | null },
  givenRate: number | null | undefined,
  previous?: TransactionWithLabels,
  /** Already loaded for a batch (Confirm all ready): no settings or rate query per item. */
  known?: { baseCurrency: string; rates: CurrentRates | null },
) {
  const { account, counterAccount } = rules;
  const { currency } = account;
  const counterAmount = counterAmountFor(draft, currency, counterAccount?.currency);
  if (
    previous &&
    MONEY_FIELDS.every((f) => (draft[f] ?? null) === previous[f]) &&
    counterAmount === previous.counterAmount &&
    (givenRate == null || givenRate === previous.baseRate) &&
    // One saved before Phase 3 has no base amounts: saving it fills them in.
    previous.baseAmount !== null &&
    (draft.type !== 'transfer' || previous.counterBaseAmount !== null)
  ) {
    const { baseRate, baseAmount, counterBaseAmount } = previous;
    return { currency, counterAmount, baseRate, baseAmount, counterBaseAmount };
  }
  const baseCurrency = known?.baseCurrency ?? (await readSettings(db)).baseCurrency;
  // A batch's current rates stand in for the rate given: the same fresh rate resolveBase would use.
  if (givenRate == null && known?.rates) {
    const foreign = foreignSide(currency, counterAccount?.currency, baseCurrency);
    const cross = foreign ? currentCross(known.rates, foreign, baseCurrency) : null;
    if (cross?.fresh) givenRate = cross.rate;
  }
  const sameForeign =
    previous?.baseRate != null &&
    foreignSide(previous.currency, rules.previousCounter, baseCurrency) ===
      foreignSide(currency, counterAccount?.currency, baseCurrency);
  const base = await resolveBase(
    db,
    env,
    baseCurrency,
    {
      currency,
      amount: draft.amount,
      counterCurrency: draft.type === 'transfer' ? counterAccount?.currency : null,
      counterAmount,
    },
    // `null` from the client means "no rate given": use the stored or the current one.
    { given: givenRate ?? null, stored: sameForeign ? previous.baseRate : null },
  );
  return { currency, counterAmount, ...base };
}

/**
 * The columns of a row of core `storedRows`: its labels and its trade live in their own tables.
 * Without `id`, `created_at` and `import_batch_id`, which an edit leaves alone.
 */
function columnsOf(t: Transaction) {
  return {
    date: t.date,
    type: t.type,
    status: t.status,
    source: t.source,
    accountId: t.accountId,
    currency: t.currency,
    amount: t.amount,
    counterAccountId: t.counterAccountId,
    counterAmount: t.counterAmount,
    categoryId: t.categoryId,
    merchant: t.merchant,
    note: t.note,
    refNo: t.refNo,
    location: t.location,
    occurredAt: t.occurredAt,
    utcOffset: t.utcOffset,
    latitude: t.latitude,
    longitude: t.longitude,
    originalAmount: t.originalAmount,
    originalCurrency: t.originalCurrency,
    baseAmount: t.baseAmount,
    baseRate: t.baseRate,
    counterBaseAmount: t.counterBaseAmount,
    amountIsEstimate: t.amountIsEstimate,
    isAdjustment: t.isAdjustment,
    instrumentId: t.instrumentId,
    partOfId: t.partOfId ?? null,
    updatedAt: t.updatedAt,
    deletedAt: t.deletedAt,
  };
}

const insertRow = (db: Db, t: Transaction): Statement =>
  db.insert(transactions).values({ ...columnsOf(t), id: t.id, createdAt: t.createdAt });

const updateRow = (db: Db, t: Transaction): Statement =>
  db.update(transactions).set(columnsOf(t)).where(eq(transactions.id, t.id));

/** The part of a payment as entered, valued at the payment's own rate (SPEC §6.2 *Owed*). */
function enteredPart(
  part: EntryDraft['part'],
  payment: Pick<
    Transaction,
    'amount' | 'currency' | 'originalAmount' | 'originalCurrency' | 'baseAmount'
  >,
): Transaction['part'] {
  return (
    part && {
      ...part,
      currency: partCurrency(payment),
      baseAmount: partBaseAmount(payment.baseAmount, part.amount, partTotal(payment)),
    }
  );
}

/**
 * Whether a linked entry's id, chosen by the device, is one this payment had before (taken off and
 * put back). 409 when it is another entry's: the batch would fail on it.
 */
async function linkedIdKnown(db: Db, id: string, paymentId: string): Promise<boolean> {
  if (id === paymentId) throw validationError('An owed part needs an id of its own', 'part');
  const row = await db.query.transactions.findFirst({
    columns: { partOfId: true },
    where: eq(transactions.id, id),
  });
  if (row && row.partOfId !== paymentId) {
    throw conflict("The owed part's id is already used", 'part');
  }
  return row !== undefined;
}

/** A new transaction's statements (its trade's and labels' too), ready for a batch. */
export interface PreparedTransaction {
  id: string;
  statements: Statement[];
}

/**
 * What a batch of new transactions needs, loaded once (Confirm all ready, SPEC v0.38): their
 * accounts and categories, the live labels when any has labels, the base currency and, when any
 * has a foreign side, the current rates. A handful of queries for up to 25 transactions, within
 * D1's 50 per request.
 * Throws 409 when any falls in a locked month, before anything is written.
 */
export interface BatchContext {
  accounts: Map<string, AccountRow>;
  categories: Map<string, CategoryRow>;
  labelIds: ReadonlySet<string>;
  baseCurrency: string;
  rates: CurrentRates | null;
}

export async function loadBatchContext(
  db: Db,
  env: Env,
  inputs: readonly CreateInput[],
): Promise<BatchContext> {
  await assertMonthsOpen(
    db,
    inputs.map((t) => t.date),
  );
  const accountIds = [
    ...new Set(inputs.flatMap((t) => [t.accountId, t.counterAccountId ?? null]).filter(isId)),
  ];
  const categoryIds = [...new Set(inputs.map((t) => t.categoryId ?? null).filter(isId))];
  const [accountRows, categoryRows, labelRows, settingsNow] = await Promise.all([
    accountIds.length
      ? db.select().from(accounts).where(inArray(accounts.id, accountIds))
      : Promise.resolve([]),
    categoryIds.length
      ? db.select().from(categories).where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    inputs.some((t) => t.labelIds?.length)
      ? db.select({ id: labels.id }).from(labels).where(isNull(labels.deletedAt))
      : Promise.resolve([]),
    readSettings(db),
  ]);
  const byId = new Map(accountRows.map((a) => [a.id, a]));
  const base = settingsNow.baseCurrency;
  const foreign = new Set<string>();
  for (const t of inputs) {
    const account = byId.get(t.accountId);
    const counter = t.counterAccountId ? byId.get(t.counterAccountId) : undefined;
    const side = account ? foreignSide(account.currency, counter?.currency, base) : null;
    if (side) foreign.add(side);
  }
  return {
    accounts: byId,
    categories: new Map(categoryRows.map((c) => [c.id, c])),
    labelIds: new Set(labelRows.map((l) => l.id)),
    baseCurrency: base,
    rates: foreign.size > 0 ? await currentRates(db, env, base, [...foreign, base]) : null,
  };
}

/**
 * Validate a new transaction and build its statements (its trade's, labels', linked entry's and
 * new balance's too), without writing.
 * With `ctx` (a batch) the rules run on what the context loaded; fund buys and sells are not
 * batched (they need their folio and holding), nor are owed parts (SPEC v0.64).
 */
export async function prepareTransaction(
  db: Db,
  env: Env,
  parsed: CreateInput,
  ctx?: BatchContext,
): Promise<PreparedTransaction> {
  const { labelIds, part, newOwed, ...input } = parsed;
  const now = nowIso();
  const id = input.id ?? newId();
  const entry = normalizeTxnDraft({
    ...input,
    counterAccountId: input.counterAccountId ?? null,
    counterAmount: input.counterAmount ?? null,
    categoryId: input.categoryId ?? null,
    originalAmount: input.originalAmount ?? null,
    originalCurrency: input.originalCurrency ?? null,
    instrumentId: input.instrumentId ?? null,
    folioId: input.folioId ?? null,
    quantity: input.quantity ?? null,
    charges: input.charges ?? null,
    occurredAt: input.occurredAt ?? null,
    utcOffset: input.utcOffset ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    part: part ? { ...part, id: part.id ?? newId() } : null,
  });
  if (ctx) {
    if (isTradeType(entry.type)) {
      throw validationError('Fund buys and sells are confirmed one at a time', 'type');
    }
    if (part || newOwed) {
      throw validationError(
        'An entry with an owed part is saved one at a time',
        part ? 'part' : 'newOwed',
      );
    }
  } else {
    await assertMonthsOpen(db, [entry.date]);
    if (part?.id) await linkedIdKnown(db, part.id, id);
  }
  const rules = await checkRules(db, entry, { newOwed, now, ctx });
  const draft = { ...entry, ...rules.draft };
  const derived = await derivedAmounts(db, env, draft, rules, input.baseRate, undefined, ctx);
  const payment = {
    ...draft,
    ...derived,
    amountIsEstimate: draft.amountIsEstimate ?? false,
  };
  const rows = storedRows({
    ...payment,
    id,
    part: enteredPart(draft.part, payment),
    partOfId: null,
    fxRate: null,
    isAdjustment: false,
    labels: [],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });
  // Everything is written together (D1 runs a batch as one transaction).
  const trade = ctx
    ? []
    : await tradeStatements(
        db,
        { ...draft, transactionId: id, currency: derived.currency },
        undefined,
        now,
      );
  const labelled = labelIds?.length
    ? await labelStatements(
        db,
        rows.map((r) => r.id),
        labelIds,
        now,
        ctx?.labelIds,
      )
    : [];
  return {
    id,
    statements: [...rules.statements, ...rows.map((r) => insertRow(db, r)), ...trade, ...labelled],
  };
}

/**
 * Validate and write a new transaction, its trade and its labels in one batch, with `extra`
 * statements in the same batch (the Inbox marks its messages there). Returns the id.
 * A caller whose client chose the id asks `recordedTransaction` first: a known id writes nothing.
 */
export async function createTransaction(
  db: Db,
  env: Env,
  parsed: CreateInput,
  extra: Statement[] = [],
): Promise<string> {
  const { id, statements } = await prepareTransaction(db, env, parsed);
  await db.batch([...statements, ...extra] as [Statement, ...Statement[]]);
  return id;
}

/** The part after an edit: missing keeps it, null removes it; a payment keeps its linked id. */
function editedPart(previous: TransactionWithLabels, input: UpdateInput): EntryDraft['part'] {
  if (input.part === null) return null;
  const before = previous.part;
  if (input.part === undefined) {
    if (before && input.type !== undefined && input.type !== previous.type) {
      throw validationError(
        'This has an owed part: remove it, or enter it again, to change the type',
        'part',
      );
    }
    return before;
  }
  return { ...input.part, id: before?.id ?? input.part.id ?? newId() };
}

/**
 * Validate an edit and write it in one batch, with its trade, labels and linked entry. `previous`
 * is the live payment as entered. Missing fields are unchanged, null clears.
 */
export async function updateTransaction(
  db: Db,
  env: Env,
  previous: TransactionWithLabels,
  parsed: UpdateInput,
): Promise<void> {
  const { labelIds, part: _part, newOwed, ...input } = parsed;
  const merged = { ...previous, part: editedPart(previous, parsed) };
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  const entry = normalizeTxnDraft(merged);
  // Locked months (SPEC §6.4): neither the old nor the new date may be in one.
  await assertMonthsOpen(db, [previous.date, entry.date]);
  const now = nowIso();
  const rules = await checkRules(db, entry, { newOwed, now, previous });
  const draft = { ...entry, ...rules.draft };
  const derived = await derivedAmounts(db, env, draft, rules, input.baseRate, previous);
  const payment = { ...draft, ...derived };
  const [main, linked] = storedRows({
    ...payment,
    part: enteredPart(draft.part, payment),
    updatedAt: now,
  });

  const linkedStatements: Statement[] = [];
  const isNewPart = linked !== undefined && !previous.part;
  if (linked) {
    // Taken off and put back with the same id: the deleted row comes back.
    const known = !isNewPart || (parsed.part?.id && (await linkedIdKnown(db, linked.id, main.id)));
    linkedStatements.push(known ? updateRow(db, linked) : insertRow(db, linked));
  } else if (previous.part) {
    linkedStatements.push(
      db
        .update(transactions)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(transactions.id, previous.part.id)),
    );
  }

  const trade = await tradeStatements(
    db,
    { ...draft, transactionId: main.id, currency: derived.currency },
    await liveTradeOf(db, main.id),
    now,
  );
  const kept = previous.labels.map((l) => l.id);
  let labelled: Statement[] = [];
  if (labelIds) {
    labelled = await labelStatements(db, linked ? [main.id, linked.id] : [main.id], labelIds, now);
  } else if (isNewPart) {
    labelled = await labelStatements(db, [linked.id], kept, now, new Set(kept));
  }
  // A new balance comes first: the rows refer to it.
  await db.batch([
    ...rules.statements,
    updateRow(db, main),
    ...linkedStatements,
    ...trade,
    ...labelled,
  ] as [Statement, ...Statement[]]);
}
