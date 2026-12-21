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
  type TransactionCreateSchema,
  type TxnDraft,
} from '@mm/core';
import type { BatchItem } from 'drizzle-orm/batch';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import {
  accounts,
  categories,
  folios,
  instruments,
  transactions,
  type TransactionRow,
} from '../db/schema';
import type { AppEnv } from '../env';
import type { Db } from './db';
import { resolveBase } from './fx';
import { setTransactionLabels } from './labels';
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
) {
  const { account, counterAccount } = rules;
  const counterAmount = counterAmountFor(draft, account.currency, counterAccount?.currency);
  const { baseCurrency } = await readSettings(db);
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

/**
 * Validate and write a new transaction (and its trade) in one batch, with `extra` statements in
 * the same batch (the Inbox marks its messages there). Labels are set afterwards. Returns the id.
 */
export async function createTransaction(
  db: Db,
  env: AppEnv['Bindings'],
  parsed: z.output<typeof TransactionCreateSchema>,
  extra: BatchItem<'sqlite'>[] = [],
): Promise<string> {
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
  await assertMonthsOpen(db, [draft.date]);
  const derived = await derivedAmounts(db, env, draft, await checkRules(db, draft), input.baseRate);
  const now = nowIso();
  const id = input.id ?? newId();
  const { folioId, quantity, charges, ...row } = draft;
  // The transaction and its trade are written together (D1 runs a batch as one transaction).
  const trade = await tradeStatements(
    db,
    { ...draft, transactionId: id, currency: derived.currency, folioId, quantity, charges },
    undefined,
    now,
  );
  await db.batch([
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
    ...extra,
  ]);
  if (labelIds) await setTransactionLabels(db, id, labelIds);
  return id;
}
