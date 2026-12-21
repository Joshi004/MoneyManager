// Inbox items (SPEC §6.7, v0.27): the app parses the stored messages, matches each to an
// account, groups those that describe one money movement, and turns each group into an item
// with a draft transaction. Nothing here writes anything: the owner confirms, edits, merges or
// ignores every item, and the server creates the transaction only on Confirm.

import type {
  Account,
  Category,
  InboxDraft,
  MessageGroupKind,
  PayeeCategory,
  RawMessage,
  Span,
  Transaction,
  TxnType,
} from '@mm/core';
import { eventTime, group, side, type Group, type Row } from './group';
import { matchAccount, type MatchAccount, type MatchFlag } from './match';
import { OFFSET_MIN, parse, type Parsed } from './parse';
import { suggest } from './suggest';

const DAY = 86400000;

export type InboxAccount = MatchAccount & Pick<Account, 'currency' | 'holderNames'>;
export type InboxCategory = Pick<Category, 'id' | 'name' | 'parentId' | 'kind' | 'archivedAt'>;
export interface InboxFolio {
  id: string;
  folioNumber: string | null;
  /** The fund's name, for showing and for a fund matched by name. */
  name: string;
}

export interface BuildInput {
  messages: readonly RawMessage[];
  accounts: readonly InboxAccount[];
  categories: readonly InboxCategory[];
  payeeCategories?: readonly PayeeCategory[];
  folios?: readonly InboxFolio[];
}

/** A transaction as the item suggests it (the shape lives in core: the decision log stores it). */
export type { InboxDraft } from '@mm/core';

/** What an item still needs before Confirm; `form` means it has to open the full form. */
export type Missing = 'account' | 'counterAccount' | 'category' | 'folio' | 'form';

export interface InboxItem {
  /** Stable: the id of the item's first message. */
  key: string;
  /** The pending messages the item's actions apply to. */
  messageIds: string[];
  /** Every message of the item, decided ones included, oldest first. */
  messages: RawMessage[];
  parsed: Parsed;
  flag: MatchFlag | null;
  /** The digits the SMS printed (for "Not your account ·· 4533"). */
  digits: string | null;
  why: string | null;
  /** Ignore is the suggested action (not your account, a toll from the FASTag balance…). */
  suggestIgnore: boolean;
  draft: InboxDraft;
  /** A message of this event was already confirmed or merged: merge the rest into it. */
  recordedAs: string | null;
  /** When it happened (ms), for sorting newest first. */
  time: number;
  /** For the decision log (U2), one per entry of `messageIds`: the template that read it… */
  templateIds: string[];
  /** …and where it found each field in that message's text. */
  spans: Span[][];
  /** How the messages were grouped. */
  groupKind: MessageGroupKind;
}

export interface InboxView {
  items: InboxItem[];
  /** Pending messages no template reads, newest first. */
  others: RawMessage[];
}

/** The local calendar date of a UTC moment at an offset in minutes. */
export const localDate = (ms: number, offsetMin: number) =>
  new Date(ms + offsetMin * 60000).toISOString().slice(0, 10);

const letters = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** Category ids by "Parent › Child" path (lower case), live categories only. */
function categoryPaths(categories: readonly InboxCategory[]) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const paths = new Map<string, InboxCategory>();
  for (const c of categories) {
    if (c.archivedAt) continue;
    const parent = c.parentId ? byId.get(c.parentId) : undefined;
    paths.set(letters(parent ? `${parent.name} › ${c.name}` : c.name), c);
  }
  return { byId, paths };
}

const fits = (c: InboxCategory, type: TxnType) =>
  c.kind === 'both' || c.kind === (type === 'income' ? 'income' : 'expense');

/** The fields an item still needs (SPEC §6.7: Confirm only when complete). */
export function missingFields(d: InboxDraft): Missing[] {
  const missing: Missing[] = [];
  if (!d.accountId) missing.push('account');
  if (d.type === 'transfer' && !d.counterAccountId) missing.push('counterAccount');
  if (['expense', 'income', 'refund'].includes(d.type) && !d.categoryId) missing.push('category');
  if ((d.type === 'investment' || d.type === 'redemption') && !d.folioId) missing.push('folio');
  if (d.amount === null || (d.type === 'redemption' && d.quantity === null)) missing.push('form');
  return missing;
}

/** Folio digits compared by their end: SMS print "XXXX1234" or "1234567/89". */
function findFolio(p: Parsed, folios: readonly InboxFolio[]): string | null {
  const digits = (p.folio ?? '').replace(/\D/g, '');
  if (digits.length >= 4) {
    const hit = folios.filter((f) => {
      const own = (f.folioNumber ?? '').replace(/\D/g, '');
      return own.length >= 4 && (own.endsWith(digits) || digits.endsWith(own));
    });
    if (hit.length === 1) return hit[0]!.id;
  }
  const fund = letters(p.fund).replace(/[^a-z]/g, '');
  if (fund.length >= 6) {
    const hit = folios.filter((f) => {
      const name = letters(f.name).replace(/[^a-z]/g, '');
      return name.length >= 6 && (name.startsWith(fund.slice(0, 12)) || fund.startsWith(name));
    });
    if (hit.length === 1) return hit[0]!.id;
  }
  return null;
}

/** Turn the stored messages into inbox items and Other messages. */
export function buildInbox(input: BuildInput): InboxView {
  const { accounts, categories, payeeCategories = [], folios = [] } = input;
  const { byId: categoryById, paths } = categoryPaths(categories);
  const payee = new Map(payeeCategories.map((x) => [letters(x.merchant), x.categoryId]));
  const ownerNames = accounts.flatMap((a) => a.holderNames);
  const own4 = new Set(
    accounts
      .filter((a) => a.status === 'active')
      .flatMap((a) => [a.last4, ...a.cards.map((c) => c.last4)])
      .filter((d): d is string => Boolean(d)),
  );
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const cash = accounts.filter((a) => a.status === 'active' && a.type === 'cash');

  const rows: Row<RawMessage>[] = [];
  const others: RawMessage[] = [];
  for (const m of input.messages) {
    const p = parse({ text: m.body, sender: m.sender });
    if (p) rows.push({ m, p });
    else if (m.status === 'pending') others.push(m);
  }
  others.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  const head = (g: Group<RawMessage>) => g.rows[0]!;
  const items: InboxItem[] = [];
  for (const g of group(rows)) {
    if (g.paidBy) continue; // a FASTag top-up shown with the payment that paid it
    if (g.pair && side(head(g).p) === 'in') continue; // shown with its out side
    const all = [...g.rows, ...(g.pair?.rows ?? []), ...(g.paidFor?.rows ?? [])];
    const pending = all.filter((r) => r.m.status === 'pending');
    if (pending.length === 0) continue;
    const decided = all.filter((r) => r.m.status !== 'pending');
    const recordedAs = decided.map((r) => r.m.transactionId).find(Boolean) ?? null;

    const p = head(g).p;
    const inn = g.pair ? head(g.pair).p : null;
    // Twins describe one event: the account comes from whichever message identifies it (an
    // HDFC NEFT confirmation prints no digits; its debit alert does).
    const match = (rs: readonly Row<RawMessage>[]) => {
      const results = rs.map((r) => matchAccount(r.p, accounts));
      return results.find((r) => r.accountId) ?? results.find((r) => r.flag) ?? results[0]!;
    };
    const mine = match(g.rows);
    const theirs = g.pair ? match(g.pair.rows) : null;
    const flag = mine.flag ?? theirs?.flag ?? null;
    const digits = mine.flag ? mine.digits : (theirs?.digits ?? mine.digits);

    // Type, accounts and why.
    let type: TxnType = 'expense';
    let accountId: string | null = mine.accountId;
    let counterAccountId: string | null = null;
    let amount = p.amount;
    let currency = p.currency;
    let categoryPath: string | null = null;
    let why: string | null;
    let suggestIgnore = false;
    let folioId: string | null = null;
    let quantity: number | null = null;
    const units = (x: Parsed | null) =>
      x?.units && Number.isFinite(Number(x.units)) ? Math.round(Number(x.units) * 1000) : null;

    if (g.pair && inn) {
      if (inn.kind === 'mf_buy') {
        type = 'investment';
        folioId = findFolio(inn, folios);
        quantity = units(inn);
      } else if (p.kind === 'mf_sell') {
        type = 'redemption';
        accountId = theirs?.accountId ?? null;
        amount = inn.amount;
        folioId = findFolio(p, folios);
        quantity = units(p);
      } else {
        type = 'transfer';
        counterAccountId = theirs?.accountId ?? null;
      }
      why = 'matched with the other side';
    } else if (g.paidFor) {
      categoryPath = 'Transport › Parking & tolls';
      why = 'FASTag top-up';
    } else {
      const s = suggest(
        { ...p, merchant: firstOf(g, 'merchant'), party: firstOf(g, 'party') },
        { ownerNames, own4 },
      );
      why = s.why ?? null;
      categoryPath = s.category ?? null;
      if (s.type === 'ignore') {
        suggestIgnore = true;
        categoryPath = 'Transport › Parking & tolls';
      } else type = s.type;
      if (p.kind === 'wallet_spend' || p.kind === 'wallet_topup') accountId = null;
      if (type === 'investment' || type === 'redemption') {
        accountId = null;
        folioId = findFolio(p, folios);
        quantity = units(p);
      }
      if (type === 'transfer') {
        const to = p.to4
          ? matchAccount({ ...p, kind: 'bank_credit', last4: p.to4 }, accounts)
          : null;
        if (side(p) === 'in') {
          // A card bill payment or money from your own name: the matched account received it.
          counterAccountId = mine.accountId;
          accountId = null;
        } else {
          counterAccountId = to?.accountId ?? null;
          if (p.hint === 'atm' && cash.length === 1) counterAccountId = cash[0]!.id;
        }
      }
      if (g.reverses) {
        const spent = head(g.reverses).p;
        why = `refund of the ${spent.merchant ?? ''} spend on ${spent.when?.date ?? ''}`.replace(
          /\s+/g,
          ' ',
        );
      }
    }
    if (recordedAs) why = 'already recorded: merge it into that transaction';
    else if (decided.length > 0) {
      suggestIgnore = true;
      why = 'the other message of this event was ignored';
    }
    if (flag === 'not_yours') suggestIgnore = true;

    // A foreign amount on an account in another currency: the form estimates the charge.
    let originalAmount: number | null = null;
    let originalCurrency: string | null = null;
    const account = accountId ? accountById.get(accountId) : undefined;
    if (account && account.currency !== currency && type !== 'transfer') {
      originalAmount = amount;
      originalCurrency = currency;
      amount = null;
      currency = account.currency;
    }

    // Category: the payee's last confirmed one, then the keyword rule.
    const merchant = firstOf(g, 'merchant') ?? firstOf(g, 'party');
    let categoryId: string | null = null;
    if (['expense', 'income', 'refund'].includes(type)) {
      const remembered = payee.get(letters(merchant));
      const known = remembered ? categoryById.get(remembered) : undefined;
      const ruled = categoryPath ? paths.get(letters(categoryPath)) : undefined;
      const pick = [known, ruled].find((c) => c && !c.archivedAt && fits(c, type));
      categoryId = pick?.id ?? null;
    }

    // When and where.
    const first = g.rows[0]!;
    const offset = first.m.utcOffset ?? OFFSET_MIN[p.tz];
    const arrived = first.m.channel === 'paste' ? null : first.m.receivedAt;
    const instant = p.when?.instant ?? (p.when ? null : arrived);
    const date = instant
      ? localDate(Date.parse(instant), offset)
      : (p.when?.date ?? localDate(Date.parse(first.m.receivedAt), offset));
    const placed = all.find((r) => r.m.latitude !== null && r.m.longitude !== null)?.m;

    const draft: InboxDraft = {
      type,
      accountId,
      counterAccountId: type === 'transfer' ? counterAccountId : null,
      amount,
      currency,
      originalAmount,
      originalCurrency,
      categoryId,
      merchant: merchant?.slice(0, 100) ?? null,
      note: firstOf(g, 'info')?.slice(0, 500) ?? null,
      refNo: firstOf(g, 'ref')?.slice(0, 60) ?? null,
      date,
      occurredAt: instant,
      utcOffset: instant ? offset : null,
      latitude: placed?.latitude ?? null,
      longitude: placed?.longitude ?? null,
      folioId,
      quantity,
    };
    items.push({
      key: all.map((r) => r.m.id).sort()[0]!,
      messageIds: pending.map((r) => r.m.id),
      messages: [...all]
        .sort((a, b) => a.m.receivedAt.localeCompare(b.m.receivedAt))
        .map((r) => r.m),
      parsed: p,
      flag,
      digits,
      why,
      suggestIgnore,
      draft,
      recordedAs,
      time: eventTime(first),
      templateIds: pending.map((r) => r.p.template),
      spans: pending.map((r) => r.p.spans),
      groupKind: g.pair
        ? type === 'investment' || type === 'redemption'
          ? 'investment'
          : 'transfer'
        : g.paidFor
          ? 'fastag'
          : g.reverses
            ? 'refund'
            : g.rows.length > 1
              ? new Set(g.rows.map((r) => r.p.template)).size > 1
                ? 'twins'
                : 'resent'
              : 'single',
    });
  }
  items.sort((a, b) => b.time - a.time);
  return { items, others };
}

/** The first value of a field among a group's messages (twins add what the first lacks). */
function firstOf(
  g: Group<RawMessage>,
  field: 'merchant' | 'party' | 'info' | 'ref',
): string | null {
  return g.rows.map((r) => r.p[field]).find(Boolean) ?? null;
}

export type MergeCandidate = Pick<
  Transaction,
  'id' | 'date' | 'type' | 'accountId' | 'counterAccountId' | 'amount' | 'refNo' | 'merchant'
>;

/**
 * Existing transactions an item may already be (SPEC §6.7): the same reference number, else the
 * same account and amount within ±2 days. Only suggested; the owner merges.
 */
export function mergeCandidates(
  item: InboxItem,
  transactions: readonly MergeCandidate[],
): MergeCandidate[] {
  const d = item.draft;
  const ref = letters(d.refNo);
  const day = Date.parse(`${d.date}T00:00:00Z`);
  return transactions.filter((t) => {
    if (ref.length >= 6 && letters(t.refNo) === ref) return true;
    if (d.amount === null || t.amount !== d.amount) return false;
    const accounts = [t.accountId, t.counterAccountId];
    const sameAccount =
      (d.accountId && accounts.includes(d.accountId)) ||
      (d.counterAccountId && accounts.includes(d.counterAccountId));
    return Boolean(sameAccount) && Math.abs(Date.parse(`${t.date}T00:00:00Z`) - day) <= 2 * DAY;
  });
}
