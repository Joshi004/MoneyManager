/**
 * Database schema (Cloudflare D1 / SQLite) via Drizzle.
 * R13: money is INTEGER minor units + a currency code. R14: `date` is TEXT 'YYYY-MM-DD'.
 * R15: every user-data table has id (UUIDv7), created_at, updated_at, deleted_at; soft delete only.
 * Never edit an applied migration (R17): change this file, then `pnpm db:generate` a new one.
 */
import type { AccountCard } from '@mm/core';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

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
    /** JSON `[{ last4, name }]`: a bank account's debit cards, a credit card's add-on or replaced cards (SPEC v0.24). */
    cards: text('cards_json', { mode: 'json' })
      .$type<AccountCard[]>()
      .notNull()
      .default(sql`'[]'`),
    /** JSON `[name]`: the names on the account, as banks print them (SPEC v0.23). */
    holderNames: text('holder_names_json', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    openingBalance: integer('opening_balance').notNull().default(0),
    openingDate: text('opening_date').notNull(),
    status: text('status', { enum: ['active', 'closed'] })
      .notNull()
      .default('active'),
    closedOn: text('closed_on'),
    notes: text('notes'),
    /** The balance has no meaning (e.g. "Imported expenses", SPEC §6.5): not shown, not offered in pickers. */
    hideBalance: integer('hide_balance', { mode: 'boolean' }).notNull().default(false),
    /** Set on rows written by the history import (Phase 5); null for everything else. */
    importBatchId: text('import_batch_id'),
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
    // SPEC §6.2 (v0.30, v0.32; U3): keys from CATEGORY_ICONS / CATEGORY_COLORS, validated by Zod
    // (no CHECK, so the curated lists can grow without a migration). Null = suggested at read time.
    icon: text('icon'),
    color: text('color'),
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
    type: text('type', {
      enum: ['expense', 'income', 'transfer', 'refund', 'investment', 'redemption'],
    }).notNull(),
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
    // From an SMS (SPEC v0.23, Phase 9b): when it happened (UTC ISO), the UTC offset there in
    // minutes, and where the phone was. Null on manual and imported rows.
    occurredAt: text('occurred_at'),
    utcOffset: integer('utc_offset'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    // Multi-currency (SPEC §6.3, Phase 3). base_rate: the rate used for the foreign side
    // ("1 foreign = x base" × 10¹⁰), stored on the row; no link to fx_rates. fx_rate (REAL, from
    // Phase 1) is unused and always null (R13).
    originalAmount: integer('original_amount'),
    originalCurrency: text('original_currency'),
    baseAmount: integer('base_amount'),
    fxRate: real('fx_rate'),
    baseRate: integer('base_rate'),
    counterBaseAmount: integer('counter_base_amount'),
    amountIsEstimate: integer('amount_is_estimate', { mode: 'boolean' }).notNull().default(false),
    isAdjustment: integer('is_adjustment', { mode: 'boolean' }).notNull().default(false),
    importBatchId: text('import_batch_id'),
    /**
     * The instrument an `investment` or `redemption` moves money into or out of (required), or
     * that paid a dividend (`income`, optional). SPEC §6.2, §6.6 (Phase 7).
     */
    instrumentId: text('instrument_id').references(() => instruments.id),
    /**
     * A linked entry (SPEC §6.2 *Owed*, Phase 15): the payment it belongs to; the shapes are in
     * core owed.ts. No foreign key, like `categories.parent_id`: a restore inserts by id, so a
     * linked entry can come before its payment.
     */
    partOfId: text('part_of_id'),
    ...timestamps,
  },
  (t) => [
    // One live linked entry per payment, and how its payment finds it.
    uniqueIndex('transactions_part_of_idx')
      .on(t.partOfId)
      .where(sql`${t.partOfId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index('transactions_date_idx').on(t.date),
    index('transactions_instrument_idx').on(t.instrumentId),
    index('transactions_import_batch_idx').on(t.importBatchId),
    index('transactions_account_idx').on(t.accountId),
    index('transactions_counter_account_idx').on(t.counterAccountId),
    index('transactions_category_idx').on(t.categoryId),
    check('transactions_amount_check', sql`${t.amount} > 0`),
    check(
      'transactions_type_check',
      sql`${t.type} IN ('expense','income','transfer','refund','investment','redemption')`,
    ),
    check(
      'transactions_instrument_check',
      sql`${t.type} NOT IN ('investment','redemption') OR ${t.instrumentId} IS NOT NULL`,
    ),
    check('transactions_status_check', sql`${t.status} IN ('pending','confirmed','ignored')`),
    check(
      'transactions_source_check',
      sql`${t.source} IN ('manual','sms','email','statement','import')`,
    ),
  ],
);

/**
 * Every captured SMS as received (SPEC §6.7, Phase 9b). The app parses them; the server only
 * stores them and the owner's decision. `body_hash` is the SHA-256 of the text with whitespace
 * collapsed: the same text within 24 hours is stored once (v0.27).
 */
export const rawMessages = sqliteTable(
  'raw_messages',
  {
    id: text('id').primaryKey(),
    channel: text('channel', { enum: ['paste', 'shortcut', 'mac'] }).notNull(),
    sender: text('sender'),
    body: text('body').notNull(),
    bodyHash: text('body_hash').notNull(),
    /** When it arrived (UTC ISO); a paste's is the time it was pasted. */
    receivedAt: text('received_at').notNull(),
    utcOffset: integer('utc_offset'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    status: text('status', { enum: ['pending', 'confirmed', 'merged', 'ignored'] })
      .notNull()
      .default('pending'),
    /** The transaction it was confirmed as or merged into. */
    transactionId: text('transaction_id').references(() => transactions.id),
    decidedAt: text('decided_at'),
    ...timestamps,
  },
  (t) => [
    index('raw_messages_hash_idx').on(t.bodyHash),
    index('raw_messages_status_idx').on(t.status),
    index('raw_messages_transaction_idx').on(t.transactionId),
    check('raw_messages_channel_check', sql`${t.channel} IN ('paste','shortcut','mac')`),
    check(
      'raw_messages_status_check',
      sql`${t.status} IN ('pending','confirmed','merged','ignored')`,
    ),
  ],
);

/**
 * The message decision log (SPEC §6.7, v0.30–0.31, UX_PLAN U2): one row per Inbox decision,
 * appended and never rewritten. The JSON columns hold what the app proposed and what was saved,
 * for the Message dataset (§6.10). `unconfirmed` is for U8's bulk Undo: it is in the CHECK now
 * because SQLite can't alter a CHECK without rebuilding the table.
 */
export const messageEvents = sqliteTable(
  'message_events',
  {
    id: text('id').primaryKey(),
    kind: text('kind', {
      enum: ['confirmed', 'merged', 'ignored', 'restored', 'unconfirmed'],
    }).notNull(),
    /** The raw message ids the decision applied to (1–90). */
    messageIdsJson: text('message_ids_json').notNull(),
    /** How the parsers grouped them: single, twins, resent, transfer, investment, … */
    groupKind: text('group_kind'),
    /** One template id per message, null for a message no template read. */
    templateIdsJson: text('template_ids_json'),
    /** TEMPLATES_VERSION; null when an older app sent no event (v0.31). */
    parserVersion: text('parser_version'),
    proposalJson: text('proposal_json'),
    resultJson: text('result_json'),
    changedFieldsJson: text('changed_fields_json'),
    /** Confirmed from the form (1) or with one tap on the card (0). */
    editorOpened: integer('editor_opened', { mode: 'boolean' }).notNull().default(false),
    ignoreReason: text('ignore_reason', {
      enum: ['not_transaction', 'duplicate', 'not_mine', 'other'],
    }),
    transactionId: text('transaction_id').references(() => transactions.id),
    ...timestamps,
  },
  (t) => [
    index('message_events_transaction_idx').on(t.transactionId),
    index('message_events_created_idx').on(t.createdAt),
    check(
      'message_events_kind_check',
      sql`${t.kind} IN ('confirmed','merged','ignored','restored','unconfirmed')`,
    ),
    check(
      'message_events_ignore_reason_check',
      sql`${t.ignoreReason} IN ('not_transaction','duplicate','not_mine','other')`,
    ),
  ],
);

/**
 * One import of a bank or card statement (SPEC §6.8, v0.54; Phase 11): one row per press of Add.
 * The file is read in the browser; neither it nor its name is stored (names hold account
 * numbers). Balances are in the account's currency, signed like the app's (card debt < 0). Undo
 * soft-deletes it with its lines.
 */
export const statementImports = sqliteTable(
  'statement_imports',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    /** The parser's id, e.g. `hdfc-bank` (no CHECK, so a new parser needs no migration). */
    parser: text('parser').notNull(),
    parserVersion: integer('parser_version').notNull(),
    /** SHA-256 of the file. */
    fileHash: text('file_hash').notNull(),
    periodFrom: text('period_from').notNull(),
    periodTo: text('period_to').notNull(),
    openingBalance: integer('opening_balance').notNull(),
    closingBalance: integer('closing_balance').notNull(),
    /** Every row of the statement, stored as a line or not. */
    rowCount: integer('row_count').notNull(),
    ...timestamps,
  },
  (t) => [index('statement_imports_account_idx').on(t.accountId)],
);

/**
 * A statement row that was added, or linked to a transaction already in the app: the raw record
 * behind it (SPEC §6.8, v0.54). Rows left alone and rows in closed months aren't stored. One row
 * per account and fingerprint, updated in place when it is handled again after an Undo or after
 * its transaction was deleted (so the unique index covers soft-deleted rows too).
 */
export const statementLines = sqliteTable(
  'statement_lines',
  {
    id: text('id').primaryKey(),
    /** The import that handled it last. */
    importId: text('import_id')
      .notNull()
      .references(() => statementImports.id),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    fingerprint: text('fingerprint').notNull(),
    /** The booking date. */
    date: text('date').notNull(),
    /** The signed effect on the account. */
    amount: integer('amount').notNull(),
    /** The running balance after the row; null when the statement prints none (cards). */
    balance: integer('balance'),
    description: text('description').notNull(),
    refNo: text('ref_no'),
    status: text('status', { enum: ['added', 'matched'] }).notNull(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => transactions.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('statement_lines_account_fingerprint_idx').on(t.accountId, t.fingerprint),
    index('statement_lines_import_idx').on(t.importId),
    index('statement_lines_transaction_idx').on(t.transactionId),
    check('statement_lines_status_check', sql`${t.status} IN ('added','matched')`),
  ],
);

/**
 * Current exchange rates, one row per currency (no history; SPEC v0.5): units of `currency` per
 * 1 USD × 10¹⁰ (packages/core fx.ts), as published on `rate_date`. Updated in place by the daily
 * job. USD is implicit and never stored.
 */
export const fxRates = sqliteTable(
  'fx_rates',
  {
    id: text('id').primaryKey(),
    currency: text('currency').notNull().unique(),
    rateScaled: integer('rate_scaled').notNull(),
    rateDate: text('rate_date').notNull(),
    source: text('source', { enum: ['jsdelivr', 'frankfurter', 'peg', 'fixture'] }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    check('fx_rates_rate_check', sql`${t.rateScaled} > 0`),
    check('fx_rates_source_check', sql`${t.source} IN ('jsdelivr','frankfurter','peg','fixture')`),
  ],
);

/** One row per scheduled or manual job run (System status). Pruned after 180 days. */
export const jobRuns = sqliteTable(
  'job_runs',
  {
    id: text('id').primaryKey(),
    job: text('job').notNull(),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    status: text('status', { enum: ['running', 'success', 'failed'] }).notNull(),
    message: text('message'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('job_runs_job_started_idx').on(t.job, t.startedAt),
    check('job_runs_status_check', sql`${t.status} IN ('running','success','failed')`),
  ],
);

/**
 * One month's close (SPEC §6.4, Phase 4). `figures_json` holds the full tally (core MonthTally)
 * stored at lock time, with headline figures as columns for the months list; all null while open.
 */
export const monthCloses = sqliteTable(
  'month_closes',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull().unique(),
    status: text('status', { enum: ['open', 'locked'] })
      .notNull()
      .default('open'),
    kind: text('kind', { enum: ['full', 'snapshot_only'] })
      .notNull()
      .default('full'),
    figuresJson: text('figures_json'),
    totalCash: integer('total_cash'),
    income: integer('income'),
    countedExpense: integer('counted_expense'),
    netInvested: integer('net_invested'),
    fxEffect: integer('fx_effect'),
    unaccountedSpend: integer('unaccounted_spend'),
    legacyTotalCash: integer('legacy_total_cash'),
    totalReduction: integer('total_reduction'),
    deficit: integer('deficit'),
    assetValue: integer('asset_value'),
    // Legacy figures added in SPEC v0.7 (Phase 5); an imported month stores the sheet's values.
    fixedIncome: integer('fixed_income'),
    otherIncome: integer('other_income'),
    invested: integer('invested'),
    /** The sheet's Extracted Money (imported months only; live months record it as expenses). */
    extracted: integer('extracted'),
    /** The sheet's Counted Expense as typed (imported months; corrections are listed separately). */
    sheetCountedExpense: integer('sheet_counted_expense'),
    realizedPassiveIncome: integer('realized_passive_income'),
    marketGain: integer('market_gain'),
    /** A month skipped in the sheet: the later month its figures are combined into. */
    combinedInto: text('combined_into'),
    importBatchId: text('import_batch_id'),
    notes: text('notes'),
    lockedAt: text('locked_at'),
    /** JSON list of `{ at, reason }`, one per unlock. */
    unlockLogJson: text('unlock_log_json').notNull().default('[]'),
    ...timestamps,
  },
  (t) => [
    check('month_closes_status_check', sql`${t.status} IN ('open','locked')`),
    check('month_closes_kind_check', sql`${t.kind} IN ('full','snapshot_only')`),
  ],
);

/** The actual closing balance of an account for a month, in its currency (one row, updated in place). */
export const accountSnapshots = sqliteTable(
  'account_snapshots',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    balance: integer('balance').notNull(),
    source: text('source', { enum: ['manual', 'statement', 'import'] })
      .notNull()
      .default('manual'),
    /**
     * The live starting balance beside the cash sheet's figure (SPEC §6.1, v0.59): the next month
     * opens from it. The import never writes it, so a re-run keeps it.
     */
    correctedBalance: integer('corrected_balance'),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('account_snapshots_month_account_idx').on(t.month, t.accountId),
    check('account_snapshots_source_check', sql`${t.source} IN ('manual','statement','import')`),
  ],
);

/**
 * Month-end rates stored with a month's close (SPEC §6.3/§6.4): "1 currency = x base" × 10¹⁰.
 * `opening_rate` is set only when the previous month has no rate of its own.
 */
export const monthRates = sqliteTable(
  'month_rates',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(),
    currency: text('currency').notNull(),
    closingRate: integer('closing_rate').notNull(),
    closingSource: text('closing_source', { enum: ['fetched', 'latest', 'owner'] }).notNull(),
    rateDate: text('rate_date'),
    openingRate: integer('opening_rate'),
    /** Imported months store the owner's rate from the sheet (`closing_source = 'owner'`). */
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('month_rates_month_currency_idx').on(t.month, t.currency),
    check('month_rates_closing_check', sql`${t.closingRate} > 0`),
    check('month_rates_source_check', sql`${t.closingSource} IN ('fetched','latest','owner')`),
  ],
);

/**
 * Month-end rates kept only for the reports' currency view (SPEC §6.9, v0.8): "1 currency = x
 * base" × 10¹⁰, the month_rates convention, for months whose close has no rate for that currency.
 * System data like fx_rates (no soft delete); never read by a month's close.
 */
export const reportRates = sqliteTable(
  'report_rates',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(),
    currency: text('currency').notNull(),
    rate: integer('rate').notNull(),
    /** The day the source published the rate for (the last working day of the month). */
    rateDate: text('rate_date').notNull(),
    source: text('source', { enum: ['frankfurter', 'peg', 'fixture'] }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('report_rates_month_currency_idx').on(t.month, t.currency),
    check('report_rates_rate_check', sql`${t.rate} > 0`),
    check('report_rates_source_check', sql`${t.source} IN ('frankfurter','peg','fixture')`),
  ],
);

/** Free-text labels on transactions, for trips and events (SPEC §6.2, v0.7). */
export const labels = sqliteTable(
  'labels',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    // Unique case-insensitively among labels that aren't deleted.
    uniqueIndex('labels_name_idx')
      .on(sql`lower(${t.name})`)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

/**
 * Which labels a transaction has. One row per pair, kept on soft delete: attaching a label again
 * clears `deleted_at` instead of inserting a duplicate.
 */
export const transactionLabels = sqliteTable(
  'transaction_labels',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => transactions.id),
    labelId: text('label_id')
      .notNull()
      .references(() => labels.id),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('transaction_labels_pair_idx').on(t.transactionId, t.labelId),
    index('transaction_labels_label_idx').on(t.labelId),
  ],
);

/** One run of the history import (SPEC §6.5): what it read and wrote. */
export const importBatches = sqliteTable(
  'import_batches',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ['history', 'portfolio'] }).notNull(),
    /** JSON `{ fileName: sha256 }` of the source files. */
    sourceHashesJson: text('source_hashes_json').notNull(),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    /** JSON counts per table written. */
    countsJson: text('counts_json').notNull().default('{}'),
    status: text('status', { enum: ['applied', 'failed'] }).notNull(),
    ...timestamps,
  },
  (t) => [
    check('import_batches_kind_check', sql`${t.kind} IN ('history','portfolio')`),
    check('import_batches_status_check', sql`${t.status} IN ('applied','failed')`),
  ],
);

/*
 * Investments (SPEC §6.6, Phase 7). Scales (R13, packages/core investments.ts):
 * - quantity: integer thousandths of a unit (MF units have 3 decimals; a share is 1000);
 * - price: integer ten-thousandths of the instrument's currency per unit (AMFI NAVs have 4
 *   decimals);
 * - amount and charges: minor units of the instrument's currency, like every other amount.
 */

/** A stock or mutual-fund scheme. Archived, never deleted (R15). */
export const instruments = sqliteTable(
  'instruments',
  {
    id: text('id').primaryKey(),
    type: text('type', { enum: ['equity', 'mf'] }).notNull(),
    name: text('name').notNull(),
    /** NSE trading symbol, e.g. `RELIANCE` (equity only). */
    symbol: text('symbol'),
    /** AMFI scheme code, e.g. `122639` (mutual funds only). */
    amfiCode: text('amfi_code'),
    isin: text('isin'),
    /** Equity: a sector from the fixed list; MF: the fund category (e.g. Flexi Cap). */
    sector: text('sector'),
    currency: text('currency').notNull().default('INR'),
    archivedAt: text('archived_at'),
    notes: text('notes'),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('instruments_symbol_idx')
      .on(t.symbol)
      .where(sql`${t.type} = 'equity' AND ${t.deletedAt} IS NULL`),
    uniqueIndex('instruments_amfi_code_idx')
      .on(t.amfiCode)
      .where(sql`${t.amfiCode} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    check('instruments_type_check', sql`${t.type} IN ('equity','mf')`),
    check(
      'instruments_identifier_check',
      sql`(${t.type} = 'equity' AND ${t.symbol} IS NOT NULL) OR (${t.type} = 'mf' AND ${t.amfiCode} IS NOT NULL)`,
    ),
  ],
);

/**
 * Where an instrument is held: one row per instrument and platform. `inactive` = still held and
 * counted, but no new money goes in (SPEC §6.6).
 */
export const folios = sqliteTable(
  'folios',
  {
    id: text('id').primaryKey(),
    instrumentId: text('instrument_id')
      .notNull()
      .references(() => instruments.id),
    /** e.g. Zerodha, Groww, Earlier app. */
    platform: text('platform').notNull(),
    folioNumber: text('folio_number'),
    status: text('status', { enum: ['active', 'inactive'] })
      .notNull()
      .default('active'),
    notes: text('notes'),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    // A second folio of one scheme on the same platform gets its own platform label.
    uniqueIndex('folios_instrument_platform_idx')
      .on(t.instrumentId, sql`lower(${t.platform})`)
      .where(sql`${t.deletedAt} IS NULL`),
    check('folios_status_check', sql`${t.status} IN ('active','inactive')`),
  ],
);

/**
 * One change to a holding. Holdings (quantity, average cost, P&L) are calculated from these,
 * never stored (SPEC §6.6).
 * - buy / opening: quantity > 0, amount = cost > 0. An MF buy may leave quantity and price null
 *   ("units pending") until the owner enters the units.
 * - sell: quantity > 0 sold, amount = proceeds > 0.
 * - adjustment (split, bonus, demerger, correction): signed quantity and signed amount (cost)
 *   changes; at least one non-zero.
 */
export const trades = sqliteTable(
  'trades',
  {
    id: text('id').primaryKey(),
    folioId: text('folio_id')
      .notNull()
      .references(() => folios.id),
    date: text('date').notNull(),
    kind: text('kind', { enum: ['buy', 'sell', 'opening', 'adjustment'] }).notNull(),
    adjustmentKind: text('adjustment_kind', {
      enum: ['split', 'bonus', 'demerger', 'correction'],
    }),
    quantity: integer('quantity'),
    price: integer('price'),
    amount: integer('amount').notNull(),
    charges: integer('charges'),
    /** The `investment` or `redemption` transaction that created it; null for imported trades. */
    transactionId: text('transaction_id').references(() => transactions.id),
    notes: text('notes'),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    index('trades_folio_date_idx').on(t.folioId, t.date),
    index('trades_transaction_idx').on(t.transactionId),
    check('trades_kind_check', sql`${t.kind} IN ('buy','sell','opening','adjustment')`),
    check(
      'trades_adjustment_kind_check',
      sql`(${t.kind} = 'adjustment') = (${t.adjustmentKind} IS NOT NULL) AND (${t.adjustmentKind} IS NULL OR ${t.adjustmentKind} IN ('split','bonus','demerger','correction'))`,
    ),
    check(
      'trades_quantity_check',
      sql`CASE ${t.kind}
        WHEN 'buy' THEN ${t.quantity} IS NULL OR ${t.quantity} > 0
        WHEN 'adjustment' THEN ${t.quantity} IS NOT NULL AND (${t.quantity} <> 0 OR ${t.amount} <> 0)
        ELSE ${t.quantity} IS NOT NULL AND ${t.quantity} > 0
      END`,
    ),
    check('trades_amount_check', sql`${t.kind} = 'adjustment' OR ${t.amount} > 0`),
    check('trades_price_check', sql`${t.price} IS NULL OR ${t.price} > 0`),
    check('trades_charges_check', sql`${t.charges} IS NULL OR ${t.charges} >= 0`),
  ],
);

/**
 * An instrument's current price: the last known one, with the date it is for (SPEC v0.17). One
 * live row per instrument, updated in place by Update prices, a manual entry or the import.
 * Month-end prices are kept with the month close instead (Phase 8.7).
 */
export const prices = sqliteTable(
  'prices',
  {
    id: text('id').primaryKey(),
    instrumentId: text('instrument_id')
      .notNull()
      .references(() => instruments.id),
    date: text('date').notNull(),
    price: integer('price').notNull(),
    source: text('source', { enum: ['manual', 'sheet', 'api'] }).notNull(),
    importBatchId: text('import_batch_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('prices_instrument_idx')
      .on(t.instrumentId)
      .where(sql`${t.deletedAt} IS NULL`),
    check('prices_price_check', sql`${t.price} > 0`),
    check('prices_source_check', sql`${t.source} IN ('manual','sheet','api')`),
  ],
);

/**
 * Month-end prices stored with a month's close (SPEC §6.4, v0.17/v0.21; PLAN 8.7c), like
 * `month_rates`: one per instrument held at the month's end, prefilled from the price sources for
 * the month's last day (`fetched`), else the current price (`latest`), or entered by the owner
 * (`owner`); editable until the month is locked. `price_date` is the date the price is for.
 */
export const monthPrices = sqliteTable(
  'month_prices',
  {
    id: text('id').primaryKey(),
    month: text('month').notNull(),
    instrumentId: text('instrument_id')
      .notNull()
      .references(() => instruments.id),
    /** × 10⁴, like `prices.price`. */
    price: integer('price').notNull(),
    priceDate: text('price_date'),
    source: text('source', { enum: ['fetched', 'latest', 'owner'] }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('month_prices_month_instrument_idx').on(t.month, t.instrumentId),
    check('month_prices_price_check', sql`${t.price} > 0`),
    check('month_prices_source_check', sql`${t.source} IN ('fetched','latest','owner')`),
  ],
);

/**
 * Monthly limits per top-level category (SPEC §6.11, v0.30; UX_PLAN U5). Dated rows carried
 * forward: the limit for month M is the live row with the largest `start_month` ≤ M. A NULL
 * `amount` means "no limit from this month". Converted to the base currency once, when saved
 * (`base_rate` as on transactions: "1 currency = x base" × 10¹⁰; NULL in the base currency).
 * Which categories may have one (top-level, expense or both, not system) is checked by the API.
 */
export const categoryLimits = sqliteTable(
  'category_limits',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    startMonth: text('start_month').notNull(),
    amount: integer('amount'),
    currency: text('currency').notNull(),
    baseAmount: integer('base_amount'),
    baseRate: integer('base_rate'),
    pacing: text('pacing', { enum: ['linear', 'upfront'] }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('category_limits_category_month_idx')
      .on(t.categoryId, t.startMonth)
      .where(sql`${t.deletedAt} IS NULL`),
    check('category_limits_amount_check', sql`${t.amount} IS NULL OR ${t.amount} > 0`),
    check('category_limits_pacing_check', sql`${t.pacing} IN ('linear','upfront')`),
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
export type RawMessageRow = typeof rawMessages.$inferSelect;
export type MessageEventRow = typeof messageEvents.$inferSelect;
export type StatementImportRecord = typeof statementImports.$inferSelect;
export type StatementLineRecord = typeof statementLines.$inferSelect;
export type SettingRow = typeof settings.$inferSelect;
export type FxRateRow = typeof fxRates.$inferSelect;
export type JobRunRow = typeof jobRuns.$inferSelect;
export type MonthCloseRow = typeof monthCloses.$inferSelect;
export type AccountSnapshotRow = typeof accountSnapshots.$inferSelect;
export type MonthRateRow = typeof monthRates.$inferSelect;
export type LabelRow = typeof labels.$inferSelect;
export type TransactionLabelRow = typeof transactionLabels.$inferSelect;
export type ImportBatchRow = typeof importBatches.$inferSelect;
export type InstrumentRow = typeof instruments.$inferSelect;
export type FolioRow = typeof folios.$inferSelect;
export type TradeRow = typeof trades.$inferSelect;
export type PriceRow = typeof prices.$inferSelect;
export type CategoryLimitRow = typeof categoryLimits.$inferSelect;
