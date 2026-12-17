/**
 * Database schema (Cloudflare D1 / SQLite) via Drizzle.
 * R13: money is INTEGER minor units + a currency code. R14: `date` is TEXT 'YYYY-MM-DD'.
 * R15: every user-data table has id (UUIDv7), created_at, updated_at, deleted_at; soft delete only.
 * Never edit an applied migration (R17): change this file, then `pnpm db:generate` a new one.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    type: text('type', {
      enum: ['bank', 'credit_card', 'wallet', 'cash', 'lent', 'other'],
    }).notNull(),
    institution: text('institution'),
    currency: text('currency').notNull(),
    last4: text('last4'),
    openingBalance: integer('opening_balance').notNull().default(0),
    openingDate: text('opening_date').notNull(),
    status: text('status', { enum: ['active', 'closed'] })
      .notNull()
      .default('active'),
    closedOn: text('closed_on'),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [
    check(
      'accounts_type_check',
      sql`${t.type} IN ('bank','credit_card','wallet','cash','lent','other')`,
    ),
    check('accounts_status_check', sql`${t.status} IN ('active','closed')`),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    parentId: text('parent_id'),
    kind: text('kind', { enum: ['expense', 'income', 'both'] }).notNull(),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    archivedAt: text('archived_at'),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index('categories_parent_idx').on(t.parentId),
    check('categories_kind_check', sql`${t.kind} IN ('expense','income','both')`),
  ],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    type: text('type', { enum: ['expense', 'income', 'transfer', 'refund'] }).notNull(),
    status: text('status', { enum: ['pending', 'confirmed', 'ignored'] })
      .notNull()
      .default('confirmed'),
    source: text('source', { enum: ['manual', 'sms', 'email', 'statement', 'import'] })
      .notNull()
      .default('manual'),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    currency: text('currency').notNull(),
    amount: integer('amount').notNull(),
    counterAccountId: text('counter_account_id').references(() => accounts.id),
    counterAmount: integer('counter_amount'),
    categoryId: text('category_id').references(() => categories.id),
    merchant: text('merchant'),
    note: text('note'),
    refNo: text('ref_no'),
    location: text('location'),
    // Multi-currency (SPEC §6.3): nullable until Phase 3.
    originalAmount: integer('original_amount'),
    originalCurrency: text('original_currency'),
    baseAmount: integer('base_amount'),
    fxRate: real('fx_rate'),
    isAdjustment: integer('is_adjustment', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('transactions_date_idx').on(t.date),
    index('transactions_account_idx').on(t.accountId),
    index('transactions_counter_account_idx').on(t.counterAccountId),
    index('transactions_category_idx').on(t.categoryId),
    check('transactions_amount_check', sql`${t.amount} > 0`),
    check('transactions_type_check', sql`${t.type} IN ('expense','income','transfer','refund')`),
    check('transactions_status_check', sql`${t.status} IN ('pending','confirmed','ignored')`),
    check(
      'transactions_source_check',
      sql`${t.source} IN ('manual','sms','email','statement','import')`,
    ),
  ],
);

/** Key/value settings; `value` holds JSON. */
export const settings = sqliteTable('settings', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  ...timestamps,
});

export type AccountRow = typeof accounts.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type SettingRow = typeof settings.$inferSelect;
