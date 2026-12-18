/**
 * The history import's configuration (SPEC §6.5), kept in the git-ignored
 * `data/import/import-config.json`: which sheet columns are which accounts, how the expense app's
 * categories map onto the app's, and the owner-approved corrections. A synthetic example is
 * committed as `scripts/import/import-config.example.json`.
 */
import { z } from 'zod';
import { AccountTypeSchema, CurrencySchema, MonthSchema } from '../schemas';

const DecimalText = z
  .string()
  .regex(/^\d+(\.\d+)?$/, { message: 'Write the amount as a plain number, e.g. "250000.50"' });

export const ImportAccountConfigSchema = z.object({
  /** The cash sheet's column header (e.g. "PNB"). */
  column: z.string().min(1),
  /** The account's name in the app. */
  name: z.string().min(1).max(60),
  type: AccountTypeSchema,
  /** A foreign currency column must hold `=<amount>*<rate>` wherever it isn't 0. */
  currency: CurrencySchema,
});
export type ImportAccountConfig = z.infer<typeof ImportAccountConfigSchema>;

export const CorrectionSchema = z.discriminatedUnion('kind', [
  z.object({
    /** A real-estate purchase the sheet left out of Counted Expense: add it as Property. */
    kind: z.literal('addProperty'),
    month: MonthSchema,
    amount: DecimalText,
    note: z.string().max(200).optional(),
  }),
  z.object({
    /** The part of Counted Expense the expense app doesn't itemise is real estate. */
    kind: z.literal('unitemisedToProperty'),
    month: MonthSchema,
    note: z.string().max(200).optional(),
  }),
]);
export type Correction = z.infer<typeof CorrectionSchema>;

/** What an expense-app row type becomes; `skip` for balance corrections. */
export const ExportTypeSchema = z.enum(['expense', 'refund', 'skip']);

/** An app category as "Parent" or "Parent > Child", by name (starter categories only). */
const CategoryPath = z.string().min(1);

export const KeywordRuleSchema = z.object({
  /** Only rows in this export category (normalised name); any category when omitted. */
  from: z.string().optional(),
  /** A case-insensitive regular expression tested against the note and description. */
  match: z.string().min(1),
  to: CategoryPath,
});
export type KeywordRule = z.infer<typeof KeywordRuleSchema>;

export const ImportConfigSchema = z.object({
  files: z.object({
    /** File names inside the config's folder (`data/import/`). */
    cashSheet: z.string().min(1),
    expenses: z.string().min(1),
  }),
  baseCurrency: CurrencySchema.default('INR'),
  cashSheet: z.object({
    tab: z.string().default('Net Asset'),
    accounts: z.array(ImportAccountConfigSchema).min(1),
    /** Months whose row only repeats the previous balances: combined with the next month. */
    placeholderMonths: z.array(MonthSchema).default([]),
    /** At go-live: the last month to import (later rows are ignored). */
    lastMonth: MonthSchema.optional(),
  }),
  expenses: z.object({
    /** The export's main account; every other export account is a trip ledger → a label. */
    mainAccount: z.string().min(1),
    /** The export's "Income/Expense" values. */
    types: z.record(z.string(), ExportTypeSchema).default({
      'Exp.': 'expense',
      Income: 'refund',
      'Income Balance': 'skip',
      'Modified Bal.': 'skip',
    }),
    /** Export category (normalised: no leading emoji, case-insensitive) → app category. */
    categoryMap: z.record(z.string(), CategoryPath).default({}),
    keywordRules: z.array(KeywordRuleSchema).default([]),
    /** Name of the account that holds imported expenses. */
    accountName: z.string().default('Imported expenses'),
  }),
  corrections: z.array(CorrectionSchema).default([]),
});
export type ImportConfig = z.infer<typeof ImportConfigSchema>;
export type ImportConfigInput = z.input<typeof ImportConfigSchema>;
