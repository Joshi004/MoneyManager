/**
 * Account matching, grouping and inbox items (SPEC §6.7, v0.26, v0.27) on synthetic messages
 * written in the built-in formats.
 */
import type { RawMessage } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  buildInbox,
  itemStatus,
  matchAccount,
  mergeCandidates,
  missingFields,
  parse,
  type InboxAccount,
  type InboxCategory,
} from '../src/index';

const account = (
  over: Partial<InboxAccount> & Pick<InboxAccount, 'id' | 'name'>,
): InboxAccount => ({
  type: 'bank',
  institution: null,
  last4: null,
  cards: [],
  status: 'active',
  currency: 'INR',
  holderNames: [],
  ...over,
});

const ACCOUNTS: InboxAccount[] = [
  account({
    id: 'hdfc-card',
    name: 'Infinia',
    type: 'credit_card',
    institution: 'HDFC',
    last4: '1111',
  }),
  account({ id: 'hdfc-bank', name: 'HDFC Savings', institution: 'HDFC Bank', last4: '2222' }),
  account({
    id: 'pnb',
    name: 'PNB',
    institution: 'Punjab National Bank',
    last4: '3333',
    cards: [{ last4: '4444', name: null }],
    holderNames: ['A Owner'],
  }),
  account({
    id: 'axis-card',
    name: 'Axis Flipkart',
    type: 'credit_card',
    institution: 'Axis Bank',
    last4: '5555',
  }),
  account({
    id: 'mashreq',
    name: 'Mashreq Biz',
    institution: 'Mashreq',
    last4: '0301',
    currency: 'AED',
    cards: [
      { last4: '7777', name: 'NEO BIZ', closed: true },
      { last4: '8888', name: null },
    ],
  }),
  account({
    id: 'old',
    name: 'Old SBI',
    institution: 'State Bank of India',
    last4: '6666',
    status: 'closed',
  }),
  account({ id: 'cash', name: 'Cash', type: 'cash' }),
];

const cat = (
  id: string,
  name: string,
  parentId: string | null = null,
  kind: InboxCategory['kind'] = 'expense',
) => ({ id, name, parentId, kind, archivedAt: null }) satisfies InboxCategory;
const CATEGORIES: InboxCategory[] = [
  cat('food', 'Food'),
  cat('delivery', 'Food delivery', 'food'),
  cat('restaurants', 'Restaurants', 'food'),
  cat('transport', 'Transport'),
  cat('tolls', 'Parking & tolls', 'transport'),
  cat('salary', 'Salary', null, 'income'),
];

let seq = 0;
const msg = (body: string, over: Partial<RawMessage> = {}): RawMessage => ({
  id: `m${String(++seq).padStart(3, '0')}`,
  channel: 'paste',
  sender: null,
  body,
  receivedAt: '2026-12-21T05:00:00.000Z',
  utcOffset: null,
  latitude: null,
  longitude: null,
  status: 'pending',
  transactionId: null,
  decidedAt: null,
  ...over,
});
const build = (messages: RawMessage[], extra: Partial<Parameters<typeof buildInbox>[0]> = {}) =>
  buildInbox({ messages, accounts: ACCOUNTS, categories: CATEGORIES, ...extra });

const SPEND = 'Spent Rs.450 On HDFC Bank Card 1111 At SWIGGY On 2026-12-20:13:05:00';

describe('matchAccount', () => {
  const match = (text: string) => matchAccount(parse({ text })!, ACCOUNTS);

  it('finds an account by its last 4 or one of its cards', () => {
    expect(match(SPEND)).toEqual({ accountId: 'hdfc-card', flag: null, digits: '1111' });
    expect(
      match(
        'Mashreq Debit Card ending 8888 was used for a transaction of AED 29.14 at CAFE on Saturday, 19 December 2026, 10:12 pm. Available balance: AED 344.61',
      ),
    ).toMatchObject({ accountId: 'mashreq', flag: null });
  });

  it('matches trailing digits, since some banks print 3', () => {
    expect(
      match(
        'Your a/c no XX333 is credited by Rs 500.00 on 20-12-26 10:05:32 by A PAYEE (IMPS Ref no 123456789012)',
      ),
    ).toMatchObject({ accountId: 'pnb', digits: '333' });
  });

  it('flags digits that match no active account, and closed cards', () => {
    expect(match('Rs.120 spent on HDFC Bank Card x9999 at ZOMATO on 2026-12-20:14:00:00')).toEqual({
      accountId: null,
      flag: 'not_yours',
      digits: '9999',
    });
    // A closed account doesn't count.
    expect(
      match(
        'Your A/C XXXXX996666 Debited INR 1,000.00 on 16/12/26 -SAMPLE NOTE. Avl Balance INR 8,210.59',
      ),
    ).toMatchObject({ accountId: null, flag: 'not_yours' });
    expect(
      match(
        'Mashreq Debit Card ending 7777 was used for a transaction of AED 29.14 at CAFE on Saturday, 19 December 2026, 10:12 pm. Available balance: AED 344.61',
      ),
    ).toEqual({ accountId: 'mashreq', flag: 'card_closed', digits: '7777' });
  });

  it('places a message without digits when one account of that bank and kind exists', () => {
    expect(
      match(
        'HDFC Bank : NEFT money transfer Txn No HDFCN1234 for Rs INR 1,000.00 has been credited to A PAYEE on 19-12-2026 at 10:00:00',
      ),
    ).toEqual({ accountId: 'hdfc-bank', flag: null, digits: null });
  });

  it('leaves funds and FASTag without an account, unflagged', () => {
    expect(
      match(
        'Kotak FASTag:Rs.75.00 paid for Toll at SAMPLE PLAZA for ZZ99ZZ9999 on 20-12-2026@17:35 .Bal.415.79',
      ),
    ).toEqual({ accountId: null, flag: null, digits: null });
  });
});

describe('buildInbox', () => {
  it('turns a card spend into a complete expense with its time and category', () => {
    const { items, others } = build([msg(SPEND, { latitude: 12.97, longitude: 77.59 })]);
    expect(others).toEqual([]);
    expect(items).toHaveLength(1);
    const { draft } = items[0]!;
    expect(draft).toMatchObject({
      type: 'expense',
      accountId: 'hdfc-card',
      amount: 45000,
      currency: 'INR',
      categoryId: 'delivery',
      merchant: 'SWIGGY',
      date: '2026-12-20',
      // Printed in IST; a paste has no phone offset, so the bank's zone is used.
      occurredAt: '2026-12-20T07:35:00.000Z',
      utcOffset: 330,
      latitude: 12.97,
      longitude: 77.59,
    });
    expect(missingFields(draft)).toEqual([]);
    // For the decision log: one template id and one span list per pending message.
    expect(items[0]).toMatchObject({ groupKind: 'single', templateIds: ['hdfc-card-spent'] });
    expect(items[0]!.spans).toHaveLength(1);
    expect(items[0]!.spans[0]!.map((s) => s.field)).toContain('amount');
  });

  it("uses the payee's last confirmed category before the keyword rules", () => {
    const { items } = build([msg(SPEND)], {
      payeeCategories: [{ merchant: 'swiggy', categoryId: 'restaurants' }],
    });
    expect(items[0]!.draft.categoryId).toBe('restaurants');
  });

  it("dates the event at the phone's offset", () => {
    // 23:30 IST on the 20th is 22:00 in Dubai (UTC+4) the same day; at UTC+9 it's the 21st.
    const late = 'Spent Rs.10 On HDFC Bank Card 1111 At SHOP On 2026-12-20:23:30:00';
    expect(build([msg(late, { channel: 'shortcut', utcOffset: 240 })]).items[0]!.draft.date).toBe(
      '2026-12-20',
    );
    expect(build([msg(late, { channel: 'shortcut', utcOffset: 540 })]).items[0]!.draft.date).toBe(
      '2026-12-21',
    );
  });

  it('flags Not your account, suggests Ignore and leaves the account to pick', () => {
    const item = build([
      msg('Rs.120 spent on HDFC Bank Card x9999 at ZOMATO on 2026-12-20:14:00:00'),
    ]).items[0]!;
    expect(item).toMatchObject({ flag: 'not_yours', digits: '9999', suggestIgnore: true });
    expect(item.draft.accountId).toBeNull();
    expect(missingFields(item.draft)).toContain('account');
  });

  it('keeps a closed card on its account, flagged', () => {
    const item = build([
      msg(
        'Mashreq Debit Card ending 7777 was used for a transaction of AED 29.14 at CAFE on Saturday, 19 December 2026, 10:12 pm. Available balance: AED 344.61',
      ),
    ]).items[0]!;
    expect(item).toMatchObject({ flag: 'card_closed', digits: '7777', suggestIgnore: false });
    expect(item.draft).toMatchObject({ accountId: 'mashreq', currency: 'AED', amount: 2914 });
  });

  it('pairs a debit and a credit between own accounts into one transfer', () => {
    const { items } = build([
      msg(
        'IMPS INR 5,000.00 sent from HDFC Bank A/c XX2222 on 20-12-26 To A/c xxxxxxxxxxxx3333 Ref-123456789012',
      ),
      msg(
        'Your a/c no XX333 is credited by Rs 5000.00 on 20-12-26 10:05:32 by A PAYEE (IMPS Ref no 123456789012)',
      ),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]!.messageIds).toHaveLength(2);
    expect(items[0]!.draft).toMatchObject({
      type: 'transfer',
      accountId: 'hdfc-bank',
      counterAccountId: 'pnb',
      amount: 500000,
    });
    expect(missingFields(items[0]!.draft)).toEqual([]);
    expect(items[0]!.groupKind).toBe('transfer');
    expect(items[0]!.templateIds).toHaveLength(2);
    expect(items[0]!.spans).toHaveLength(2);
  });

  it("merges a bank's twin messages, and offers a late twin for merging", () => {
    const neft =
      'HDFC Bank : NEFT money transfer Txn No HDFCN1234 for Rs INR 1,000.00 has been credited to A PAYEE on 19-12-2026 at 10:00:00';
    const update =
      'UPDATE: INR 1,000.00 debited from HDFC Bank XX2222 on 19-DEC-26. Info: NEFT. Avl bal:INR 5,000.00';
    expect(build([msg(neft), msg(update)]).items).toHaveLength(1);
    expect(build([msg(neft), msg(update)]).items[0]!.groupKind).toBe('twins');

    // The NEFT text has no digits: with two HDFC bank accounts the debit alert's ··2222 decides.
    const second = account({
      id: 'hdfc-2',
      name: 'HDFC Joint',
      institution: 'HDFC',
      last4: '9999',
    });
    const twins = build([msg(neft), msg(update)], { accounts: [...ACCOUNTS, second] }).items;
    expect(twins.map((i) => i.draft.accountId)).toEqual(['hdfc-bank']);

    const confirmed = msg(neft, { status: 'confirmed', transactionId: 'txn-1' });
    const late = msg(update);
    const item = build([confirmed, late]).items[0]!;
    expect(item).toMatchObject({ recordedAs: 'txn-1', messageIds: [late.id] });
    // Aligned with the pending messages only.
    expect(item.templateIds).toEqual([parse({ text: update })!.template]);
    expect(item.spans).toHaveLength(1);
  });

  it('suggests Ignore for a toll paid from the FASTag balance', () => {
    const item = build([
      msg(
        'Kotak FASTag:Rs.75.00 paid for Toll at SAMPLE PLAZA for ZZ99ZZ9999 on 20-12-2026@17:35 .Bal.415.79',
      ),
    ]).items[0]!;
    expect(item.suggestIgnore).toBe(true);
    expect(item.draft.categoryId).toBe('tolls');
    expect(item.groupKind).toBe('single');
  });

  it('marks a re-sent alert as resent', () => {
    const item = build([msg(SPEND), msg(SPEND)]).items[0]!;
    expect(item.groupKind).toBe('resent');
    expect(item.templateIds).toEqual(['hdfc-card-spent', 'hdfc-card-spent']);
  });

  it('leaves a foreign amount for the form to convert', () => {
    const item = build([msg('Spent Card no. XX5555 USD 20.00 20-12-26 14:11:41 SHOP Avl Lmt')])
      .items[0]!;
    expect(item.draft).toMatchObject({
      accountId: 'axis-card',
      amount: null,
      currency: 'INR',
      originalAmount: 2000,
      originalCurrency: 'USD',
    });
    expect(missingFields(item.draft)).toContain('form');
  });

  it('lists messages no template reads under Other messages', () => {
    const promo = msg('Get 50% off your next order with code SAVE50');
    const done = msg('Another promo', { status: 'ignored' });
    expect(build([promo, done]).others.map((m) => m.id)).toEqual([promo.id]);
  });

  it('suggests existing transactions to merge with', () => {
    const item = build([msg(SPEND)]).items[0]!;
    const candidate = {
      id: 't1',
      date: '2026-12-21',
      type: 'expense' as const,
      accountId: 'hdfc-card',
      counterAccountId: null,
      amount: 45000,
      refNo: null,
      merchant: 'Swiggy',
    };
    expect(mergeCandidates(item, [candidate]).map((t) => t.id)).toEqual(['t1']);
    expect(mergeCandidates(item, [{ ...candidate, date: '2026-12-24' }])).toEqual([]);
    expect(mergeCandidates(item, [{ ...candidate, amount: 45001 }])).toEqual([]);
    // An account picked on the card counts: that is what Confirm would save (v0.62).
    const picked = { draft: { ...item.draft, accountId: 'pnb' } };
    expect(mergeCandidates(picked, [candidate])).toEqual([]);
    expect(mergeCandidates(picked, [{ ...candidate, accountId: 'pnb' }])).toHaveLength(1);
  });
});

describe('itemStatus (Confirm all ready, SPEC v0.38)', () => {
  const currencyOf = (id: string) => ACCOUNTS.find((a) => a.id === id)?.currency;
  const status = (
    item: ReturnType<typeof build>['items'][number],
    over: Partial<Parameters<typeof itemStatus>[2]> = {},
    picks: Partial<ReturnType<typeof build>['items'][number]['draft']> = {},
  ) => itemStatus(item, { ...item.draft, ...picks }, { candidates: 0, currencyOf, ...over });

  it("a complete spend in its account's currency is ready", () => {
    const item = build([msg(SPEND)]).items[0]!;
    expect(status(item)).toEqual({ missing: [], warnings: [], ready: true });
  });

  it('a missing category is not ready until it is picked', () => {
    const item = build([
      msg('Spent Rs.99 On HDFC Bank Card 1111 At UNKNOWN SHOP On 2026-12-20:13:05:00'),
    ]).items[0]!;
    expect(status(item)).toMatchObject({ missing: ['category'], ready: false });
    expect(status(item, {}, { categoryId: 'food' }).ready).toBe(true);
  });

  it('a transfer between own accounts of one currency is ready; across currencies it is not', () => {
    const item = build([
      msg(
        'IMPS INR 5,000.00 sent from HDFC Bank A/c XX2222 on 20-12-26 To A/c xxxxxxxxxxxx3333 Ref-123456789012',
      ),
      msg(
        'Your a/c no XX333 is credited by Rs 5000.00 on 20-12-26 10:05:32 by A PAYEE (IMPS Ref no 123456789012)',
      ),
    ]).items[0]!;
    expect(status(item).ready).toBe(true);
    expect(status(item, {}, { counterAccountId: 'mashreq' }).ready).toBe(false);
  });

  it('warns about a possible duplicate, a locked month and an account in another currency', () => {
    const item = build([msg(SPEND)]).items[0]!;
    expect(status(item, { candidates: 1 })).toMatchObject({
      warnings: ['duplicate'],
      ready: false,
    });
    expect(status(item, { isLocked: (d) => d.startsWith('2026-12') })).toMatchObject({
      warnings: ['locked'],
      ready: false,
    });
    // An INR amount on the AED account: the form converts it.
    expect(status(item, {}, { accountId: 'mashreq' }).ready).toBe(false);
  });

  it('Not your account stays a warning even after an account is picked', () => {
    const item = build([
      msg('Rs.120 spent on HDFC Bank Card x9999 at ZOMATO on 2026-12-20:14:00:00'),
    ]).items[0]!;
    const s = status(item, {}, { accountId: 'hdfc-card' });
    expect(s.warnings).toEqual(expect.arrayContaining(['not_yours', 'suggest_ignore']));
    expect(s.ready).toBe(false);
  });

  it('a closed card, a foreign amount and a partly recorded event are not ready', () => {
    const closed = build([
      msg(
        'Mashreq Debit Card ending 7777 was used for a transaction of AED 29.14 at CAFE on Saturday, 19 December 2026, 10:12 pm. Available balance: AED 344.61',
      ),
    ]).items[0]!;
    expect(status(closed, {}, { categoryId: 'food' })).toMatchObject({
      warnings: ['card_closed'],
      ready: false,
    });

    const foreign = build([msg('Spent Card no. XX5555 USD 20.00 20-12-26 14:11:41 SHOP Avl Lmt')])
      .items[0]!;
    const f = status(foreign, {}, { categoryId: 'food' });
    expect(f.warnings).toContain('foreign_estimate');
    expect(f.missing).toContain('form');
    expect(f.ready).toBe(false);

    const update =
      'UPDATE: INR 1,000.00 debited from HDFC Bank XX2222 on 19-DEC-26. Info: NEFT. Avl bal:INR 5,000.00';
    const neft =
      'HDFC Bank : NEFT money transfer Txn No HDFCN1234 for Rs INR 1,000.00 has been credited to A PAYEE on 19-12-2026 at 10:00:00';
    const late = build([msg(neft, { status: 'confirmed', transactionId: 'txn-1' }), msg(update)])
      .items[0]!;
    expect(status(late, {}, { categoryId: 'food' }).warnings).toContain('recorded');
  });

  it('fund buys and sells always go through the form', () => {
    const item = build([msg(SPEND)]).items[0]!;
    expect(status(item, {}, { type: 'investment', folioId: 'f1', categoryId: null }).ready).toBe(
      false,
    );
  });
});
