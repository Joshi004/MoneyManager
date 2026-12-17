/**
 * Business rules shared by the API (and usable by the web app for early feedback).
 * Each function throws a DomainError with a clear, user-facing message.
 */
import { conflict, validationError } from './errors';
import type { Account, Category, CategoryKind, TxnType } from './schemas';

export type RuleAccount = Pick<
  Account,
  'id' | 'name' | 'status' | 'currency' | 'openingDate' | 'deletedAt'
>;
export type RuleCategory = Pick<
  Category,
  'id' | 'name' | 'kind' | 'parentId' | 'isSystem' | 'archivedAt' | 'deletedAt'
>;

/** The fields of a transaction the rules look at, after merging an update into the existing row. */
export interface TxnDraft {
  type: TxnType;
  date: string;
  accountId: string;
  counterAccountId: string | null;
  categoryId: string | null;
  amount: number;
}

export interface TxnRuleContext {
  account: RuleAccount | undefined;
  counterAccount?: RuleAccount | undefined;
  category?: RuleCategory | undefined;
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
      return [];
  }
}

/**
 * Normalise a draft so stored rows are consistent: transfers have no category;
 * other types have no counter account.
 */
export function normalizeTxnDraft<T extends TxnDraft>(draft: T): T {
  return draft.type === 'transfer'
    ? { ...draft, categoryId: null }
    : { ...draft, counterAccountId: null };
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
      throw validationError(
        `Transfers between different currencies (${account.currency} → ${counter.currency}) aren't supported yet.`,
        'counterAccountId',
      );
    }
    return;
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
}

/** Rules for creating a category. Returns the kind the new category gets. */
export function validateCategoryCreate(
  input: { kind?: 'expense' | 'income' | undefined; parentId?: string | null | undefined },
  parent: RuleCategory | undefined,
): CategoryKind {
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
  return parent.kind;
}

/** Rules for renaming or archiving a category. System categories can't be changed. */
export function validateCategoryUpdate(
  category: RuleCategory,
  update: { name?: string | undefined; archived?: boolean | undefined },
): void {
  if (category.isSystem && (update.name !== undefined || update.archived !== undefined)) {
    throw conflict(`${category.name} is a system category and can't be renamed or archived`);
  }
}

/** Rules for editing an account that may already have transactions. */
export function validateAccountUpdate(
  account: Pick<Account, 'name' | 'currency' | 'openingDate'>,
  update: { currency?: string | undefined; openingDate?: string | undefined },
  usage: { transactionCount: number; earliestTransactionDate: string | null },
): void {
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
