/**
 * Creating a transaction (SPEC §6.2), shared by `POST /api/transactions` and the Inbox's Confirm
 * (Phase 9b), so both run the same rules: month locks, the business rules, exchange rates and
 * the trade of an investment or redemption.
 */
import {
  counterAmountFor,
  foreignSide,
  isTradeType,
  newId,
  normalizeTxnDraft,
  nowIso,
  validateTransaction,
  validationError,
  type TransactionCreateSchema,
  type TxnDraft,
} from '@mm/core';
import type { BatchItem } from 'drizzle-orm/batch';
import { eq, inArray, isNull } from 'drizzle-orm';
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
  type TransactionRow,
} from '../db/schema';
import type { AppEnv } from '../env';
import type { Db } from './db';
import { currentCross, currentRates, resolveBase, type CurrentRates } from './fx';
import { labelStatements } from './labels';
import { assertMonthsOpen } from './months';
import { readSettings } from './settings';
import { tradeStatements } from './trades';

/**
 * Load what the business rules need and run them (packages/core validate.ts). An investment or
 * redemption takes its instrument from its folio: `draft.instrumentId` is set here.
 */
export async function checkRules(db: Db, draft: TxnDraft, previous?: TxnDraft) {
  const folio = draft.folioId
    ? await db.query.folios.findFirst({ where: eq(folios.id, draft.folioId) })
    : undefined;
  if (isTradeType(draft.type)) draft.instrumentId = folio?.instrumentId ?? null;
  const [account, counterAccount, category, instrument] = await Promise.all([
    db.query.accounts.findFirst({ where: eq(accounts.id, draft.accountId) }),
    draft.counterAccountId
      ? db.query.accounts.findFirst({ where: eq(accounts.id, draft.counterAccountId) })
      : undefined,
    draft.categoryId
      ? db.query.categories.findFirst({ where: eq(categories.id, draft.categoryId) })
      : undefined,
    draft.instrumentId
      ? db.query.instruments.findFirst({ where: eq(instruments.id, draft.instrumentId) })
      : undefined,
  ]);
  validateTransaction(draft, { account, counterAccount, category, instrument, folio, previous });
  // validateTransaction throws when the account is missing.
  return { account: account!, counterAccount };
}

/**
 * The derived amounts stored with a transaction: the account's currency, the received amount
 * for transfers, the rate for its foreign side and the base amounts (SPEC §6.3, v0.5).
 * `previous` is the row being edited: its stored rate is kept while its foreign currency is the
 * same and no new rate is given.
 */
export async function derivedAmounts(
  db: Db,
  env: AppEnv['Bindings'],
  draft: TxnDraft,
  rules: Awaited<ReturnType<typeof checkRules>>,
  givenRate: number | null | undefined,
  previous?: TransactionRow,
  /** Already loaded for a batch (Confirm all ready): no settings or rate query per item. */
  known?: { baseCurrency: string; rates: CurrentRates | null },
) {
  const { account, counterAccount } = rules;
  const counterAmount = counterAmountFor(draft, account.currency, counterAccount?.currency);
  const baseCurrency = known?.baseCurrency ?? (await readSettings(db)).baseCurrency;
  // A batch's current rates stand in for the rate given: the same fresh rate resolveBase would use.
  if (givenRate == null && known?.rates) {
    const foreign = foreignSide(account.currency, counterAccount?.currency, baseCurrency);
    const cross = foreign ? currentCross(known.rates, foreign, baseCurrency) : null;
    if (cross?.fresh) givenRate = cross.rate;
  }
  let stored: number | null = null;
  if (previous?.baseRate != null) {
    const previousCounter = previous.counterAccountId
      ? (await db.query.accounts.findFirst({ where: eq(accounts.id, previous.counterAccountId) }))
          ?.currency
      : null;
    const sameForeign =
      foreignSide(previous.currency, previousCounter, baseCurrency) ===
      foreignSide(account.currency, counterAccount?.currency, baseCurrency);
    if (sameForeign) stored = previous.baseRate;
  }
  const base = await resolveBase(
    db,
    env,
    baseCurrency,
    {
      currency: account.currency,
      amount: draft.amount,
      counterCurrency: draft.type === 'transfer' ? counterAccount?.currency : null,
      counterAmount,
    },
    // `null` from the client means "no rate given": use the stored or the current one.
    { given: givenRate ?? null, stored },
  );
  return { currency: account.currency, counterAmount, ...base };
}

/** A new transaction's statements (its trade's and labels' too), ready for a batch. */
export interface PreparedTransaction {
  id: string;
  statements: BatchItem<'sqlite'>[];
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
  env: AppEnv['Bindings'],
  inputs: readonly z.output<typeof TransactionCreateSchema>[],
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

const isId = (v: string | null | undefined): v is string => typeof v === 'string' && v !== '';

/**
 * Validate a new transaction and build its statements (its trade's and labels' too), without
 * writing.
 * With `ctx` (a batch) the rules run on what the context loaded; fund buys and sells are not
 * batched (they need their folio and holding). Without it, as `createTransaction` always did.
 */
export async function prepareTransaction(
  db: Db,
  env: AppEnv['Bindings'],
  parsed: z.output<typeof TransactionCreateSchema>,
  ctx?: BatchContext,
): Promise<PreparedTransaction> {
  const { labelIds, ...input } = parsed;
  const draft = normalizeTxnDraft({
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
  });
  let rules: Awaited<ReturnType<typeof checkRules>>;
  if (ctx) {
    if (isTradeType(draft.type)) {
      throw validationError('Fund buys and sells are confirmed one at a time', 'type');
    }
    const account = ctx.accounts.get(draft.accountId);
    const counterAccount = draft.counterAccountId
      ? ctx.accounts.get(draft.counterAccountId)
      : undefined;
    const category = draft.categoryId ? ctx.categories.get(draft.categoryId) : undefined;
    validateTransaction(draft, { account, counterAccount, category });
    rules = { account: account!, counterAccount };
  } else {
    await assertMonthsOpen(db, [draft.date]);
    rules = await checkRules(db, draft);
  }
  const derived = await derivedAmounts(
    db,
    env,
    draft,
    rules,
    input.baseRate,
    undefined,
    ctx ? { baseCurrency: ctx.baseCurrency, rates: ctx.rates } : undefined,
  );
  const now = nowIso();
  const id = input.id ?? newId();
  const { folioId, quantity, charges, ...row } = draft;
  // The transaction and its trade are written together (D1 runs a batch as one transaction).
  const trade = ctx
    ? []
    : await tradeStatements(
        db,
        { ...draft, transactionId: id, currency: derived.currency, folioId, quantity, charges },
        undefined,
        now,
      );
  const labelled = labelIds?.length
    ? await labelStatements(db, id, labelIds, now, ctx?.labelIds)
    : [];
  return {
    id,
    statements: [
      db.insert(transactions).values({
        ...row,
        ...derived,
        amountIsEstimate: draft.amountIsEstimate ?? false,
        id,
        isAdjustment: false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      }),
      ...trade,
      ...labelled,
    ],
  };
}

/**
 * Validate and write a new transaction, its trade and its labels in one batch, with `extra`
 * statements in the same batch (the Inbox marks its messages there). Returns the id.
 * A caller whose client chose the id asks `recordedTransaction` first: a known id writes nothing.
 */
export async function createTransaction(
  db: Db,
  env: AppEnv['Bindings'],
  parsed: z.output<typeof TransactionCreateSchema>,
  extra: BatchItem<'sqlite'>[] = [],
): Promise<string> {
  const { id, statements } = await prepareTransaction(db, env, parsed);
  await db.batch([...statements, ...extra] as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return id;
}
