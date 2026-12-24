/**
 * Business rules shared by the API (and usable by the web app for early feedback).
 * Each function throws a DomainError with a clear, user-facing message.
 */
import { conflict, validationError } from './errors';
import type { InstrumentType } from './investments';
import { CARD_ACCOUNT_TYPES } from './constants';
import type { Account, Category, CategoryKind, TxnType } from './schemas';

export type RuleAccount = Pick<
  Account,
  'id' | 'name' | 'status' | 'currency' | 'openingDate' | 'deletedAt'
>;
export type RuleCategory = Pick<
  Category,
  'id' | 'name' | 'kind' | 'parentId' | 'isSystem' | 'archivedAt' | 'deletedAt'
>;
export interface RuleInstrument {
  id: string;
  name: string;
  type: InstrumentType;
  currency: string;
  archivedAt: string | null;
  deletedAt: string | null;
}
export interface RuleFolio {
  id: string;
  instrumentId: string;
  platform: string;
  status: 'active' | 'inactive';
  deletedAt: string | null;
}

/** The fields of a transaction the rules look at, after merging an update into the existing row. */
export interface TxnDraft {
  type: TxnType;
  date: string;
  accountId: string;
  counterAccountId: string | null;
  categoryId: string | null;
  amount: number;
  /** Transfers: the amount received (required when the two accounts' currencies differ). */
  counterAmount?: number | null;
  /** A spend in another currency: the amount the merchant charged and its currency. */
  originalAmount?: number | null;
  originalCurrency?: string | null;
  amountIsEstimate?: boolean;
  /** A dividend's instrument, or (set from the folio) an investment's or redemption's. */
  instrumentId?: string | null;
  /** Investments and redemptions (SPEC §6.6, v0.12). */
  folioId?: string | null;
  quantity?: number | null;
  charges?: number | null;
}

export interface TxnRuleContext {
  account: RuleAccount | undefined;
  counterAccount?: RuleAccount | undefined;
  category?: RuleCategory | undefined;
  /** The draft's instrument (a dividend's, or the folio's for an investment or redemption). */
  instrument?: RuleInstrument | undefined;
  folio?: RuleFolio | undefined;
  /** The transaction before this edit; undefined when creating. */
  previous?: TxnDraft | undefined;
}

/** Which category kinds a transaction type may use. Refunds use expense categories. */
export function categoryKindsFor(type: TxnType): CategoryKind[] {
  switch (type) {
    case 'expense':
    case 'refund':
      return ['expense', 'both'];
    case 'income':
      return ['income', 'both'];
    case 'transfer':
    case 'investment':
    case 'redemption':
      return [];
  }
}

/**
 * Normalise a draft so stored rows are consistent: transfers have no category and no original
 * amount; other types have no counter account. Investments and redemptions have no category and
 * no original amount, and only they keep a folio, quantity and charges; an instrument stays on
 * them and on income (a dividend). Only an amount with an original can be estimated.
 */
export function normalizeTxnDraft<T extends TxnDraft>(draft: T): T {
  const trade = draft.type === 'investment' || draft.type === 'redemption';
  const noTrade = trade ? {} : { folioId: null, quantity: null, charges: null };
  const instrument = trade || draft.type === 'income' ? {} : { instrumentId: null };
  const next =
    draft.type === 'transfer'
      ? { ...draft, categoryId: null, originalAmount: null, originalCurrency: null }
      : trade
        ? {
            ...draft,
            counterAccountId: null,
            counterAmount: null,
            categoryId: null,
            originalAmount: null,
            originalCurrency: null,
          }
        : { ...draft, counterAccountId: null, counterAmount: null };
  Object.assign(next, noTrade, instrument);
  const hasOriginal = next.originalAmount != null && next.originalCurrency != null;
  return { ...next, amountIsEstimate: hasOriginal ? Boolean(next.amountIsEstimate) : false };
}

/**
 * The received amount to store for a transfer: the same as the amount sent when both accounts
 * share a currency, otherwise the amount entered. Null for other types.
 */
export function counterAmountFor(
  draft: Pick<TxnDraft, 'type' | 'amount' | 'counterAmount'>,
  currency: string,
  counterCurrency: string | undefined,
): number | null {
  if (draft.type !== 'transfer') return null;
  return counterCurrency === undefined || counterCurrency === currency
    ? draft.amount
    : (draft.counterAmount ?? null);
}

function checkAccount(
  account: RuleAccount | undefined,
  field: 'accountId' | 'counterAccountId',
  draft: TxnDraft,
  previousId: string | null | undefined,
): RuleAccount {
  if (!account || account.deletedAt !== null) throw validationError('Account not found', field);
  // New transactions can't use a closed account; existing ones on it stay editable.
  if (account.status === 'closed' && previousId !== account.id) {
    throw validationError(`${account.name} is closed. Reopen it to add transactions.`, field);
  }
  if (draft.date < account.openingDate) {
    throw validationError(
      `The date is before ${account.name}'s opening date (${account.openingDate}).`,
      'date',
    );
  }
  return account;
}

/** Validate a transaction draft (already normalised) against the rules in SPEC §6 and PLAN 1.14. */
export function validateTransaction(draft: TxnDraft, ctx: TxnRuleContext): void {
  if (!Number.isSafeInteger(draft.amount) || draft.amount <= 0) {
    throw validationError('Amount must be more than zero', 'amount');
  }
  const previous = ctx.previous;
  const account = checkAccount(ctx.account, 'accountId', draft, previous?.accountId);

  if (draft.type === 'transfer') {
    if (!draft.counterAccountId) {
      throw validationError('Choose the account the money goes to', 'counterAccountId');
    }
    if (draft.counterAccountId === draft.accountId) {
      throw validationError('Choose two different accounts', 'counterAccountId');
    }
    const counter = checkAccount(
      ctx.counterAccount,
      'counterAccountId',
      draft,
      previous?.type === 'transfer' ? previous.counterAccountId : undefined,
    );
    if (counter.currency !== account.currency) {
      const received = draft.counterAmount;
      if (received == null || !Number.isSafeInteger(received) || received <= 0) {
        throw validationError(`Enter the amount received in ${counter.currency}`, 'counterAmount');
      }
    }
    return;
  }

  if (draft.type === 'investment' || draft.type === 'redemption') {
    validateTrade(draft, account, ctx);
    return;
  }

  const hasAmount = draft.originalAmount != null;
  const hasCurrency = draft.originalCurrency != null;
  if (hasAmount !== hasCurrency) {
    throw validationError(
      hasAmount ? 'Choose the currency paid in' : 'Enter the amount paid',
      hasAmount ? 'originalCurrency' : 'originalAmount',
    );
  }
  if (hasAmount && (!Number.isSafeInteger(draft.originalAmount) || draft.originalAmount! <= 0)) {
    throw validationError('Amount must be more than zero', 'originalAmount');
  }
  if (hasCurrency && draft.originalCurrency === account.currency) {
    throw validationError(
      `${account.name} is already in ${account.currency}; no other currency to record`,
      'originalCurrency',
    );
  }

  if (!draft.categoryId) throw validationError('Choose a category', 'categoryId');
  const category = ctx.category;
  if (!category || category.deletedAt !== null) {
    throw validationError('Category not found', 'categoryId');
  }
  if (category.archivedAt !== null && previous?.categoryId !== category.id) {
    throw validationError(`${category.name} is archived`, 'categoryId');
  }
  if (!categoryKindsFor(draft.type).includes(category.kind)) {
    throw validationError(
      `${category.name} is ${category.kind === 'income' ? 'an income' : 'an expense'} category and can't be used for ${draft.type === 'income' ? 'income' : `an ${draft.type}`}`,
      'categoryId',
    );
  }
  if (draft.instrumentId) {
    const instrument = ctx.instrument;
    if (!instrument || instrument.deletedAt !== null) {
      throw validationError('Instrument not found', 'instrumentId');
    }
  }
}

/** An investment or redemption: its folio, currency, quantity and charges (SPEC §6.6, v0.12). */
function validateTrade(draft: TxnDraft, account: RuleAccount, ctx: TxnRuleContext): void {
  const buy = draft.type === 'investment';
  if (!draft.folioId) throw validationError('Choose the holding', 'folioId');
  const { folio, instrument, previous } = ctx;
  if (!folio || folio.deletedAt !== null || !instrument || instrument.deletedAt !== null) {
    throw validationError('Holding not found', 'folioId');
  }
  const unchanged = previous?.type === draft.type && previous.folioId === folio.id;
  const label = `${instrument.name} (${folio.platform})`;
  if (instrument.archivedAt !== null && !unchanged) {
    throw validationError(`${instrument.name} is archived`, 'folioId');
  }
  if (buy && folio.status === 'inactive' && !unchanged) {
    throw validationError(`${label} is inactive: no new money goes into it`, 'folioId');
  }
  if (account.currency !== instrument.currency) {
    throw validationError(
      `${instrument.name} is in ${instrument.currency}: ${buy ? 'pay from' : 'receive into'} an account in ${instrument.currency}`,
      'accountId',
    );
  }
  const charges = draft.charges ?? 0;
  if (!Number.isSafeInteger(charges) || charges < 0) {
    throw validationError("Charges can't be negative", 'charges');
  }
  if (buy && charges >= draft.amount) {
    throw validationError('Charges must be less than the amount', 'charges');
  }
  const quantity = draft.quantity ?? null;
  if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity <= 0)) {
    throw validationError('Enter a quantity above zero', 'quantity');
  }
  if (quantity === null && !buy) throw validationError('Enter the quantity sold', 'quantity');
  // A fund's units arrive days later; a stock buy always has its quantity.
  if (quantity === null && instrument.type !== 'mf') {
    throw validationError('Enter the number of shares', 'quantity');
  }
}

/** Rules for creating a category. Returns the kind the new category gets. */
export function validateCategoryCreate(
  input: {
    name?: string | undefined;
    kind?: 'expense' | 'income' | undefined;
    parentId?: string | null | undefined;
    color?: string | null | undefined;
  },
  parent: RuleCategory | undefined,
): CategoryKind {
  if (input.parentId && input.color) throw subCategoryColor();
  if (!input.parentId) {
    if (!input.kind) throw validationError('Choose expense or income', 'kind');
    return input.kind;
  }
  if (!parent || parent.deletedAt !== null)
    throw validationError('Parent category not found', 'parentId');
  if (parent.parentId !== null) {
    throw validationError('Sub-categories can only be one level deep', 'parentId');
  }
  if (parent.isSystem)
    throw validationError(`${parent.name} can't have sub-categories`, 'parentId');
  if (parent.archivedAt !== null) throw validationError(`${parent.name} is archived`, 'parentId');
  if (input.kind && input.kind !== parent.kind) {
    throw validationError(
      `A sub-category of ${parent.name} must be a ${parent.kind} category`,
      'kind',
    );
  }
  if (input.name !== undefined) assertNotReservedName(input.name, parent);
  return parent.kind;
}

/**
 * "Other" is reserved as a sub-category name (SPEC §6.2, v0.48): the sub-level Other is the
 * parent itself (D4). Top-level names are unaffected.
 */
export function assertNotReservedName(name: string, parent: Pick<Category, 'name'>): void {
  if (name.trim().toLowerCase() === 'other') {
    throw validationError(`“Other” already means ${parent.name} itself`, 'name');
  }
}

/**
 * A new order for a group of siblings (SPEC §6.2, v0.48) must hold exactly the group's active,
 * non-system categories, once each; otherwise the list changed meanwhile.
 */
export function validateCategoryOrder(
  ids: readonly string[],
  siblings: readonly Pick<Category, 'id' | 'isSystem' | 'archivedAt' | 'deletedAt'>[],
): void {
  const expected = new Set(
    siblings
      .filter((c) => !c.isSystem && c.archivedAt === null && c.deletedAt === null)
      .map((c) => c.id),
  );
  const given = new Set(ids);
  if (
    given.size !== ids.length ||
    given.size !== expected.size ||
    ids.some((id) => !expected.has(id))
  ) {
    throw conflict('The categories changed. Reload and try again', 'ids');
  }
}

/**
 * Rules for editing a category. System categories can't be renamed or archived, but their icon
 * and colour can change (SPEC §6.2); a sub-category has no colour of its own (v0.32).
 */
export function validateCategoryUpdate(
  category: RuleCategory,
  update: {
    name?: string | undefined;
    archived?: boolean | undefined;
    color?: string | null | undefined;
  },
  /** A sub-category's parent, for the reserved-name rule. */
  parent?: Pick<Category, 'name'>,
): void {
  if (category.isSystem && (update.name !== undefined || update.archived !== undefined)) {
    throw conflict(`${category.name} is a system category and can't be renamed or archived`);
  }
  if (category.parentId !== null && update.color) throw subCategoryColor();
  if (
    category.parentId !== null &&
    update.name !== undefined &&
    update.name.trim().toLowerCase() !== category.name.trim().toLowerCase()
  ) {
    assertNotReservedName(update.name, parent ?? { name: 'the category' });
  }
}

/** A sub-category shares its parent's colour (SPEC §6.2, v0.32); its icon can be its own. */
const subCategoryColor = () =>
  validationError('A sub-category uses its parent category’s colour', 'color');

/** Rules for editing an account that may already have transactions. */
export function validateAccountUpdate(
  account: Pick<Account, 'name' | 'type' | 'currency' | 'openingDate'>,
  update: {
    type?: Account['type'] | undefined;
    currency?: string | undefined;
    openingDate?: string | undefined;
  },
  usage: {
    transactionCount: number;
    earliestTransactionDate: string | null;
    /** Linked entries on it: parts of payments (SPEC §6.2 *Owed*). */
    partCount?: number;
  },
): void {
  if (update.type !== undefined && update.type !== account.type && usage.partCount) {
    throw conflict(
      `Payments have parts owed by ${account.name}, so it stays an Owed balance`,
      'type',
    );
  }
  if (
    update.currency !== undefined &&
    update.currency !== account.currency &&
    usage.transactionCount > 0
  ) {
    throw conflict(
      `${account.name} already has transactions, so its currency can't change`,
      'currency',
    );
  }
  if (
    update.openingDate !== undefined &&
    usage.earliestTransactionDate !== null &&
    update.openingDate > usage.earliestTransactionDate
  ) {
    throw validationError(
      `${account.name} has transactions from ${usage.earliestTransactionDate}; the opening date can't be later than that`,
      'openingDate',
    );
  }
}

/** The fields of an account the digit rules look at, after merging an update into the stored row. */
export type DigitAccount = Pick<
  Account,
  'id' | 'name' | 'type' | 'institution' | 'last4' | 'cards' | 'status'
>;

const TYPE_NAME: Record<Account['type'], string> = {
  bank: 'A bank account',
  credit_card: 'A credit card',
  wallet: 'A wallet',
  cash: 'A cash account',
  lent: 'An Owed balance',
  other: 'An other account',
};

/** An institution compared loosely: trimmed, lower case, single spaces. Null when blank. */
function institutionKey(institution: string | null): string | null {
  const key = (institution ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return key || null;
}

/** An account's digits: its last 4, then each card's. */
function digitsOf(account: Pick<Account, 'last4' | 'cards'>): string[] {
  return [...(account.last4 ? [account.last4] : []), ...account.cards.map((c) => c.last4)];
}

/**
 * The digit rules (SPEC §6.1, v0.24), so an SMS's digits always lead to one account:
 * - cards only on bank and credit card accounts;
 * - no digits twice on one account (its last 4 and its cards);
 * - within one institution, no two active accounts share digits. Accounts without an
 *   institution, and closed ones, aren't compared. Closed cards (v0.26) count like open ones:
 *   they still match older messages.
 * `others` are the other accounts (the account itself is skipped by id).
 */
export function validateAccountDigits(
  account: DigitAccount,
  others: readonly DigitAccount[],
): void {
  if (account.cards.length > 0 && !CARD_ACCOUNT_TYPES.includes(account.type)) {
    throw validationError(
      `${TYPE_NAME[account.type]} can't have cards: remove them first`,
      'cards',
    );
  }
  const seen = new Set<string>();
  for (const digits of digitsOf(account)) {
    if (seen.has(digits)) throw validationError(`·· ${digits} is listed twice`, 'cards');
    seen.add(digits);
  }
  const key = institutionKey(account.institution);
  if (account.status !== 'active' || key === null) return;
  for (const other of others) {
    if (other.id === account.id || other.status !== 'active') continue;
    if (institutionKey(other.institution) !== key) continue;
    const theirs = new Set(digitsOf(other));
    for (const digits of seen) {
      if (theirs.has(digits)) {
        throw validationError(
          `·· ${digits} is already on ${other.name}`,
          digits === account.last4 ? 'last4' : 'cards',
        );
      }
    }
  }
}
