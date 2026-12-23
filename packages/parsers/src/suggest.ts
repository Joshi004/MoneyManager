// Suggest a transaction type and category for one inbox item (SPEC §6.7). Deterministic rules
// only: the owner confirms or edits every suggestion. The category confirmed the last time the
// same payee appeared ("merchant memory", items.ts) comes first; these keyword rules are the
// fallback for payees never seen before. Category names are the starter categories as
// "Parent › Child" paths (core/categories.ts).

import type { Parsed } from './parse';
import type { Hint } from './templates';

export type SuggestedType =
  'expense' | 'income' | 'transfer' | 'refund' | 'investment' | 'redemption' | 'ignore';

export interface Suggestion {
  type: SuggestedType;
  /** A category path, e.g. "Food › Food delivery". */
  category?: string | null;
  why?: string;
}

export interface SuggestContext {
  /** The names on the owner's accounts (SPEC §6.1). */
  ownerNames: readonly string[];
  /** The owner's account and card digits. */
  own4: ReadonlySet<string>;
}

const EXPENSE_RULES: readonly (readonly [RegExp, string])[] = [
  [
    /instamart|blinkit|blink ?comme|zepto|bigbasket|carrefour|lulu|spinneys|lotus'?s|7-eleven|grocer|supermarket|hypermarket|d ?mart/i,
    'Groceries',
  ],
  [/swiggy|zomato|eatsure|talabat|deliveroo|noon food/i, 'Food › Food delivery'],
  [/starbucks|coffee|cafe|chai|bakery|costa/i, 'Food › Coffee & snacks'],
  [
    /restu?ran|resta\b|kitchen|pizza|kebab|biryani|dhaba|grill|burger|mcdonald|kfc/i,
    'Food › Restaurants',
  ],
  [/fuel|petrol|filling|hpcl|bpcl|iocl|indian oil|enoc|adnoc|emarat/i, 'Transport › Fuel'],
  [
    /uber|\bola\b|rapido|didi|careem|lyft|\bbolt\b|taxi|hellobike|\bgrab\b/i,
    'Transport › Cab & auto',
  ],
  [/metro|\brta\b|irctc|railway|\bnol\b/i, 'Transport › Public transport'],
  [/toll|parking|fastag|salik|annual pass|national highway|nhai/i, 'Transport › Parking & tolls'],
  [/electric|power|bescom|upcl|dewa|hdfcbpelec/i, 'Utilities › Electricity'],
  [/gas bill|bharatgas|indane|natural gas/i, 'Utilities › Gas'],
  [
    /airtel|vodafone|etisalat|\bdu\b|fibernet|broadband|\bjio\b(?!star)/i,
    'Utilities › Mobile & internet',
  ],
  [
    /netflix|hotstar|jiostar|prime|spotify|youtube|apple\.com|google play|linkedin|cursor|anthropic|claude|openai|chatgpt|google ?workspace|googleworksp|github|icloud/i,
    'Subscriptions',
  ],
  [/myntr|ajio|zara|h&m|uniqlo|levi|puma|nike|adidas/i, 'Shopping › Clothing'],
  [/croma|reliance digital|vijay sales/i, 'Shopping › Electronics'],
  [/ikea|home centre|pepperfry/i, 'Shopping › Home & kitchen'],
  [/amazon|flipkart|noon|meesho/i, 'Shopping'],
  [
    /hotel|hilton|marriott|intercontinental|hyatt|oyo|airbnb|booking\.com|resort/i,
    'Travel › Hotels',
  ],
  [
    /flight|airline|airways|indigo|air ?india|emirates|flydubai|akasa|spicejet|cleartrip|easemytrip|makemytrip/i,
    'Travel › Flights',
  ],
  [/pharm|apollo|1mg|netmeds|medplus|chemist/i, 'Health › Pharmacy'],
  [/hospital|clinic|diagnostic/i, 'Health › Doctor'],
  [/\bgym\b|cult\.?fit|fitness/i, 'Health › Fitness'],
  [/insurance|pmjjby|pmsby|\blic\b/i, 'Insurance'],
  [/bookmyshow|\bpvr\b|inox|cinema/i, 'Entertainment'],
  [/cbdt|income ?tax|\btds\b/i, 'Taxes'],
  [/charges|\bvat\b|fall below|\bfees?\b|penalty/i, 'Fees & Charges › Bank fees'],
];
const INCOME_RULES: readonly (readonly [RegExp, string])[] = [
  [/payroll|salary/i, 'Salary'],
  [/interest/i, 'Interest'],
  [/cashback|reward/i, 'Cashback & rewards'],
  [/dividend/i, 'Dividend'],
];
/**
 * The starter category ("Parent › Child") the keyword rules give a payee or a bank's text, or
 * null. Shared with statement import (SPEC §6.8). Refunds use the expense rules.
 */
export const ruleCategory = (text: string, kind: 'expense' | 'income'): string | null =>
  (kind === 'income' ? INCOME_RULES : EXPENSE_RULES).find(([re]) => re.test(text))?.[1] ?? null;

const HINT_CATEGORY: Partial<Record<Hint, string>> = {
  fees: 'Fees & Charges › Bank fees',
  insurance: 'Insurance',
  toll: 'Transport › Parking & tolls',
  cashback: 'Cashback & rewards',
};

const letters = (text: string | null | undefined) =>
  (text ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** The type, category and a reason for one parsed message (the item's first message). */
export function suggest(p: Parsed, ctx: SuggestContext): Suggestion {
  const ownName = (text: string | null) =>
    Boolean(text) &&
    ctx.ownerNames.some((n) => letters(n).length >= 3 && letters(text).includes(letters(n)));
  const ownAccount = (d: string | null) =>
    Boolean(d) && [...ctx.own4].some((o) => o.endsWith(d!) || d!.endsWith(o));
  const text = [p.merchant, p.info, p.party].filter(Boolean).join(' ');
  const rule = (kind: 'expense' | 'income') => ruleCategory(text, kind);
  const hinted = p.hint ? (HINT_CATEGORY[p.hint] ?? null) : null;

  switch (p.kind) {
    case 'card_spend':
      return { type: 'expense', category: hinted ?? rule('expense') };
    case 'wallet_spend':
      return { type: 'ignore', why: 'paid from the FASTag balance; the top-up was the expense' };
    case 'wallet_topup':
      return {
        type: 'expense',
        category: 'Transport › Parking & tolls',
        why: 'no payment SMS found; pick the account that paid',
      };
    case 'card_refund':
      return { type: 'refund', category: rule('expense') };
    case 'card_credit':
      return { type: 'income', category: hinted ?? rule('income') };
    case 'card_payment':
      return { type: 'transfer', why: 'card bill payment; pick the account it came from' };
    case 'card_to_bank':
      return { type: 'transfer', why: 'card balance refunded to a bank account' };
    case 'mf_buy':
      return { type: 'investment' };
    case 'mf_sell':
      return { type: 'redemption' };
  }
  const debit = p.kind === 'bank_debit';
  if (p.hint === 'atm') return { type: 'transfer', why: 'ATM withdrawal: to cash' };
  if (ownAccount(p.to4)) return { type: 'transfer', why: 'to an account of yours' };
  if (/credit ?card ?payment/i.test(text))
    return { type: 'transfer', why: 'credit card bill payment' };
  if (ownName(p.party) || ownName(p.info))
    return { type: 'transfer', why: debit ? 'sent to your own name' : 'from your own name' };
  if (/loan a\/c/i.test(text)) return { type: 'transfer', why: 'loan payment' };
  return {
    type: debit ? 'expense' : 'income',
    category: hinted ?? rule(debit ? 'expense' : 'income'),
    why: debit && !p.merchant && !p.party && !p.info ? 'no payee in the SMS' : undefined,
  };
}
