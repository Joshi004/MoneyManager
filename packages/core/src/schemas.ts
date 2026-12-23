/**
 * Zod schemas and types shared by the API and the web app (R12).
 * JSON field names are camelCase; database columns are snake_case (see apps/api/src/db/schema.ts).
 */
import { z } from 'zod';
import { CategoryColorSchema, CategoryIconSchema } from './category-style';
import { MONTH_RE, isValidDate, isoUtcOffset } from './dates';
import { FOLIO_STATUSES, INSTRUMENT_TYPES } from './investments';
import { DEFAULT_DIGIT_GROUPING } from './money';

// ---------- Primitives ----------

export const IdSchema = z.uuid({ message: 'Invalid id' });

export const DateSchema = z
  .string()
  .refine(isValidDate, { message: 'Use a real date in the form YYYY-MM-DD' });

export const MonthSchema = z
  .string()
  .regex(MONTH_RE, { message: 'Use a month in the form YYYY-MM' });

export const CurrencySchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/, { message: 'Use a 3-letter currency code, e.g. INR' }));

/** Integer minor units. Never a float (R13). */
export const MinorSchema = z.int({ message: 'Amount must be a whole number of minor units' });
export const PositiveMinorSchema = MinorSchema.positive({
  message: 'Amount must be more than zero',
});

const name = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { message: 'Name is required' })
    .max(max, { message: `At most ${max} characters` });

/** Optional free text: empty strings become null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `At most ${max} characters` })
    .nullish()
    .transform((s) => (s ? s : null));

/** An ISO date and time with a trailing Z or an offset, kept as sent. */
const IsoDateTimeSchema = z.iso.datetime({ offset: true, message: 'Use an ISO date and time' });
/** A UTC moment as an ISO string (a trailing Z or an offset; stored as UTC). */
const OccurredAtSchema = IsoDateTimeSchema.transform((s) => new Date(s).toISOString());
/** Minutes east of UTC, e.g. 330 for India. */
const UtcOffsetSchema = z.int().min(-720).max(840);
const LatitudeSchema = z.number().min(-90).max(90);
const LongitudeSchema = z.number().min(-180).max(180);

// ---------- Enums ----------

export const ACCOUNT_TYPES = ['bank', 'credit_card', 'wallet', 'cash', 'lent', 'other'] as const;
export const AccountTypeSchema = z.enum(ACCOUNT_TYPES);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const AccountStatusSchema = z.enum(['active', 'closed']);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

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
export const TxnTypeSchema = z.enum(TXN_TYPES);
export type TxnType = z.infer<typeof TxnTypeSchema>;

export const TxnStatusSchema = z.enum(['pending', 'confirmed', 'ignored']);
export type TxnStatus = z.infer<typeof TxnStatusSchema>;

export const TxnSourceSchema = z.enum(['manual', 'sms', 'email', 'statement', 'import']);
export type TxnSource = z.infer<typeof TxnSourceSchema>;

/** `both` is used only by system categories ("Uncategorized", "Unaccounted"). */
export const CategoryKindSchema = z.enum(['expense', 'income', 'both']);
export type CategoryKind = z.infer<typeof CategoryKindSchema>;

export const DigitGroupingSchema = z.enum(['international', 'indian']);

// ---------- Entities (API responses) ----------

/**
 * A card on an account (SPEC §6.1, v0.24): its last 4 digits and an optional name. A blocked or
 * replaced card is marked closed (v0.26) and kept, so older records still find the account;
 * cards stored before v0.26 have no `closed` and are open.
 */
export const AccountCardSchema = z.object({
  last4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, { message: 'Enter exactly 4 digits' }),
  name: optionalText(40),
  closed: z.boolean().optional(),
});
export type AccountCard = z.infer<typeof AccountCardSchema>;

const AccountCardsSchema = z.array(AccountCardSchema).max(10, { message: 'At most 10 cards' });
/** The names on an account, as banks print them (SPEC §6.1, v0.23). */
const HolderNamesSchema = z.array(name(60)).max(5, { message: 'At most 5 names' });

const timestamps = {
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
};

export const AccountSchema = z.object({
  id: IdSchema,
  name: z.string(),
  type: AccountTypeSchema,
  institution: z.string().nullable(),
  currency: z.string(),
  last4: z.string().nullable(),
  cards: z.array(AccountCardSchema),
  holderNames: z.array(z.string()),
  openingBalance: MinorSchema,
  openingDate: DateSchema,
  status: AccountStatusSchema,
  closedOn: DateSchema.nullable(),
  notes: z.string().nullable(),
  /** The balance has no meaning ("Imported expenses"): not shown, not offered in pickers. */
  hideBalance: z.boolean(),
  ...timestamps,
});
export type Account = z.infer<typeof AccountSchema>;

/** A label on transactions, for trips and events (SPEC §6.2). */
export const LabelSchema = z.object({
  id: IdSchema,
  name: z.string(),
  ...timestamps,
});
export type Label = z.infer<typeof LabelSchema>;

/** How a transaction carries its labels (sorted by name). */
export const LabelRefSchema = z.object({ id: IdSchema, name: z.string() });
export type LabelRef = z.infer<typeof LabelRefSchema>;

export const CategorySchema = z.object({
  id: IdSchema,
  name: z.string(),
  parentId: IdSchema.nullable(),
  kind: CategoryKindSchema,
  isSystem: z.boolean(),
  archivedAt: z.string().nullable(),
  sortOrder: z.int(),
  /** Null until the owner picks one: shown with `categoryStyle` (SPEC §6.2, v0.30, v0.32). */
  icon: CategoryIconSchema.nullable(),
  /** Null until picked; only a top-level category's colour is used (v0.32). */
  color: CategoryColorSchema.nullable(),
  ...timestamps,
});
export type Category = z.infer<typeof CategorySchema>;

/**
 * Somebody else's part of a payment (SPEC §6.2 *Owed*, v0.63): on an expense, what they owe; on an
 * income, what they paid back. It is stored as an entry of its own on their balance (owed.ts).
 */
export const TransactionPartSchema = z.object({
  /** The linked entry's id. */
  id: IdSchema,
  /** The Owed balance (an account of type `lent`). */
  accountId: IdSchema,
  /** In `currency`, the one the payment was made in. */
  amount: PositiveMinorSchema,
  currency: z.string(),
  /** The payment's base amount × this part (null while the payment has none). */
  baseAmount: MinorSchema.nullable(),
  /** What it is for ("Deposit"); expenses only. */
  note: z.string().nullable(),
});
export type TransactionPart = z.infer<typeof TransactionPartSchema>;

export const TransactionSchema = z.object({
  id: IdSchema,
  date: DateSchema,
  type: TxnTypeSchema,
  status: TxnStatusSchema,
  source: TxnSourceSchema,
  accountId: IdSchema,
  /** The account's currency (denormalised so summaries need no join). */
  currency: z.string(),
  amount: PositiveMinorSchema,
  counterAccountId: IdSchema.nullable(),
  counterAmount: MinorSchema.nullable(),
  categoryId: IdSchema.nullable(),
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  refNo: z.string().nullable(),
  location: z.string().nullable(),
  /** When it happened (UTC ISO) and the UTC offset there, in minutes; from an SMS (v0.23). */
  occurredAt: z.string().nullable(),
  utcOffset: z.int().nullable(),
  /** Where the phone was when the SMS arrived (v0.23); how it's shown is open (Q13). */
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  // Multi-currency (SPEC §6.3). Original: what the merchant charged, if not in the account's
  // currency. Base: the amount in the base currency (null until a rate is found).
  originalAmount: MinorSchema.nullable(),
  originalCurrency: z.string().nullable(),
  /** True while the account amount is only estimated from the original amount and a rate. */
  amountIsEstimate: z.boolean(),
  baseAmount: MinorSchema.nullable(),
  /** Transfers: the received side in the base currency. */
  counterBaseAmount: MinorSchema.nullable(),
  /**
   * The rate this transaction used for its foreign side ("1 foreign = x base", scaled by 10¹⁰;
   * see fx.ts foreignSide). Null when everything is in the base currency.
   */
  baseRate: z.int().nullable(),
  /** Unused since Phase 3 (superseded by `baseRate`); always null. */
  fxRate: z.number().nullable(),
  isAdjustment: z.boolean(),
  /** An investment's or redemption's instrument, or the instrument that paid a dividend. */
  instrumentId: IdSchema.nullable(),
  /** Investments and redemptions: the trade they created (SPEC §6.6, v0.12). */
  folioId: IdSchema.nullable(),
  /** Units × 1000 (`QUANTITY_SCALE`); null for a mutual-fund buy whose units are pending. */
  quantity: z.int().nullable(),
  /** Brokerage and taxes, part of `amount` (minor units). */
  charges: MinorSchema.nullable(),
  labels: z.array(LabelRefSchema),
  /**
   * Somebody else's part (v0.63). The API answers with payments as they were entered: an income
   * with a part is stored as a transfer (owed.ts `storedRows`), but never shown as one. Missing on
   * rows cached or queued by an older version of the app.
   */
  part: TransactionPartSchema.nullish(),
  /** The payment this linked entry belongs to: it can't be changed on its own (v0.63). */
  partOfId: IdSchema.nullish(),
  ...timestamps,
});
export type Transaction = z.infer<typeof TransactionSchema>;

export const SettingsSchema = z.object({
  baseCurrency: z.string(),
  digitGrouping: DigitGroupingSchema,
  /** When a backup was last downloaded from the app, on any device (SPEC §6.10, v0.48). */
  lastBackupAt: z.string().nullable(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  baseCurrency: 'INR',
  digitGrouping: DEFAULT_DIGIT_GROUPING,
  lastBackupAt: null,
};

// ---------- API inputs ----------

export const AccountCreateSchema = z.object({
  id: IdSchema.optional(),
  name: name(60),
  type: AccountTypeSchema,
  institution: optionalText(60),
  currency: CurrencySchema,
  last4: z
    .string()
    .trim()
    .nullish()
    .transform((s) => (s ? s : null))
    .pipe(
      z
        .string()
        .regex(/^\d{4}$/, { message: 'Enter exactly 4 digits' })
        .nullable(),
    ),
  cards: AccountCardsSchema.default([]),
  holderNames: HolderNamesSchema.default([]),
  openingBalance: MinorSchema.default(0),
  openingDate: DateSchema,
  notes: optionalText(500),
});
export type AccountCreate = z.input<typeof AccountCreateSchema>;

// No defaults here: a partial update without the opening balance, the cards or the names must
// leave them unchanged. A list that is given replaces the stored one.
export const AccountUpdateSchema = AccountCreateSchema.omit({ id: true })
  .extend({
    openingBalance: MinorSchema,
    cards: AccountCardsSchema,
    holderNames: HolderNamesSchema,
  })
  .partial();
export type AccountUpdate = z.input<typeof AccountUpdateSchema>;

export const AccountCloseSchema = z.object({ closedOn: DateSchema.optional() });

export const CategoryCreateSchema = z.object({
  id: IdSchema.optional(),
  name: name(40),
  /** A sub-category takes its parent's kind; `kind` is required for a top-level category. */
  parentId: IdSchema.nullish(),
  kind: z.enum(['expense', 'income']).optional(),
  icon: CategoryIconSchema.nullish(),
  /** Top-level categories only; a sub-category shares its parent's (v0.32). */
  color: CategoryColorSchema.nullish(),
});
export type CategoryCreate = z.input<typeof CategoryCreateSchema>;

export const CategoryUpdateSchema = z.object({
  name: name(40).optional(),
  archived: z.boolean().optional(),
  sortOrder: z.int().optional(),
  /** null goes back to the suggested icon or colour. */
  icon: CategoryIconSchema.nullable().optional(),
  color: CategoryColorSchema.nullable().optional(),
});
export type CategoryUpdate = z.input<typeof CategoryUpdateSchema>;

/** The most ids `PUT /api/categories/order` takes (D1 allows 100 bound parameters a query). */
export const CATEGORY_ORDER_MAX = 90;

/**
 * A new order for one group of siblings (SPEC §6.2, v0.48): the top-level categories of a kind
 * (`parentId` null, `kind` required) or one category's sub-categories. `ids` must be exactly the
 * group's active, non-system categories.
 */
export const CategoryOrderSchema = z
  .object({
    parentId: IdSchema.nullable(),
    kind: z.enum(['expense', 'income']).optional(),
    ids: z.array(IdSchema).min(1).max(CATEGORY_ORDER_MAX),
  })
  .superRefine((value, ctx) => {
    if (value.parentId === null && !value.kind) {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Choose expense or income' });
    }
  });
export type CategoryOrder = z.infer<typeof CategoryOrderSchema>;

/** Somebody else's part of a payment, as sent (SPEC §6.2 *Owed*, v0.63). */
export const TransactionPartInputSchema = z.object({
  /** The linked entry's id, chosen by the device; an edit keeps the stored one. */
  id: IdSchema.optional(),
  accountId: IdSchema,
  amount: PositiveMinorSchema,
  note: optionalText(500),
});
export type TransactionPartInput = z.input<typeof TransactionPartInputSchema>;

/**
 * An Owed balance to create with the entry that uses it (v0.63), as its account, its other account
 * or its part's. Nothing is created when the id exists; when another open balance has the same
 * name and currency, the entry uses that one.
 */
export const NewOwedSchema = z.object({
  id: IdSchema,
  name: name(60),
  currency: CurrencySchema,
});
export type NewOwed = z.infer<typeof NewOwedSchema>;

export const TransactionCreateSchema = z.object({
  id: IdSchema.optional(),
  date: DateSchema,
  type: TxnTypeSchema,
  accountId: IdSchema,
  counterAccountId: IdSchema.nullish(),
  amount: PositiveMinorSchema,
  /** Transfers between different currencies: the amount received, in the destination's currency. */
  counterAmount: PositiveMinorSchema.nullish(),
  /** A spend in another currency: what the merchant charged, and in which currency. */
  originalAmount: PositiveMinorSchema.nullish(),
  originalCurrency: CurrencySchema.nullish(),
  amountIsEstimate: z.boolean().optional(),
  /**
   * The rate for the foreign side, "1 foreign = x base", scaled by 10¹⁰. Optional: the server
   * keeps a stored rate on edit, or uses the current rate if it's at most 7 days old.
   */
  baseRate: z.int().positive({ message: 'Enter a rate above zero' }).nullish(),
  categoryId: IdSchema.nullish(),
  merchant: optionalText(100),
  note: optionalText(500),
  refNo: optionalText(60),
  location: optionalText(100),
  occurredAt: OccurredAtSchema.nullish(),
  utcOffset: UtcOffsetSchema.nullish(),
  latitude: LatitudeSchema.nullish(),
  longitude: LongitudeSchema.nullish(),
  status: TxnStatusSchema.default('confirmed'),
  source: TxnSourceSchema.default('manual'),
  /** A dividend's instrument (income only; investments and redemptions take it from the folio). */
  instrumentId: IdSchema.nullish(),
  /** Investments and redemptions: the folio the trade is in. */
  folioId: IdSchema.nullish(),
  /** Units × 1000; required for a sell and a stock buy, null for pending mutual-fund units. */
  quantity: z.int().positive({ message: 'Enter a quantity above zero' }).nullish(),
  /** Brokerage and taxes included in the amount. */
  charges: MinorSchema.min(0, { message: "Charges can't be negative" }).nullish(),
  /** Replaces the transaction's labels. */
  labelIds: z.array(IdSchema).max(20, { message: 'At most 20 labels' }).optional(),
  /** Expense or income only. In an edit: missing keeps the part, null removes it (v0.63). */
  part: TransactionPartInputSchema.nullish(),
  newOwed: NewOwedSchema.nullish(),
});
export type TransactionCreate = z.input<typeof TransactionCreateSchema>;

/** PUT /api/transactions/:id/labels: allowed in locked months (labels never change totals). */
export const TransactionLabelsSchema = z.object({
  labelIds: z.array(IdSchema).max(20, { message: 'At most 20 labels' }),
});

export const LabelCreateSchema = z.object({
  id: IdSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, { message: 'Enter a name' })
    .max(60, { message: 'At most 60 characters' }),
});
export type LabelCreate = z.input<typeof LabelCreateSchema>;

export const TransactionUpdateSchema = TransactionCreateSchema.omit({ id: true, source: true })
  .partial()
  .extend({ status: TxnStatusSchema.optional() });
export type TransactionUpdate = z.input<typeof TransactionUpdateSchema>;

export const TransactionQuerySchema = z.object({
  month: MonthSchema.optional(),
  accountId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
  type: TxnTypeSchema.optional(),
  label: IdSchema.optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  /** A date range (Phase 6 drill-down), both days included; used instead of `month`. */
  from: DateSchema.optional(),
  to: DateSchema.optional(),
  /** spending = expenses and refunds; income = income. */
  kind: z.enum(['spending', 'income']).optional(),
  /** An exact merchant, compared trimmed and case-insensitively. */
  merchant: z.string().trim().min(1).max(200).optional(),
});
export type TransactionQuery = z.infer<typeof TransactionQuerySchema>;

/** GET /api/spending?month= (UX_PLAN U6). */
export const SpendingQuerySchema = z.object({ month: MonthSchema });

export const FxRateQuerySchema = z.object({
  from: CurrencySchema,
  to: CurrencySchema,
});

export const SettingsUpdateSchema = z
  .object({
    baseCurrency: CurrencySchema,
    digitGrouping: DigitGroupingSchema,
    /** Written by the app once a backup file is saved (v0.48). */
    lastBackupAt: IsoDateTimeSchema.transform((s) => new Date(s).toISOString()),
  })
  .partial();
export type SettingsUpdate = z.input<typeof SettingsUpdateSchema>;

// ---------- Month close (Phase 4, SPEC §6.4) ----------

export const MonthStatusSchema = z.enum(['open', 'locked']);
export type MonthStatus = z.infer<typeof MonthStatusSchema>;
export type MonthKind = 'full' | 'snapshot_only';
export type SnapshotSource = 'manual' | 'statement' | 'import';
/** fetched: a dated source for the month's last day; latest: the current rate; owner: typed. */
export type MonthRateSource = 'fetched' | 'latest' | 'owner';

export const MonthParamSchema = z.object({ month: MonthSchema });

/** Rates are "1 currency = x base", scaled by 10¹⁰ (see fx.ts). */
const scaledRate = z.int().positive({ message: 'Enter a rate above zero' });
export const MonthRatesSchema = z.object({
  rates: z
    .array(
      z.object({
        currency: CurrencySchema,
        closingRate: scaledRate.optional(),
        openingRate: scaledRate.optional(),
      }),
    )
    .min(1)
    .max(50),
});
export type MonthRatesInput = z.input<typeof MonthRatesSchema>;

/** Record a month-end gap; the reason (SPEC v0.45) is appended to the adjustment's note. */
export const MonthAdjustmentSchema = z.object({ accountId: IdSchema, reason: optionalText(200) });
export type MonthAdjustmentInput = z.input<typeof MonthAdjustmentSchema>;

/** Move a gap already covered by a later adjustment to its month (`coveredGap`, SPEC v0.58). */
export const MonthMoveGapSchema = z.object({ accountId: IdSchema, entryId: IdSchema });
export type MonthMoveGapInput = z.input<typeof MonthMoveGapSchema>;
/** Undo it: the entry it was part of, and the adjustment recorded in the month. */
export const MonthMoveGapUndoSchema = z.object({ entryId: IdSchema, transactionId: IdSchema });
export type MonthMoveGapUndo = z.input<typeof MonthMoveGapUndoSchema>;

export const MonthLockSchema = z.object({ notes: optionalText(1000) });
export type MonthLockInput = z.input<typeof MonthLockSchema>;

export const MonthUnlockSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, { message: 'Give a reason for unlocking' })
    .max(500, { message: 'At most 500 characters' }),
});
export type MonthUnlockInput = z.input<typeof MonthUnlockSchema>;

/** Update value (SPEC §6.1, v0.21): the account's right balance on a date, and why. */
export const UpdateValueSchema = z.object({
  date: DateSchema,
  balance: MinorSchema,
  note: z
    .string()
    .trim()
    .min(1, { message: 'Give a reason' })
    .max(500, { message: 'At most 500 characters' }),
});
export type UpdateValueInput = z.input<typeof UpdateValueSchema>;

// ---------- Month totals (core summary.ts, reports) ----------

export interface CategoryTotal {
  /** Top-level category id (sub-categories are rolled up); null when uncategorised. */
  categoryId: string | null;
  name: string;
  amount: number;
}

export interface CurrencyTotals {
  currency: string;
  income: number;
  /** Expenses − refunds. Transfers never count. */
  spending: number;
  expenses: number;
  refunds: number;
  spendingByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
}

// ---------- Spending response (UX_PLAN U6) ----------

/** One category's spending at its own level (a sub-category is not rolled up). */
export interface SpendingByCategory {
  /** null for an expense or refund without a category. */
  categoryId: string | null;
  /** Expenses − refunds, in the base currency's minor units; may be negative. */
  amount: number;
}

export interface SpendingByDay {
  /** `YYYY-MM-DD`, only days with spending or refunds. */
  date: string;
  amount: number;
}

/**
 * GET /api/spending?month=: the month's spending (expenses − refunds) in the base currency, by
 * category and by day, without account balances. The same figures as the summary's `base`
 * spending (SPEC §6.3, §6.11): confirmed, not deleted, "Value change" left out.
 */
export interface SpendingResponse {
  month: string;
  baseCurrency: string;
  total: number;
  byCategory: SpendingByCategory[];
  daily: SpendingByDay[];
  /** Counted rows left out because they have no base amount (foreign ones saved before Phase 3). */
  unconvertedCount: number;
}

// ---------- Exchange rates and jobs ----------

export interface FxRateResponse {
  from: string;
  to: string;
  /** The publication date of the older of the two current rates used (null for USD → USD). */
  rateDate: string | null;
  /** At most 7 days old: used automatically. Otherwise the owner should check or enter a rate. */
  fresh: boolean;
  /** "1 from = rate to", scaled by 10¹⁰ (see fx.ts). */
  rateScaled: number;
  /** The same rate as a decimal string, for display. */
  rate: string;
}

/** Scheduled jobs: exchange rates (Phase 3), stock prices and fund NAVs (Phase 8). */
export const JOB_NAMES = ['fx-rates', 'stock-prices', 'mf-navs'] as const;
export type JobName = (typeof JOB_NAMES)[number];
export const JobNameSchema = z.enum(JOB_NAMES);

export type JobStatus = 'running' | 'success' | 'failed';

export interface JobRun {
  id: string;
  job: string;
  startedAt: string;
  finishedAt: string | null;
  status: JobStatus;
  message: string | null;
}

export interface JobInfo {
  name: JobName;
  label: string;
  /** When it runs, in words. */
  schedule: string;
  lastRun: JobRun | null;
  lastSuccessAt: string | null;
}

/** When the newest stored bank message from a channel was received (System status, v0.48). */
export interface CaptureChannel {
  channel: InboxChannel;
  lastReceivedAt: string | null;
}

export interface JobsResponse {
  jobs: JobInfo[];
  recent: JobRun[];
  /** Every channel, in the order shortcut, mac, paste. */
  capture: CaptureChannel[];
}

// ---------- Portfolio (Phase 7.7, SPEC §6.6 "Portfolio screen") ----------

const quantitySchema = z.int({ message: 'Enter a quantity' });
const ratioPart = z
  .int({ message: 'Enter a whole number' })
  .min(1, { message: 'At least 1' })
  .max(1000, { message: 'At most 1000' });

/** An NSE symbol as typed: trimmed, upper case (e.g. `RELIANCE`, `M&M`, `BAJAJ-AUTO`). */
const SymbolSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9&-]{1,20}$/, { message: 'Use the NSE symbol, e.g. RELIANCE' }));

const AmfiCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{3,8}$/, { message: 'Use the AMFI scheme code, e.g. 122639' });

const PlatformSchema = z
  .string()
  .trim()
  .min(1, { message: 'Enter the platform, e.g. Zerodha' })
  .max(40, { message: 'At most 40 characters' });

export const InstrumentCreateSchema = z.object({
  id: IdSchema.optional(),
  type: z.enum(INSTRUMENT_TYPES),
  name: name(80),
  symbol: SymbolSchema.nullish(),
  amfiCode: AmfiCodeSchema.nullish(),
  /** Equity: a sector from `EQUITY_SECTORS`; MF: the fund category (e.g. Flexi Cap). */
  sector: optionalText(40),
  currency: CurrencySchema.default('INR'),
  notes: optionalText(500),
  /** Its first folio. */
  platform: PlatformSchema,
  folioNumber: optionalText(40),
});
export type InstrumentCreate = z.input<typeof InstrumentCreateSchema>;

/** The type and currency stay as created. */
export const InstrumentUpdateSchema = z
  .object({
    name: name(80),
    symbol: SymbolSchema.nullish(),
    amfiCode: AmfiCodeSchema.nullish(),
    sector: optionalText(40),
    notes: optionalText(500),
  })
  .partial();
export type InstrumentUpdate = z.input<typeof InstrumentUpdateSchema>;

export const FolioCreateSchema = z.object({
  id: IdSchema.optional(),
  instrumentId: IdSchema,
  platform: PlatformSchema,
  folioNumber: optionalText(40),
  status: z.enum(FOLIO_STATUSES).default('active'),
});
export type FolioCreate = z.input<typeof FolioCreateSchema>;

export const FolioUpdateSchema = FolioCreateSchema.omit({ id: true, instrumentId: true })
  .extend({ status: z.enum(FOLIO_STATUSES) })
  .partial();
export type FolioUpdate = z.input<typeof FolioUpdateSchema>;

const manualTradeBase = {
  folioId: IdSchema,
  date: DateSchema,
  notes: optionalText(200),
};

/**
 * A trade entered without a transaction (SPEC v0.13). Buys and sells are investments and
 * redemptions instead. Quantities × 1000, prices × 10⁴, amounts in minor units.
 */
export const ManualTradeSchema = z.discriminatedUnion('kind', [
  z.object({
    ...manualTradeBase,
    kind: z.literal('opening'),
    quantity: quantitySchema.positive({ message: 'Enter a quantity above zero' }),
    price: z.int({ message: 'Enter a price' }).positive({ message: 'Enter a price above zero' }),
  }),
  z.object({
    ...manualTradeBase,
    kind: z.enum(['split', 'bonus']),
    ratioFrom: ratioPart,
    ratioTo: ratioPart,
  }),
  z.object({
    ...manualTradeBase,
    kind: z.literal('correction'),
    /** Signed changes of the quantity and the cost. */
    quantity: quantitySchema,
    amount: MinorSchema,
    /** Part of a demerger the import didn't cover (SPEC v0.18): stored as a `demerger` adjustment. */
    demerger: z.boolean().optional(),
    notes: z
      .string()
      .trim()
      .min(1, { message: 'Say what the correction is for' })
      .max(200, { message: 'At most 200 characters' }),
  }),
  /**
   * Set a holding (SPEC v0.14, Phase 8.6): the folio's quantity and cost on `date`. Stored as the
   * correction that gets there from the trades up to that date.
   */
  z.object({
    ...manualTradeBase,
    kind: z.literal('set'),
    quantity: quantitySchema.nonnegative({ message: "The quantity can't be negative" }),
    cost: MinorSchema.nonnegative({ message: "The cost can't be negative" }),
  }),
]);
export type ManualTradeInput = z.infer<typeof ManualTradeSchema>;
export type ManualTradeCreate = z.input<typeof ManualTradeSchema> & { id?: string };

export const PriceSetSchema = z.object({
  date: DateSchema,
  price: z.int({ message: 'Enter a price' }).positive({ message: 'Enter a price above zero' }),
});
export type PriceSet = z.input<typeof PriceSetSchema>;

/** PUT /api/transactions/:id/units: the units of a pending fund buy. */
export const TransactionUnitsSchema = z.object({
  quantity: quantitySchema.positive({ message: 'Enter a quantity above zero' }),
});

// ---------- Inbox (SPEC §6.7, Phase 9b) ----------

export const InboxChannelSchema = z.enum(['paste', 'shortcut', 'mac']);
export type InboxChannel = z.infer<typeof InboxChannelSchema>;
export const InboxStatusSchema = z.enum(['pending', 'confirmed', 'merged', 'ignored']);
export type InboxStatus = z.infer<typeof InboxStatusSchema>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}

/**
 * The forms a Shortcut field produces (v0.28): an empty string is a field left out, and the
 * coordinates may come as numeric text. A 400 in a background automation loses the SMS unseen.
 */
function forgivingMessage(v: unknown): unknown {
  if (!isPlainObject(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(v)) {
    if (key !== 'body' && typeof value === 'string' && value.trim() === '') continue;
    const numeric =
      (key === 'latitude' || key === 'longitude') &&
      typeof value === 'string' &&
      Number.isFinite(Number(value));
    out[key] = numeric ? Number(value) : value;
  }
  return out;
}

const InboxMessageFieldsSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, { message: 'The message is empty' })
    .max(2000, { message: 'At most 2,000 characters' }),
  sender: optionalText(40),
  /** When it arrived; a paste uses the time it was pasted. Its offset is kept until the end. */
  receivedAt: IsoDateTimeSchema.nullish(),
  utcOffset: UtcOffsetSchema.nullish(),
  latitude: LatitudeSchema.nullish(),
  longitude: LongitudeSchema.nullish(),
  channel: InboxChannelSchema.default('paste'),
});

/**
 * One captured message as a channel sends it. `receivedAt` is stored in UTC, and the UTC offset
 * is read from it when none is sent (`+04:00` → 240; `Z` leaves it empty: SPEC §6.7, v0.28).
 */
export const InboxMessageInSchema = z
  .preprocess(forgivingMessage, InboxMessageFieldsSchema)
  .transform(({ receivedAt, utcOffset, ...m }) => ({
    ...m,
    receivedAt: receivedAt ? new Date(receivedAt).toISOString() : receivedAt,
    utcOffset: utcOffset ?? (receivedAt ? isoUtcOffset(receivedAt) : null),
  }));
export type InboxMessageIn = z.input<typeof InboxMessageFieldsSchema>;

/** A list of messages: at most 100 per request (the app sends a long paste in parts). */
const InboxListSchema = z.object({
  messages: z
    .array(InboxMessageInSchema)
    .min(1, { message: 'Add at least one message' })
    .max(100, { message: 'At most 100 messages at a time' }),
});

/**
 * POST /api/inbox (v0.28): `{ messages: [ … ] }` (paste, the Mac sweep), or one message as a flat
 * object (the iPhone Shortcut), whose channel is `shortcut` unless it says otherwise.
 */
export const InboxPostSchema = z.preprocess(
  (v) =>
    isPlainObject(v) && !('messages' in v)
      ? { messages: [{ ...v, channel: isBlank(v.channel) ? 'shortcut' : v.channel }] }
      : v,
  InboxListSchema,
);
export type InboxPost = z.input<typeof InboxListSchema> | InboxMessageIn;

export interface InboxPostResult {
  added: number;
  duplicates: number;
}

/** A stored message (`raw_messages`). */
export const RawMessageSchema = z.object({
  id: IdSchema,
  channel: InboxChannelSchema,
  sender: z.string().nullable(),
  body: z.string(),
  receivedAt: z.string(),
  utcOffset: z.int().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  status: InboxStatusSchema,
  transactionId: IdSchema.nullable(),
  decidedAt: z.string().nullable(),
});
export type RawMessage = z.infer<typeof RawMessageSchema>;

/** The last confirmed category of a payee (merchant compared trimmed, in lower case). */
export interface PayeeCategory {
  merchant: string;
  categoryId: string;
}

/** GET /api/inbox: pending messages and those decided in the last 3 days. */
export interface InboxResponse {
  messages: RawMessage[];
  payeeCategories: PayeeCategory[];
  /** The newest message received, decided or not ("All caught up · Last message …", v0.38). */
  latest?: { receivedAt: string; channel: InboxChannel } | null;
}

/** The messages an action applies to (at most 90: D1 binds at most 100 parameters). */
export const InboxIdsSchema = z.object({
  messageIds: z
    .array(IdSchema)
    .min(1, { message: 'Pick a message' })
    .max(90, { message: 'At most 90 messages at a time' }),
});
export type InboxIds = z.input<typeof InboxIdsSchema>;

// ---------- Message decision log (SPEC §6.7, v0.30–0.31, UX_PLAN U2) ----------

/** The largest JSON text of one column of `message_events`. */
export const MESSAGE_EVENT_JSON_MAX = 16 * 1024;
const jsonWithin = <T extends z.ZodType>(schema: T) =>
  schema.refine((v) => JSON.stringify(v).length <= MESSAGE_EVENT_JSON_MAX, {
    message: 'Too large to record',
  });

/**
 * A transaction as an Inbox item suggests it (packages/parsers builds it); null fields are for
 * the owner to fill in. Stored in the decision log as written, so it is checked for shape only.
 */
export const InboxDraftSchema = z.object({
  type: TxnTypeSchema,
  accountId: z.string().max(64).nullable(),
  counterAccountId: z.string().max(64).nullable(),
  /** In the account's currency; null when only a foreign amount is known (the form estimates). */
  amount: z.int().nullable(),
  currency: z.string().max(8),
  originalAmount: z.int().nullable(),
  originalCurrency: z.string().max(8).nullable(),
  categoryId: z.string().max(64).nullable(),
  merchant: z.string().max(200).nullable(),
  note: z.string().max(1000).nullable(),
  refNo: z.string().max(100).nullable(),
  date: z.string().max(10),
  occurredAt: z.string().max(40).nullable(),
  utcOffset: z.int().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  folioId: z.string().max(64).nullable(),
  /** Units × 1000 from a fund's message. */
  quantity: z.int().nullable(),
});
export type InboxDraft = z.infer<typeof InboxDraftSchema>;

/** Where a template found a field: offsets into the message's raw body, end exclusive. */
export const SpanSchema = z.object({
  field: z.string().max(20),
  start: z.int().min(0),
  end: z.int().min(0),
});
export type Span = z.infer<typeof SpanSchema>;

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
export const MessageGroupKindSchema = z.enum(MESSAGE_GROUP_KINDS);
export type MessageGroupKind = z.infer<typeof MessageGroupKindSchema>;

export const IGNORE_REASONS = ['not_transaction', 'duplicate', 'not_mine', 'other'] as const;
export const IgnoreReasonSchema = z.enum(IGNORE_REASONS);
export type IgnoreReason = z.infer<typeof IgnoreReasonSchema>;

export const MESSAGE_EVENT_KINDS = [
  'confirmed',
  'merged',
  'ignored',
  'restored',
  'unconfirmed',
] as const;
export type MessageEventKind = (typeof MESSAGE_EVENT_KINDS)[number];

/** What the app proposed for an item, as the owner saw it before deciding. */
export const MessageProposalSchema = z.object({
  draft: InboxDraftSchema,
  flag: z.string().max(40).nullable(),
  why: z.string().max(500).nullable(),
  suggestIgnore: z.boolean(),
  recordedAs: z.string().max(64).nullable(),
  /** What the item still needed (account, category, …). */
  missing: z.array(z.string().max(20)).max(10),
  /** Per message, in the order of `messageIds`: where each field was found. */
  spans: z.array(z.array(SpanSchema).max(40)).max(90),
});
export type MessageProposal = z.infer<typeof MessageProposalSchema>;

/**
 * What the app sends with an Inbox action, for the decision log. Optional on every action: the
 * server records the decision anyway (v0.31), so an older cached app still works.
 */
export const MessageEventInSchema = z.object({
  groupKind: MessageGroupKindSchema.nullable(),
  /** One per message in `messageIds`; null for a message no template read. */
  templateIds: jsonWithin(z.array(z.string().max(60).nullable()).max(90)),
  parserVersion: z.string().max(40),
  /** Null for Undo (restored), which proposes nothing. */
  proposal: jsonWithin(MessageProposalSchema).nullable(),
  /** Confirmed from the form (true) or with one tap on the card (false). */
  editorOpened: z.boolean().default(false),
  ignoreReason: IgnoreReasonSchema.nullish(),
});
export type MessageEventIn = z.input<typeof MessageEventInSchema>;

export const InboxActionSchema = InboxIdsSchema.extend({
  event: MessageEventInSchema.optional(),
});
export type InboxAction = z.input<typeof InboxActionSchema>;

export const InboxConfirmSchema = InboxActionSchema.extend({
  transaction: TransactionCreateSchema,
});
export type InboxConfirm = z.input<typeof InboxConfirmSchema>;

/** The most items Confirm all ready records at once (D9, SPEC §6.7). */
export const INBOX_BATCH_MAX = 25;

/**
 * Confirm all ready (v0.38): up to 25 items, recorded all or nothing. A message belongs to one
 * item only.
 */
export const InboxConfirmManySchema = z
  .object({
    items: z
      .array(InboxConfirmSchema)
      .min(1, { message: 'Pick an item' })
      .max(INBOX_BATCH_MAX, { message: `At most ${INBOX_BATCH_MAX} items at a time` }),
  })
  .refine(
    (v) => {
      const ids = v.items.flatMap((i) => i.messageIds);
      return new Set(ids).size === ids.length;
    },
    { message: 'A message can be in one item only', path: ['items'] },
  );
export type InboxConfirmMany = z.input<typeof InboxConfirmManySchema>;

export interface InboxConfirmManyResult {
  /** The new transactions, in the order of the items. */
  transactionIds: string[];
}

/**
 * Undo of Confirm (v0.38): deletes exactly these transactions and returns their messages to the
 * Inbox. Refused for one edited since it was confirmed, or in a locked month.
 */
export const InboxUnconfirmSchema = z.object({
  transactionIds: z
    .array(IdSchema)
    .min(1, { message: 'Pick a transaction' })
    .max(INBOX_BATCH_MAX, { message: `At most ${INBOX_BATCH_MAX} at a time` })
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Each transaction once' }),
});
export type InboxUnconfirm = z.input<typeof InboxUnconfirmSchema>;

/** Merge into an existing transaction; its time and place are filled in where it has none. */
export const InboxMergeSchema = InboxActionSchema.extend({
  transactionId: IdSchema,
  occurredAt: OccurredAtSchema.nullish(),
  utcOffset: UtcOffsetSchema.nullish(),
  latitude: LatitudeSchema.nullish(),
  longitude: LongitudeSchema.nullish(),
});
export type InboxMerge = z.input<typeof InboxMergeSchema>;

/** A message a transaction was confirmed from or merged with (GET /api/transactions/:id). */
export interface SourceMessage {
  id: string;
  body: string;
  sender: string | null;
  channel: InboxChannel;
  receivedAt: string;
}

/** One transaction as GET /api/transactions/:id returns it. */
export type TransactionDetail = Transaction & { sourceMessages: SourceMessage[] };

// ---------- Budgets (SPEC §6.11, v0.30; UX_PLAN U5) ----------

/** Linear: an even pace through the month. Upfront ("Due at once"): the whole limit from the 1st. */
export const LimitPacingSchema = z.enum(['linear', 'upfront']);
export type LimitPacing = z.infer<typeof LimitPacingSchema>;

/** From this month (carried forward) or only this month (the next month keeps the old limit). */
export const LimitScopeSchema = z.enum(['from_month', 'only_month']);
export type LimitScope = z.infer<typeof LimitScopeSchema>;

/** One dated limit row, as the API returns it. `amount` null = no limit from `startMonth`. */
export const CategoryLimitSchema = z.object({
  id: IdSchema,
  categoryId: IdSchema,
  startMonth: MonthSchema,
  amount: PositiveMinorSchema.nullable(),
  currency: z.string(),
  /** In the base currency, converted once when saved. */
  baseAmount: MinorSchema.nullable(),
  /** "1 `currency` = x base" × 10¹⁰; null in the base currency or without a limit. */
  baseRate: z.int().nullable(),
  pacing: LimitPacingSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CategoryLimit = z.infer<typeof CategoryLimitSchema>;

export const CategoryLimitsQuerySchema = z.object({ month: MonthSchema });
export const CategoryLimitHistoryQuerySchema = z.object({ categoryId: IdSchema });

export const CategoryLimitPutSchema = z.object({
  categoryId: IdSchema,
  /** The month the change starts in: the current month or a later one. */
  month: MonthSchema,
  /** Minor units in `currency`; null removes the limit. */
  amount: PositiveMinorSchema.nullable(),
  currency: CurrencySchema,
  /** "1 `currency` = x base" × 10¹⁰. Optional: the current rate is used if at most 7 days old. */
  baseRate: z.int().positive({ message: 'Enter a rate above zero' }).nullish(),
  pacing: LimitPacingSchema.default('linear'),
  scope: LimitScopeSchema.default('from_month'),
});
export type CategoryLimitPut = z.input<typeof CategoryLimitPutSchema>;

/** GET /api/category-limits?month=: the limits in effect in the month (none-rows left out). */
export interface CategoryLimitsResponse {
  month: string;
  baseCurrency: string;
  limits: CategoryLimit[];
}

/** GET /api/category-limits/history and PUT: one category's rows, newest `startMonth` first. */
export interface CategoryLimitHistoryResponse {
  categoryId: string;
  limits: CategoryLimit[];
}
