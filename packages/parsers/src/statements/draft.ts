// What a statement row would be recorded as (SPEC §6.8 "A new row's suggestion"), and the
// transaction a finished draft becomes. Everything here is a suggestion the owner sees first:
// what can't be told is left empty, never guessed.

import {
  STATEMENT_REF_MAX,
  STATEMENT_TEXT_MAX,
  monthOf,
  type StatementTransactionInput,
  type StatementTxnType,
  type TxnType,
} from '@mm/core';
import type { InboxItem } from '../items';
import { cleanMerchant } from '../parse';
import { ruleCategory } from '../suggest';
import { otherSide } from './account';
import type {
  MissingFromDraft,
  ReconcileInput,
  StatementAccount,
  StatementDraft,
  StatementMonth,
  StatementRow,
  StatementTransaction,
} from './types';

export type MonthState = 'open' | 'locked' | 'imported';

/** A month's state; one that isn't listed is open. An imported month stays so when unlocked. */
export function monthStates(months: readonly StatementMonth[]): (date: string) => MonthState {
  const states = new Map<string, MonthState>(
    months.map((m) => [
      m.month,
      m.kind === 'snapshot_only' ? 'imported' : m.status === 'locked' ? 'locked' : 'open',
    ]),
  );
  return (date) => states.get(monthOf(date)) ?? 'open';
}

export type DraftContext = Pick<
  ReconcileInput,
  'account' | 'accounts' | 'categories' | 'payeeCategories' | 'months'
>;

/** The types a row can be recorded as: money out or money in (the amount's sign is the bank's). */
export const typesFor = (amount: number): readonly TxnType[] =>
  amount < 0
    ? ['expense', 'transfer', 'investment']
    : ['income', 'refund', 'transfer', 'redemption'];

const lower = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const compact = (s: string | null | undefined) => lower(s).replace(/[^a-z0-9]/g, '');

const FUND_HOUSE = /mutual ?fund|\biccl\b|indian clearing corp|nse ?clearing|\bnsccl\b/i;
const PAYEE_START_MIN = 6;

/** Drafts for the rows of one statement (and for the Inbox items they match). */
export function drafter(ctx: DraftContext) {
  const { account, accounts } = ctx;
  const stateOf = monthStates(ctx.months);
  /** Whether a transaction on this account may carry the date. */
  const canDate = (date: string) => date >= account.openingDate && stateOf(date) === 'open';

  const live = ctx.categories.filter((c) => !c.archivedAt);
  const byId = new Map(live.map((c) => [c.id, c]));
  const names = new Map(ctx.categories.map((c) => [c.id, c.name]));
  const paths = new Map(
    live.map((c) => [
      lower(c.parentId ? `${names.get(c.parentId) ?? ''} › ${c.name}` : c.name),
      c.id,
    ]),
  );
  const payees = ctx.payeeCategories.map((p) => ({
    name: lower(cleanMerchant(p.merchant)),
    start: compact(cleanMerchant(p.merchant)),
    id: p.categoryId,
  }));

  /** The payee's last category: the same name, else the longest one that starts the other. */
  function remembered(merchant: string | null, fits: (id: string) => boolean): string | null {
    const name = lower(merchant);
    if (!name) return null;
    const usable = payees.filter((p) => fits(p.id));
    const same = usable.find((p) => p.name === name);
    if (same) return same.id;
    const start = compact(merchant);
    const shared = (p: { start: string }) =>
      p.start.startsWith(start) || start.startsWith(p.start)
        ? Math.min(p.start.length, start.length)
        : 0;
    const best = usable
      .filter((p) => shared(p) >= PAYEE_START_MIN)
      .sort((a, b) => shared(b) - shared(a))[0];
    return best?.id ?? null;
  }

  function category(
    row: StatementRow,
    type: 'expense' | 'income' | 'refund',
    merchant: string | null,
  ) {
    const kind = type === 'income' ? 'income' : 'expense';
    const fits = (id: string) => {
      const c = byId.get(id);
      return c !== undefined && (c.kind === 'both' || c.kind === kind);
    };
    const hinted = hintCategory(row, account);
    // The bank's text names the salary or interest; for spending it is mostly noise.
    const text =
      kind === 'income' || !merchant
        ? [merchant, row.description].filter(Boolean).join(' ')
        : merchant;
    const path = hinted ?? ruleCategory(text, kind);
    const ruled = path ? paths.get(lower(path)) : undefined;
    const known = hinted ? null : remembered(merchant, fits);
    return known ?? (ruled !== undefined && fits(ruled) ? ruled : null);
  }

  /** The other account, when a transaction on that day can use it. */
  const usable = (a: StatementAccount | null | undefined, date: string) =>
    a && a.id !== account.id && a.status === 'active' && a.openingDate <= date ? a : null;

  function type(row: StatementRow): { type: TxnType; other: StatementAccount | null } {
    const own: TxnType = row.amount < 0 ? 'expense' : 'income';
    switch (row.hint) {
      case 'fees':
      case 'fuel_waiver':
        return { type: row.amount < 0 ? 'expense' : 'refund', other: null };
      case 'interest':
      case 'cashback':
        return { type: own, other: null };
    }
    const side = otherSide(row, account, accounts);
    if (side.own) return { type: 'transfer', other: side.account };
    if (row.hint === 'atm') return { type: 'transfer', other: cashAccount() };
    // From which account a card was paid isn't printed: "Account?".
    if (row.hint === 'card_payment') return { type: 'transfer', other: null };
    if (
      FUND_HOUSE.test(`${row.party ?? ''} ${row.description}`) &&
      !/dividend/i.test(row.description)
    )
      return { type: row.amount < 0 ? 'investment' : 'redemption', other: null };
    if (row.amount > 0 && (row.hint === 'refund' || account.type === 'credit_card'))
      return { type: 'refund', other: null };
    return { type: own, other: null };
  }

  /** The only cash account, or the only one in this account's currency. */
  function cashAccount(): StatementAccount | null {
    const cash = accounts.filter((a) => a.type === 'cash' && a.status === 'active');
    const same = cash.filter((a) => a.currency === account.currency);
    const left = same.length > 0 ? same : cash;
    return left.length === 1 ? left[0]! : null;
  }

  function fromRow(row: StatementRow): StatementDraft {
    const date =
      row.purchaseDate && row.purchaseDate <= row.date && canDate(row.purchaseDate)
        ? row.purchaseDate
        : row.date;
    const { type: rowType, other: found } = type(row);
    const other = usable(found, date);
    const merchant = (cleanMerchant(row.merchant ?? undefined) ?? row.party?.trim()) || null;
    const foreign =
      row.original && row.original.currency !== account.currency ? row.original : null;
    const spend = rowType === 'expense' || rowType === 'income' || rowType === 'refund';
    return {
      type: rowType,
      date,
      otherAccountId: other?.id ?? null,
      otherAmount:
        other && other.currency !== account.currency && foreign?.currency === other.currency
          ? foreign.amount
          : null,
      categoryId: spend ? category(row, rowType, merchant) : null,
      merchant: other ? null : (merchant?.slice(0, 100) ?? null),
      note: row.description.trim().slice(0, STATEMENT_TEXT_MAX) || null,
      refNo: row.refs[0]?.slice(0, STATEMENT_REF_MAX) ?? null,
      originalAmount: spend && foreign ? foreign.amount : null,
      originalCurrency: spend && foreign ? foreign.currency : null,
    };
  }

  /**
   * A row found in the Inbox: the message knows the shop and when it was, the statement knows the
   * amount and, when it prints one, the other own account.
   */
  function fromInbox(row: StatementRow, item: InboxItem): StatementDraft {
    const bank = fromRow(row);
    const sms = item.draft;
    const date = sms.date <= row.date && canDate(sms.date) ? sms.date : bank.date;
    const shared = {
      ...bank,
      date,
      merchant: sms.merchant ?? bank.merchant,
      note: sms.note ?? bank.note,
      refNo: sms.refNo ?? bank.refNo,
    };
    const none = { categoryId: null, originalAmount: null, originalCurrency: null };
    if (sms.type === 'investment' || sms.type === 'redemption')
      return { ...shared, ...none, type: sms.type, otherAccountId: null, otherAmount: null };
    if (sms.type === 'transfer' || bank.type === 'transfer') {
      const id = sms.accountId === account.id ? sms.counterAccountId : sms.accountId;
      const other =
        bank.otherAccountId ??
        (sms.type === 'transfer'
          ? (usable(
              accounts.find((a) => a.id === id),
              date,
            )?.id ?? null)
          : null);
      return { ...shared, ...none, type: 'transfer', otherAccountId: other };
    }
    const mine =
      sms.categoryId !== null || bank.type === 'investment' || bank.type === 'redemption';
    return {
      ...shared,
      type: mine ? sms.type : bank.type,
      categoryId: mine ? sms.categoryId : bank.categoryId,
      originalAmount: sms.originalAmount ?? bank.originalAmount,
      originalCurrency: sms.originalCurrency ?? bank.originalCurrency,
    };
  }

  return { fromRow, fromInbox };
}

/** What the bank's own rows (fees, interest, waivers) are filed under. */
function hintCategory(row: StatementRow, account: StatementAccount): string | null {
  switch (row.hint) {
    case 'fees':
      return /fcy|mark-?up|forex|foreign|cross.?currency/i.test(row.description)
        ? 'Fees & Charges › Forex markup'
        : 'Fees & Charges › Bank fees';
    case 'interest':
      if (row.amount > 0) return 'Interest';
      return `Fees & Charges › ${account.type === 'credit_card' ? 'Card interest' : 'Bank fees'}`;
    case 'cashback':
      return row.amount > 0 ? 'Cashback & rewards' : null;
    case 'fuel_waiver':
      return 'Transport › Fuel';
    default:
      return null;
  }
}

export const missingFromDraft: MissingFromDraft = (draft, account, accounts) => {
  switch (draft.type) {
    case 'investment':
    case 'redemption':
      return ['holding'];
    case 'transfer': {
      const other = accounts.find((a) => a.id === draft.otherAccountId && a.id !== account.id);
      if (!other) return ['account'];
      return other.currency !== account.currency && !draft.otherAmount ? ['otherAmount'] : [];
    }
    default:
      return draft.categoryId ? [] : ['category'];
  }
};

export const statementTransaction: StatementTransaction = (row, draft, account, accounts, id) => {
  const missing = missingFromDraft(draft, account, accounts);
  if (missing.length > 0) throw new Error(`The row still needs: ${missing.join(', ')}`);
  if (!typesFor(row.amount).includes(draft.type))
    throw new Error(`Money ${row.amount < 0 ? 'out' : 'in'} can't be recorded as ${draft.type}`);

  const amount = Math.abs(row.amount);
  const common = {
    id,
    date: draft.date,
    // missingFromDraft leaves only the types an import can add.
    type: draft.type as StatementTxnType,
    merchant: draft.merchant,
    note: draft.note,
    refNo: draft.refNo,
  };
  if (draft.type !== 'transfer') {
    return {
      ...common,
      accountId: account.id,
      amount,
      categoryId: draft.categoryId,
      originalAmount: draft.originalAmount,
      originalCurrency: draft.originalCurrency,
    } satisfies StatementTransactionInput;
  }
  const other = accounts.find((a) => a.id === draft.otherAccountId)!;
  const otherAmount = other.currency === account.currency ? null : draft.otherAmount!;
  return row.amount < 0
    ? {
        ...common,
        accountId: account.id,
        counterAccountId: other.id,
        amount,
        counterAmount: otherAmount,
      }
    : {
        ...common,
        accountId: other.id,
        counterAccountId: account.id,
        amount: otherAmount ?? amount,
        counterAmount: otherAmount === null ? null : amount,
      };
};
