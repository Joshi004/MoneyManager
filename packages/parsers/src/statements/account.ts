// Which own account a statement belongs to, and which one a row's other side is (SPEC §6.8).
// Digits, bank and kind have to agree: an account that only might be the one is never picked.

import { BANK_ALIASES } from '../match';
import type { MatchStatementAccount, StatementAccount, StatementRow } from './types';

const letters = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
const ends = (a: string, b: string) => a.endsWith(b) || b.endsWith(a);
const isBankOf = (bank: string, a: StatementAccount) =>
  BANK_ALIASES[bank]?.test(`${a.institution ?? ''} ${a.name}`) ?? false;

/** Fewer printed digits than this don't identify an account. */
const DIGITS_MIN = 3;
/** Banks cut long names: a printed name this long may be the start of a holder's name. */
const NAME_START_MIN = 8;

/** The account with these digits: a bank account's own number, or any number of a card account. */
const hasDigits = (a: StatementAccount, digits: string) =>
  digits.length >= DIGITS_MIN &&
  [a.last4, ...(a.type === 'credit_card' ? a.cards.map((c) => c.last4) : [])].some(
    (own) => own && ends(own, digits),
  );

/**
 * The account a statement is for: digits, bank, kind and currency all fit, and only one does (an
 * active account before a closed one). A closed account can be found, so that its statement isn't
 * taken for another account's, but it takes no new transactions.
 */
export const matchStatementAccount: MatchStatementAccount = (statement, accounts) => {
  const type = statement.kind === 'card' ? 'credit_card' : 'bank';
  const same = accounts.filter(
    (a) => a.type === type && a.currency === statement.currency && !a.hideBalance,
  );
  const found = same.filter(
    (a) => hasDigits(a, statement.digits) && isBankOf(statement.institution, a),
  );
  const active = found.filter((a) => a.status === 'active');
  const fits = active.length > 0 ? active : found;
  const match = fits.length === 1 ? fits[0]! : null;
  return {
    accountId: match?.id ?? null,
    candidates: same.filter((a) => a.status === 'active' || a === match).map((a) => a.id),
  };
};

const isNameOf = (a: StatementAccount, party: string | null) => {
  const printed = letters(party);
  return a.holderNames.some((n) => {
    const own = letters(n);
    if (own.length < DIGITS_MIN) return false;
    return printed.includes(own) || (printed.length >= NAME_START_MIN && own.startsWith(printed));
  });
};

/**
 * The own account on the other side of a row. `own` alone means that it is the owner's money, but
 * which account can't be told ("Account?"). Printed digits decide, with the bank when it is
 * printed; without digits, the owner's name and a bank where he has one account.
 */
export function otherSide(
  row: StatementRow,
  account: StatementAccount,
  accounts: readonly StatementAccount[],
): { own: boolean; account: StatementAccount | null } {
  const { digits, bank, card } = row.counter ?? {};
  const others = accounts.filter((a) => a.id !== account.id && !a.hideBalance);
  const inBank = others.filter(
    (a) => (a.type === 'bank' || a.type === 'credit_card') && (!bank || isBankOf(bank, a)),
  );
  const ownName = accounts.some((a) => isNameOf(a, row.party));
  /** The only one, an active one before closed ones. */
  const only = (found: StatementAccount[]) => {
    const active = found.filter((a) => a.status === 'active');
    const left = active.length > 0 ? active : found;
    return left.length === 1 ? left[0]! : null;
  };

  if (digits) {
    const found = inBank.filter((a) => hasDigits(a, digits) && (!card || a.type === 'credit_card'));
    return { own: found.length > 0 || ownName, account: only(found) };
  }
  if (!bank || !ownName) return { own: ownName, account: null };
  const banks = inBank.filter((a) => a.type === 'bank');
  return { own: true, account: only(banks) ?? only(banks.filter((a) => isNameOf(a, row.party))) };
}
