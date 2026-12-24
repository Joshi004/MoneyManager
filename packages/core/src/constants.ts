/**
 * Fixed lists and limits that the schemas (schemas.ts) and the web app share. Here rather than
 * beside their schemas, so that the web app's main chunk has them without Zod: anything it uses
 * from a module with schemas brings all of that module, and Zod, with it.
 */
import { DEFAULT_DIGIT_GROUPING } from './money';
import type { AccountType, Settings } from './schemas';

export const ACCOUNT_TYPES = ['bank', 'credit_card', 'wallet', 'cash', 'lent', 'other'] as const;

/**
 * Account types that list cards (SPEC §6.1, v0.24): a bank account its debit cards, a credit
 * card account its add-on or replaced cards.
 */
export const CARD_ACCOUNT_TYPES: readonly AccountType[] = ['bank', 'credit_card'];

/** `investment` and `redemption` move money into and out of a holding (SPEC §6.6, Phase 7). */
export const TXN_TYPES = [
  'expense',
  'income',
  'transfer',
  'refund',
  'investment',
  'redemption',
] as const;

export const DEFAULT_SETTINGS: Settings = {
  baseCurrency: 'INR',
  digitGrouping: DEFAULT_DIGIT_GROUPING,
  lastBackupAt: null,
};

/** The most ids `PUT /api/categories/order` takes (D1 allows 100 bound parameters a query). */
export const CATEGORY_ORDER_MAX = 90;

/** Scheduled jobs: exchange rates (Phase 3), stock prices and fund NAVs (Phase 8). */
export const JOB_NAMES = ['fx-rates', 'stock-prices', 'mf-navs'] as const;

/** The largest JSON text of one column of `message_events`. */
export const MESSAGE_EVENT_JSON_MAX = 16 * 1024;

export const MESSAGE_GROUP_KINDS = [
  'single',
  'twins',
  'resent',
  'transfer',
  'investment',
  'fastag',
  'refund',
  'unparsed',
] as const;

export const IGNORE_REASONS = ['not_transaction', 'duplicate', 'not_mine', 'other'] as const;

export const MESSAGE_EVENT_KINDS = [
  'confirmed',
  'merged',
  'ignored',
  'restored',
  'unconfirmed',
] as const;

/** The most items Confirm all ready records at once (D9, SPEC §6.7). */
export const INBOX_BATCH_MAX = 25;
