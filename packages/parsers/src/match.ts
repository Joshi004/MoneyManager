// Find the owner's account an SMS names (SPEC §6.7, v0.27): digits first, against every active
// account's last 4 and its cards (§6.1), trailing digits only since some banks print 3. The bank
// names the owner types ("State Bank Of India") needn't match the templates' bank keys (`sbi`):
// the aliases below only break a tie between accounts with the same digits, and place a message
// without digits when exactly one account of that bank and kind exists.

import type { Account } from '@mm/core';
import { family } from './group';
import type { Parsed } from './parse';

/** A template's bank key → what the owner may call that bank (institution or account name). */
export const BANK_ALIASES: Record<string, RegExp> = {
  hdfc: /hdfc/i,
  hdfcmf: /hdfc/i,
  axis: /axis/i,
  axismf: /axis/i,
  sbi: /\bsbi\b|state bank/i,
  pnb: /\bpnb\b|punjab national/i,
  mashreq: /mashreq/i,
  dcb: /\bdcb\b|niyo/i,
  indiapost: /india ?post|\bippb\b|post office/i,
  fastag: /fastag/i,
};

export type MatchAccount = Pick<
  Account,
  'id' | 'name' | 'type' | 'institution' | 'last4' | 'cards' | 'status'
>;

export type MatchFlag =
  /** The message's digits match none of the owner's accounts. */
  | 'not_yours'
  /** The message used a card marked closed; it still matches its account. */
  | 'card_closed';

export interface AccountMatch {
  accountId: string | null;
  flag: MatchFlag | null;
  /** The digits the message printed, for the flag's text. */
  digits: string | null;
}

const ends = (a: string, b: string) => a.endsWith(b) || b.endsWith(a);
const isBankOf = (institution: string, a: MatchAccount) =>
  BANK_ALIASES[institution]?.test(`${a.institution ?? ''} ${a.name}`) ?? false;

/** The account for one message. Funds and FASTag aren't accounts: they match none, unflagged. */
export function matchAccount(p: Parsed, accounts: readonly MatchAccount[]): AccountMatch {
  const fam = family(p.kind);
  if (fam === 'fund' || fam === 'wallet') return { accountId: null, flag: null, digits: null };
  const active = accounts.filter((a) => a.status === 'active');
  const fitsKind = (a: MatchAccount) =>
    fam === 'card' ? a.type === 'credit_card' || a.cards.length > 0 : a.type === 'bank';

  if (!p.last4) {
    const same = active.filter((a) => isBankOf(p.institution, a) && fitsKind(a));
    const only = same.length === 1 ? same[0]! : null;
    return { accountId: only?.id ?? null, flag: null, digits: null };
  }

  const digits = p.last4;
  let found = active
    .map((a) => {
      if (a.last4 && ends(a.last4, digits)) return { a, closedCard: false };
      const card = a.cards.find((c) => ends(c.last4, digits));
      return card ? { a, closedCard: card.closed === true } : null;
    })
    .filter((x) => x !== null);
  if (found.length > 1) {
    const bank = found.filter((x) => isBankOf(p.institution, x.a));
    if (bank.length > 0) found = bank;
  }
  if (found.length > 1) {
    const kind = found.filter((x) => fitsKind(x.a));
    if (kind.length > 0) found = kind;
  }
  if (found.length === 0) return { accountId: null, flag: 'not_yours', digits };
  if (found.length > 1) return { accountId: null, flag: null, digits };
  const hit = found[0]!;
  return { accountId: hit.a.id, flag: hit.closedCard ? 'card_closed' : null, digits };
}
