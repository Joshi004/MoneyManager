/**
 * What a transaction row shows, as data (UX_PLAN U9.1): one model for the phone's rows
 * (`TransactionRowView`) and the Mac's table cells. Formatting money stays with the caller, which
 * knows the digit-grouping setting.
 */
import {
  UNCATEGORIZED_ID,
  formatQuantity,
  isTradeType,
  type Category,
  type InstrumentWithFolios,
  type Transaction,
} from '@mm/core';
import type { AccountWithBalance } from '@/data';
import { categoryPath } from './categories';
import { transferLabel } from './labels';

/**
 * What a row shows: a saved transaction, or an Inbox draft as Confirm will save it (UX_PLAN
 * U8.1, `rowFromDraft` in lib/inbox-ui.ts). `amount` is null for a draft that only knows a
 * foreign amount: the row shows that one, marked "est.".
 */
export type RowTxn = Pick<
  Transaction,
  | 'type'
  | 'date'
  | 'accountId'
  | 'counterAccountId'
  | 'currency'
  | 'counterAmount'
  | 'categoryId'
  | 'merchant'
  | 'note'
  | 'occurredAt'
  | 'utcOffset'
  | 'originalAmount'
  | 'originalCurrency'
  | 'amountIsEstimate'
  | 'instrumentId'
  | 'folioId'
  | 'quantity'
  | 'labels'
  | 'source'
> & { amount: number | null };

export type RowAccount = Pick<
  AccountWithBalance,
  'id' | 'name' | 'last4' | 'type' | 'institution' | 'currency'
>;

type RowInstrument = Pick<InstrumentWithFolios, 'id' | 'name' | 'type'> & {
  folios: readonly { id: string; platform: string | null }[];
};

/** A piece of the subtitle: text, or an account (drawn with its logo). */
export type SubtitlePart =
  | { kind: 'text'; text: string }
  | { kind: 'account'; account: RowAccount | undefined }
  | { kind: 'transfer'; account: RowAccount | undefined; counter: RowAccount | undefined };

/** The line under the amount, as data. */
export type RowSecondary =
  /** A draft with only a foreign amount: the amount shown is that one. */
  | { kind: 'estimate' }
  /** What the merchant charged in another currency. */
  | { kind: 'foreign'; amount: number; currency: string; estimate: boolean }
  /** What arrived in a cross-currency transfer. */
  | { kind: 'received'; amount: number; currency: string }
  | { kind: 'units'; quantity: number; unit: 'shares' | 'units' }
  | { kind: 'units-pending' };

export interface RowParts {
  /** Leads with the category's icon, or a type icon for transfers and trades. */
  kind: 'category' | 'transfer' | 'trade';
  /** The icon for a transfer, an investment or a redemption. */
  typeIcon: 'transfer' | 'investment' | 'redemption' | null;
  category: Category | undefined;
  title: string;
  /** For a category column: the path ("Refund · Food" for a refund), "Buy · Broker" for trades. */
  categoryText: string;
  account: RowAccount | undefined;
  counter: RowAccount | undefined;
  /** The subtitle after the time, joined with " · " (the note follows it). */
  subtitle: SubtitlePart[];
  /** R22: income and refunds green, transfers and trades muted, expenses the default colour. */
  tone: 'income' | 'muted' | 'default';
  sign: '+' | '−' | '';
  /** The amount shown; null when nothing is known ("?"). */
  amount: { minor: number; currency: string } | null;
  secondary: RowSecondary | null;
}

/** The instrument a row names (SPEC §6.6): by id, or for a draft, by its folio. */
export function rowInstrument<T extends RowInstrument>(
  txn: Pick<RowTxn, 'instrumentId' | 'folioId'>,
  instruments: readonly T[] | undefined,
): T | undefined {
  return instruments?.find(
    (i) =>
      i.id === txn.instrumentId ||
      (txn.folioId !== null && i.folios.some((f) => f.id === txn.folioId)),
  );
}

export function rowParts(
  txn: RowTxn,
  {
    accounts,
    categories,
    instrument,
    pageAccountId,
  }: {
    accounts: readonly RowAccount[];
    categories: readonly Category[];
    instrument: RowInstrument | undefined;
    /**
     * The account whose page lists the row (U10.3): its name is left out of the subtitle, which
     * would repeat it on every row. A transfer keeps both sides (the direction matters).
     */
    pageAccountId?: string;
  },
): RowParts {
  const account = accounts.find((a) => a.id === txn.accountId);
  const counter = accounts.find((a) => a.id === txn.counterAccountId);
  const isTransfer = txn.type === 'transfer';
  const isTrade = isTradeType(txn.type);
  const typeIcon =
    txn.type === 'transfer' || txn.type === 'investment' || txn.type === 'redemption'
      ? txn.type
      : null;
  const category = categories.find((c) => c.id === (txn.categoryId ?? UNCATEGORIZED_ID));
  const folio = instrument?.folios.find((f) => f.id === txn.folioId);
  const path = categoryPath(categories, txn.categoryId);
  const buySell = txn.type === 'investment' ? 'Buy' : 'Sell';

  const title = isTransfer
    ? transferLabel(account?.type, counter?.type)
    : isTrade
      ? (instrument?.name ?? (txn.type === 'investment' ? 'Investment' : 'Redemption'))
      : txn.merchant || path || 'Uncategorized';

  const text = (t: string | null | undefined): SubtitlePart | null =>
    t ? { kind: 'text', text: t } : null;
  const accountPart: SubtitlePart | null =
    account && account.id !== pageAccountId ? { kind: 'account', account } : null;
  const subtitle = (
    isTransfer
      ? [{ kind: 'transfer', account, counter } satisfies SubtitlePart]
      : isTrade
        ? [text(buySell), text(folio?.platform), accountPart]
        : [
            txn.merchant ? text(path) : null,
            text(instrument?.name),
            accountPart,
            txn.type === 'refund' ? text('Refund') : null,
          ]
  ).filter((p): p is SubtitlePart => p !== null);

  const categoryText = isTransfer
    ? ''
    : isTrade
      ? [buySell, folio?.platform].filter(Boolean).join(' · ')
      : txn.type === 'refund'
        ? ['Refund', path].filter(Boolean).join(' · ')
        : path || 'Uncategorized';

  // R22: income green, expenses default text, transfers muted; refunds read as money back.
  // Investments and redemptions move money between your own holdings: muted, like transfers.
  const muted = isTransfer || isTrade;
  const positive = txn.type === 'income' || txn.type === 'refund';
  // A draft with only a foreign amount shows that one until the form converts it.
  const onlyForeign =
    txn.amount === null && txn.originalAmount !== null && Boolean(txn.originalCurrency);
  const amount =
    txn.amount !== null
      ? { minor: txn.amount, currency: txn.currency }
      : onlyForeign
        ? { minor: txn.originalAmount!, currency: txn.originalCurrency! }
        : null;

  const secondary: RowSecondary | null = onlyForeign
    ? { kind: 'estimate' }
    : txn.originalAmount !== null && txn.originalCurrency
      ? {
          kind: 'foreign',
          amount: txn.originalAmount,
          currency: txn.originalCurrency,
          estimate: txn.amountIsEstimate,
        }
      : isTransfer && counter && counter.currency !== txn.currency && txn.counterAmount !== null
        ? { kind: 'received', amount: txn.counterAmount, currency: counter.currency }
        : isTrade
          ? txn.quantity === null
            ? { kind: 'units-pending' }
            : {
                kind: 'units',
                quantity: txn.quantity,
                unit: instrument?.type === 'equity' ? 'shares' : 'units',
              }
          : null;

  return {
    kind: isTransfer ? 'transfer' : isTrade ? 'trade' : 'category',
    typeIcon,
    category,
    title,
    categoryText,
    account,
    counter,
    subtitle,
    tone: positive ? 'income' : muted ? 'muted' : 'default',
    sign: positive ? '+' : muted ? '' : '−',
    amount,
    secondary,
  };
}

type FormatMoney = (
  minor: number,
  currency: string,
  options?: { symbol?: boolean; alwaysShowDecimals?: boolean },
) => string;

/**
 * The line under the amount as text: "USD 20.00 · est.", "→ ₹23,000", "10 shares", "units
 * pending", or "est." for a draft's foreign amount.
 */
export function secondaryText(secondary: RowSecondary | null, money: FormatMoney): string | null {
  if (!secondary) return null;
  switch (secondary.kind) {
    case 'estimate':
      return 'est.';
    case 'foreign':
      return `${secondary.currency} ${money(secondary.amount, secondary.currency, { symbol: false, alwaysShowDecimals: true })}${secondary.estimate ? ' · est.' : ''}`;
    case 'received':
      return `→ ${money(secondary.amount, secondary.currency)}`;
    case 'units':
      return `${formatQuantity(secondary.quantity)} ${secondary.unit}`;
    case 'units-pending':
      return 'units pending';
  }
}
