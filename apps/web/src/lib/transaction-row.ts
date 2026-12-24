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
  | 'part'
  | 'partOfId'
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
  /** On an Owed balance: what left the account a cross-currency transfer came from. */
  | { kind: 'sent'; amount: number; currency: string }
  /** On an Owed balance: the whole payment that the entry is a part of. */
  | { kind: 'whole'; amount: number; currency: string }
  | { kind: 'units'; quantity: number; unit: 'shares' | 'units' }
  | { kind: 'units-pending' };

/** Somebody else's part of a payment (SPEC §6.2 *Owed*): "AED 200.00 owed by Test Co". */
export interface RowOwed {
  amount: number;
  currency: string;
  word: 'owed' | 'paid back';
  who: string | undefined;
}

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
  /** The line under the payment: who owes, or paid back, how much of it. */
  owed: RowOwed | null;
  /** Follows the subtitle; null when it is the title already. */
  note: string | null;
  /** The merchant, when it isn't the title: the Mac's table has no subtitle to say it in. */
  merchant: string | null;
}

/** The transaction a row opens: a linked entry (SPEC §6.2 *Owed*) has no form, its payment does. */
export const opensId = (t: Pick<Transaction, 'id' | 'partOfId'>): string => t.partOfId ?? t.id;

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

interface RowContext {
  accounts: readonly RowAccount[];
  categories: readonly Category[];
  instrument: RowInstrument | undefined;
  /**
   * The account whose page lists the row (U10.3): its name is left out of the subtitle, which
   * would repeat it on every row. A transfer keeps both sides (the direction matters). An Owed
   * balance's rows show what each entry did to it instead (`balanceRow`).
   */
  pageAccountId?: string | undefined;
  /** A linked entry's payment, once it is known. */
  payment?: Pick<Transaction, 'accountId' | 'amount' | 'originalAmount'> | undefined;
}

/** A payment as one row; on an Owed balance (its page, its account filter), the balance's side. */
export function rowParts(txn: RowTxn, context: RowContext): RowParts {
  const page = context.accounts.find((a) => a.id === context.pageAccountId);
  return page?.type === 'lent' ? balanceRow(txn, page, context) : paymentRow(txn, context);
}

function paymentRow(
  txn: RowTxn,
  { accounts, categories, instrument, pageAccountId }: RowContext,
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
  const part = txn.part ?? null;
  // All of it is somebody else's: not the owner's spending, so as quiet as a transfer.
  const allOwed = part !== null && part.amount === (txn.originalAmount ?? txn.amount);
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
    tone: positive ? 'income' : muted || allOwed ? 'muted' : 'default',
    sign: positive ? '+' : muted ? '' : '−',
    amount,
    secondary,
    owed: part && {
      amount: part.amount,
      currency: part.currency,
      word: txn.type === 'income' ? 'paid back' : 'owed',
      who: accounts.find((a) => a.id === part.accountId)?.name,
    },
    note: txn.note,
    merchant: null,
  };
}

/**
 * A row on an Owed balance's page or in its account filter (SPEC §6.2 *Owed*): what the entry was
 * for, and how it moved the balance, in its currency: "Deposit +AED 6,500.00", "Rent
 * −AED 2,000.00", "Paid back −AED 420.00". A payment's owed part is titled by its note; a payment
 * received shows only what it paid back. Both say how much the whole payment was. The text
 * colour is plain: a plus here is not income.
 */
function balanceRow(txn: RowTxn, balance: RowAccount, context: RowContext): RowParts {
  const { accounts, categories, payment } = context;
  const { part } = txn;
  const row = paymentRow(txn, { ...context, pageAccountId: balance.id });
  const plain = { ...row, tone: 'default' } as const;
  // The balance's own name as the merchant says nothing here.
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const merchant = txn.merchant && !same(txn.merchant, balance.name) ? txn.merchant : null;

  if (part?.accountId === balance.id) {
    const bank = row.account;
    return {
      ...plain,
      kind: 'transfer',
      typeIcon: 'transfer',
      title: 'Paid back',
      categoryText: '',
      account: balance,
      counter: bank,
      subtitle: [
        ...(merchant ? [{ kind: 'text', text: merchant } as const] : []),
        { kind: 'account', account: bank },
      ],
      sign: '−',
      amount: { minor: part.amount, currency: part.currency },
      secondary: {
        kind: 'whole',
        amount: txn.originalAmount ?? txn.amount ?? 0,
        currency: part.currency,
      },
      owed: null,
      merchant,
    };
  }

  if (txn.type === 'transfer') {
    const lent = txn.counterAccountId === balance.id;
    const other = lent ? row.account : row.counter;
    const foreign = other !== undefined && other.currency !== balance.currency;
    const from = { amount: txn.amount ?? 0, currency: txn.currency };
    return {
      ...plain,
      // Lent, or what the owner owed them.
      title: lent && other?.type !== 'lent' ? 'You paid' : row.title,
      subtitle: [{ kind: 'account', account: other }],
      sign: lent ? '+' : '−',
      amount: lent
        ? { minor: txn.counterAmount ?? from.amount, currency: balance.currency }
        : row.amount,
      secondary: lent ? (foreign ? { kind: 'sent', ...from } : null) : row.secondary,
    };
  }

  const path = categoryPath(categories, txn.categoryId) || 'Uncategorized';
  const linkedNote = (txn.partOfId && txn.note) || null;
  const title = linkedNote ?? merchant ?? path;
  const details = [linkedNote ? merchant : null, title === path ? null : path].filter(
    (text): text is string => text !== null,
  );
  // A payment's part in the currency it was made in, like the part itself.
  const paidFrom = accounts.find((a) => a.id === payment?.accountId);
  return {
    ...plain,
    title,
    // A linked entry is a refund only in the ledger; the owner made a payment.
    categoryText: txn.partOfId ? path : row.categoryText,
    account: txn.partOfId ? paidFrom : row.account,
    subtitle: [
      ...details.map((text) => ({ kind: 'text', text }) as const),
      ...(paidFrom ? [{ kind: 'account', account: paidFrom } as const] : []),
    ],
    secondary: payment
      ? {
          kind: 'whole',
          amount: payment.originalAmount ?? payment.amount,
          currency: txn.currency,
        }
      : row.secondary,
    note: linkedNote ? null : txn.note,
    merchant: linkedNote ? merchant : null,
  };
}

type FormatMoney = (
  minor: number,
  currency: string,
  options?: { symbol?: boolean; alwaysShowDecimals?: boolean },
) => string;

/**
 * The line under the amount as text: "USD 20.00 · est.", "→ ₹23,000", "10 shares", "units
 * pending", or "est." for a draft's foreign amount; on an Owed balance "from ₹2,300" and
 * "of AED 9,000.00".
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
    case 'sent':
      return `from ${money(secondary.amount, secondary.currency)}`;
    case 'whole':
      return `of ${money(secondary.amount, secondary.currency)}`;
    case 'units':
      return `${formatQuantity(secondary.quantity)} ${secondary.unit}`;
    case 'units-pending':
      return 'units pending';
  }
}

/** "AED 200.00 owed by Test Co", "AED 420.00 paid back by Test Co"; without a name, no "by". */
export function owedText(owed: RowOwed, money: FormatMoney): string {
  return `${money(owed.amount, owed.currency)} ${owed.word}${owed.who ? ` by ${owed.who}` : ''}`;
}
