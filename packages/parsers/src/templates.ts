// Built-in SMS templates (SPEC §6.7): one regex per bank message format, with named groups for
// the fields. Ported from the Phase 9 prototype; `scripts/sms/parse-report.ts` measures them on
// the owner's history (local only).
//
// Fields of a template:
//   id      unique; the part before the first "-" is the institution (a key of BANK_ALIASES)
//   sender  regex for the sender's core ID (JM-HDFCBK-S → HDFCBK); only a safety net, since the
//           texts are specific enough to match without it (a paste has no sender)
//   kind    what happened, from the named account's point of view:
//           card_spend, card_refund, card_credit (cashback), card_payment (bill payment received
//           by the card), card_to_bank, bank_debit, bank_credit, bank (direction in the text),
//           wallet_spend, wallet_topup, mf_buy, mf_sell
//   tz      time zone of the dates the bank prints (its home zone, not where the owner is)
//   cur     currency when the text doesn't name one in a (?<cur>) group
//   hint    extra meaning for the suggestion: atm, fees, insurance, toll, cashback
//   re      the regex, run on the text with whitespace collapsed to single spaces. Groups:
//           amount, cur, last4 (the account or card), to4 (the other own account), merchant,
//           party (the other person), info (the bank's note), when (date and maybe time),
//           ref, balance, fund, units, nav, folio, vehicle, dir (CREDIT/DEBIT)

export type TemplateKind =
  | 'card_spend'
  | 'card_refund'
  | 'card_credit'
  | 'card_payment'
  | 'card_to_bank'
  | 'bank_debit'
  | 'bank_credit'
  | 'bank'
  | 'wallet_spend'
  | 'wallet_topup'
  | 'mf_buy'
  | 'mf_sell';

/** A parsed message's kind: `bank` is resolved into a debit or a credit. */
export type MessageKind = Exclude<TemplateKind, 'bank'>;

export type TimeZoneKey = 'IST' | 'GST';
export type Hint = 'atm' | 'fees' | 'insurance' | 'toll' | 'cashback';

export interface Template {
  id: string;
  sender: RegExp;
  kind: TemplateKind;
  tz: TimeZoneKey;
  cur?: string;
  hint?: Hint;
  re: string;
}

const AMT = String.raw`(?<amount>\d[\d,]*(?:\.\d+)?|\.\d+)`; // "Rs..91" is ₹0.91
const ACCT = String.raw`[Xx*]*\d*?(?<last4>\d{3,4})(?!\d)`; // XX1146, XXXXX666548, **4562, XX146
const BAL = String.raw`(?<balance>-?\d[\d,]*(?:\.\d+)?)`;
const t = (strings: TemplateStringsArray) =>
  String.raw({ raw: strings.raw })
    .replaceAll('{AMT}', AMT)
    .replaceAll('{ACCT}', ACCT)
    .replaceAll('{BAL}', BAL);

const IST = 'IST' as const;
const GST = 'GST' as const;
const HDFC = /HDFCB[KN]/;
const PNB = /PNBSMS/;
const SBI = /CBSSBI|SBIPSG/;
const AXIS = /AXISBK/i;
const KOTAK = /KOTAK/;
const MASHREQ = /Mashreq/i;

// Pairs of templates a bank sends for one event: merged into one item when the amounts match
// within 3 days. Other look-alikes are only flagged for the owner.
export const TWINS: readonly (readonly [string, string])[] = [
  ['hdfc-card-payment', 'hdfc-card-payment-2'],
  ['hdfc-card-bill-paid', 'hdfc-card-smartpay'],
  ['hdfc-card-bill-paid', 'hdfc-card-spent'],
  ['hdfc-ac-neft-sent', 'hdfc-ac-debited'],
  ['hdfc-ac-imps-sent', 'hdfc-ac-deducted'],
  ['sbi-debited', 'sbi-si-executed'],
];

export const TEMPLATES: readonly Template[] = [
  // HDFC Bank: credit cards. Spends abroad are printed already converted to rupees.
  {
    id: 'hdfc-card-spent',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Spent Rs\.?{AMT} On HDFC Bank Card (?<last4>\d{4}) At (?<merchant>.+?) On (?<when>\d{4}-\d{2}-\d{2}:\d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-card-spent-2',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Rs\.{AMT} spent on HDFC Bank Card x(?<last4>\d{4}) at (?<merchant>.+?) on (?<when>\d{4}-\d{2}-\d{2}:\d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-card-no-otp',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Rs\.{AMT} without OTP/PIN HDFC Bank Card x(?<last4>\d{4}) At (?<merchant>.+?) On (?<when>\d{4}-\d{2}-\d{2}:\d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-card-amount-spent',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Amount Spent: Rs\.{AMT} with HDFC Bank Credit Card (?<last4>\d{4}) at (?<merchant>.+?) on (?<when>\d{4}-\d{2}-\d{2}:\d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-card-reversed',
    sender: HDFC,
    kind: 'card_refund',
    tz: IST,
    cur: 'INR',
    re: t`^Transaction Reversed!\s*On HDFC Bank CREDIT Card xx(?<last4>\d{4}) Amt: Rs\.{AMT} By (?<merchant>.+?) On (?<when>\d{4}-\d{2}-\d{2}:\d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-card-refunded',
    sender: HDFC,
    kind: 'card_refund',
    tz: IST,
    cur: 'INR',
    re: t`^Alert! Rs\. {AMT} refunded by (?<merchant>.+?) on (?<when>\d{2}/[A-Z]{3}/\d{4}) & adjusted against HDFC Bank Credit Card (?<last4>\d{4})`,
  },
  {
    id: 'hdfc-card-payment',
    sender: HDFC,
    kind: 'card_payment',
    tz: IST,
    cur: 'INR',
    re: t`^DEAR HDFCBANK CARDMEMBER, PAYMENT OF Rs\. {AMT} RECEIVED TOWARDS YOUR CREDIT CARD ENDING WITH (?<last4>\d{4}) ON (?<when>\d{1,2}-\d{1,2}-\d{4})`,
  },
  {
    id: 'hdfc-card-payment-2',
    sender: HDFC,
    kind: 'card_payment',
    tz: IST,
    cur: 'INR',
    re: t`^HDFC Bank Cardmember, Payment of Rs {AMT} was credited to your card ending (?<last4>\d{4}) on (?<when>\d{2}/[A-Z]{3}/\d{4})`,
  },
  {
    id: 'hdfc-card-bill-paid',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Bill Paid[:!] (?<merchant>.+?) Bill (?<ref>\d+) of Rs\. {AMT} paid on (?<when>\d{2}-[A-Za-z]{3}-\d{4}) from HDFC Bank Credit Card [Xx.]*(?<last4>\d{4})`,
  },
  {
    id: 'hdfc-card-smartpay',
    sender: HDFC,
    kind: 'card_spend',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Smart Pay Customer,\s*We have successfully debited your HDFC Bank Credit card ending (?<last4>\d{4}) to pay your (?<merchant>.+?) bill for the amount Rs {AMT}`,
  },
  {
    id: 'hdfc-card-excess-refund',
    sender: HDFC,
    kind: 'card_to_bank',
    tz: IST,
    cur: 'INR',
    re: t`^Excess Balance Refunded: Rs\.{AMT} has been credited from your HDFC Bank Credit Card ending (?<last4>\d{4}) to your Bank A/c ending (?<to4>\d{4}) on (?<when>\d{2}/\d{2}/\d{4})`,
  },

  // HDFC Bank: savings account.
  {
    id: 'hdfc-ac-debited',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^UPDATE: INR {AMT} debited from HDFC Bank {ACCT} on (?<when>\d{2}-[A-Z]{3}-\d{2})\. Info: (?<info>.+?)\.? Avl bal:INR {BAL}`,
  },
  {
    id: 'hdfc-ac-deducted',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Amt Deducted! Rs\.{AMT} from your HDFC Bank A/c {ACCT} for (?<info>.+?) via HDFC Bank Online Banking`,
  },
  {
    id: 'hdfc-ac-imps-sent',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^IMPS INR {AMT} sent from HDFC Bank A/c {ACCT} on (?<when>\d{2}-\d{2}-\d{2}) To A/c x*(?<to4>\d{4}) Ref-(?<ref>\d+)`,
  },
  {
    id: 'hdfc-ac-neft-sent',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^HDFC Bank : NEFT money transfer Txn No (?<ref>\w+) for Rs INR {AMT} has been credited to (?<party>.+?) on (?<when>\d{2}-\d{2}-\d{4} at \d{2}:\d{2}:\d{2})`,
  },
  {
    id: 'hdfc-ac-paid',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Alert! Paid Rs\. {AMT} For: (?<info>.+?) From HDFC Bank A/c {ACCT}`,
  },
  {
    id: 'hdfc-ac-payment-successful',
    sender: HDFC,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Payment Successful! Rs\. {AMT} from A/c {ACCT} to (?<merchant>\S+) via HDFC Bank NetBanking`,
  },
  {
    id: 'hdfc-ac-deposited',
    sender: HDFC,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Update! INR {AMT} deposited in HDFC Bank A/c {ACCT} on (?<when>\d{2}-[A-Z]{3}-\d{2}) for (?<info>.+?)\.\s*Avl bal INR {BAL}`,
  },
  {
    id: 'hdfc-ac-received',
    sender: HDFC,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Received! INR {AMT} in HDFC Bank A/c {ACCT} On (?<when>\d{2}-\d{2}-\d{2}) For (?<info>.+?) Avl bal INR {BAL}`,
  },

  // Punjab National Bank.
  {
    id: 'pnb-upi-debit',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^A/c {ACCT} debited INR {AMT} Dt (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?: to (?<merchant>.+?))? thru UPI:(?<ref>\d+)\.\s*Bal INR {BAL}`,
  },
  {
    id: 'pnb-debit',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Ac {ACCT} Debited with Rs\.{AMT}, (?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2})\. Aval Bal Rs\.{BAL} CR`,
  },
  {
    id: 'pnb-atm',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    hint: 'atm',
    re: t`^A/c {ACCT} debited with Rs\.{AMT},(?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}),RRN(?<ref>\d+) thru card X+(?<card4>\d{4}) \. Out of \d+ free txn`,
  },
  {
    id: 'pnb-charges',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    hint: 'fees',
    re: t`^Dear Customer,\s*your A/c {ACCT} debited with Rs\.{AMT} towards (?<info>.+?) on (?<when>\d{2}-\d{2}-\d{4})\.\s*Available balance: Rs\.{BAL}`,
  },
  {
    id: 'pnb-nach-charges',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    hint: 'fees',
    re: t`^(?<info>NACH Returning charges) of Rs\.{AMT} has been debited towards A/c{ACCT}`,
  },
  {
    id: 'pnb-premium',
    sender: PNB,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    hint: 'insurance',
    re: t`^Dear Customer, Renewal Premium of Rs\. {AMT} deducted towards (?<merchant>\w+) URN .*? from A/c {ACCT} dt (?<when>\d{2}-\d{2}-\d{4})`,
  },
  {
    id: 'pnb-neft-credit',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Ac {ACCT} Credited with Rs\.{AMT},\s*(?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}) thru (?<info>\w+) from (?<ref>[^/]+)/(?<party>.+?)\. Aval Bal {BAL} CR`,
  },
  {
    id: 'pnb-credit',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Ac {ACCT} Credited with Rs\.{AMT},\s*(?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2})\s*\.\s*(?:Aval|Avl) Bal Rs\.?\s*{BAL}\s*CR`,
  },
  {
    id: 'pnb-upi-credit-by',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Ac {ACCT} Credited with Rs\.{AMT}\s+(?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2})\s+by (?<party>.+?) thru (?<info>\w+)\s*\. Aval Bal Rs\.{BAL} CR\. \(UPI Ref ID:(?<ref>\d+)\)`,
  },
  {
    id: 'pnb-upi-credit',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^A/c {ACCT} credited for INR {AMT} on (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) by (?<party>.+?) thru UPI\.\s*AvlBal INR {BAL}\(UPI:(?<ref>\d+)\)`,
  },
  {
    id: 'pnb-upi-credit-2',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Your a/c {ACCT} is credited for INR {AMT} on (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) through UPI\.\s*Available Bal INR {BAL} \(UPI Ref ID (?<ref>\d+)\)`,
  },
  {
    id: 'pnb-imps-credit',
    sender: PNB,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Your a/c no {ACCT} is credited by Rs {AMT} on (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) by (?<party>.+?) \(IMPS Ref no (?<ref>\d+)\)`,
  },

  // State Bank of India.
  {
    id: 'sbi-debited',
    sender: SBI,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Your A/C {ACCT} Debited INR {AMT} on (?<when>\d{2}/\d{2}/\d{2}) -(?<info>.+?)\.\s*Avl Balance INR {BAL}`,
  },
  {
    id: 'sbi-si-executed',
    sender: SBI,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Customer, Standing Instruction has been successfully executed for Rs\. {AMT} from A/c No\.{ACCT} to (?<info>Loan A/c No\.\S+) on (?<when>\d{2}/\d{2}/\d{2})`,
  },
  {
    id: 'sbi-debit-by-transfer',
    sender: SBI,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Customer, Your A/C {ACCT} has a debit by transfer of Rs {AMT} on (?<when>\d{2}/\d{2}/\d{2})\.\s*Avl Bal Rs {BAL}`,
  },
  {
    id: 'sbi-neft-credit',
    sender: SBI,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Customer, INR {AMT} credited to your A/c No {ACCT} on (?<when>\d{2}/\d{2}/\d{4}) through (?<info>\w+) with UTR (?<ref>\w+) by (?<party>.+?),`,
  },

  // Axis Bank. Card spends abroad are printed in the spend's currency.
  {
    id: 'axis-card-payment',
    sender: AXIS,
    kind: 'card_payment',
    tz: IST,
    cur: 'INR',
    re: t`^Payment of INR {AMT} has been received towards your Axis Bank Credit Card {ACCT} on (?<when>\d{2}-\d{2}-\d{2})`,
  },
  {
    id: 'axis-card-cashback',
    sender: AXIS,
    kind: 'card_credit',
    tz: IST,
    cur: 'INR',
    hint: 'cashback',
    re: t`^Congratulations! Cashback of INR {AMT} has been credited to your Axis Bank .*?Credit Card {ACCT}`,
  },
  {
    id: 'axis-card-spent',
    sender: AXIS,
    kind: 'card_spend',
    tz: IST,
    re: t`^Spent Card no\. {ACCT} (?<cur>[A-Z]{3}) {AMT} (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) (?<merchant>.+?) Avl Lmt`,
  },
  {
    id: 'axis-card-spent-2',
    sender: AXIS,
    kind: 'card_spend',
    tz: IST,
    re: t`^Spent (?<cur>[A-Z]{3}) {AMT} Axis Bank Card no\. {ACCT} (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) IST (?<merchant>.+?) Avl Limit`,
  },
  {
    id: 'axis-card-excess',
    sender: AXIS,
    kind: 'card_to_bank',
    tz: IST,
    cur: 'INR',
    re: t`^Excess amount of INR {AMT}/- on your Axis Bank Credit Card no\. {ACCT} has been credited to A/c no\. X*(?<to4>\d{4})`,
  },
  {
    id: 'axis-ac-debit',
    sender: AXIS,
    kind: 'bank_debit',
    tz: IST,
    cur: 'INR',
    re: t`^Debit INR {AMT} Axis Bank A/c {ACCT} (?<when>\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) (?<info>.+?) (?:WhatsApp|Not You)`,
  },
  {
    id: 'axis-ac-credit',
    sender: AXIS,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^INR {AMT} credited to A/c no\. {ACCT} on (?<when>\d{2}-\d{2}-\d{2} at \d{2}:\d{2}:\d{2}) IST\. Info - (?<info>.+?)\. Chk Bal`,
  },

  // DCB Bank, India Post Payments Bank.
  {
    id: 'dcb-credit',
    sender: /DCBANK|DCBBNK/,
    kind: 'bank_credit',
    tz: IST,
    cur: 'INR',
    re: t`^DCB Bank Alert - A/c no\. {ACCT} is credited by INR {AMT}\.? Avail Bal is INR {BAL} on (?<when>\d{2}-\d{2}-\d{4} \d{2}:\d{2} [AP]M)`,
  },
  {
    id: 'indiapost',
    sender: /DOPBNK/,
    kind: 'bank',
    tz: IST,
    cur: 'INR',
    re: t`^Account\s+No\. {ACCT} (?<dir>CREDIT|DEBIT) with amount Rs\. {AMT} on (?<when>\d{2}-\d{2}-\d{4})\. Balance: Rs\.{BAL}\. \[\s*(?<ref>\w+)\]`,
  },

  // Kotak FASTag: not an account. Money going to FASTag (a top-up, the annual pass) is the
  // expense; tolls paid from its balance are ignored. No account number in the texts.
  {
    id: 'fastag-toll',
    sender: KOTAK,
    kind: 'wallet_spend',
    tz: IST,
    cur: 'INR',
    hint: 'toll',
    re: t`^Kotak FASTag:\s*Rs\.{AMT} (?:paid for Toll at|Toll paid at) (?<merchant>.+?) for (?<vehicle>\w+) on (?<when>\d{2}-\d{2}-\d{4}@\d{2}:\d{2})\s*\.Bal\.{BAL}`,
  },
  {
    id: 'fastag-toll-2',
    sender: KOTAK,
    kind: 'wallet_spend',
    tz: IST,
    cur: 'INR',
    hint: 'toll',
    re: t`^Kotak FASTag: Rs\.{AMT} (?:toll|parking) paid at (?<merchant>.+?) on (?<when>\d{2}-\d{2}-\d{4} at \d{2}:\d{2}(?::\d{2})?) for VRN (?<vehicle>\S+)\. Bal\. Rs\.{BAL}`,
  },
  {
    id: 'fastag-parking',
    sender: KOTAK,
    kind: 'wallet_spend',
    tz: IST,
    cur: 'INR',
    hint: 'toll',
    re: t`^Kotak FASTag:\s*Rs\.{AMT} paid for (?:parking|toll) at (?<merchant>.+?) by (?<when>\d{2}-\d{2}-\d{4}@\d{2}:\d{2}) for (?<vehicle>\w+)\.\s*Bal\.{BAL}`,
  },
  {
    id: 'fastag-topup',
    sender: KOTAK,
    kind: 'wallet_topup',
    tz: IST,
    cur: 'INR',
    re: t`^Rs\.{AMT} added to (?:your )?Kotak FASTag on (?<when>\d{2}-\d{2}-\d{2,4}(?:@| at )\d{2}:\d{2}) via Txn ID (?<ref>\w+)\.\s*Bal\.\s*(?:Rs\.)?{BAL}`,
  },
  {
    id: 'fastag-annual-pass',
    sender: KOTAK,
    kind: 'wallet_topup',
    tz: IST,
    cur: 'INR',
    hint: 'toll',
    re: t`^Kotak FASTag:\s*(?<merchant>Annual Pass) successfully issued on (?<vehicle>\w+)\..*?Amt\. paid:\s*Rs\.{AMT}`,
  },

  // Mashreq (UAE): dates printed in Gulf time.
  {
    id: 'mashreq-ac-credited',
    sender: MASHREQ,
    kind: 'bank_credit',
    tz: GST,
    re: t`^An amount of (?<cur>[A-Z]{3}) {AMT} has been credited to your Mashreq a/c no\. {ACCT} for (?<info>.+?)\. Login`,
  },
  {
    id: 'mashreq-ac-credited-2',
    sender: MASHREQ,
    kind: 'bank_credit',
    tz: GST,
    re: t`^Account number {ACCT} is credited with (?<cur>[A-Z]{3}) {AMT} for (?<info>.+?)\. View details`,
  },
  {
    id: 'mashreq-ac-debited',
    sender: MASHREQ,
    kind: 'bank_debit',
    tz: GST,
    re: t`^Your AC No:\s*{ACCT} is debited with (?<cur>[A-Z]{3}) {AMT} for (?<info>.+?)(?: \(Charges[^)]*\))?\.? Login`,
  },
  {
    id: 'mashreq-card-used',
    sender: MASHREQ,
    kind: 'card_spend',
    tz: GST,
    re: t`^Mashreq (?:Debit|Credit) Card ending (?<last4>\d{4}) was used for a transaction of (?<cur>[A-Z]{3}) {AMT} at (?<merchant>.+?) on (?<when>\w+, \d{1,2} \w+ \d{4}, \d{1,2}:\d{2} [ap]m)\. Available balance: [A-Z]{3} {BAL}`,
  },
  {
    id: 'mashreq-card-thanks',
    sender: MASHREQ,
    kind: 'card_spend',
    tz: GST,
    re: t`^Thank you for using .+? Card ending (?<last4>\d{4}) for (?<cur>[A-Z]{3}) {AMT} at (?<merchant>.+?) on (?<when>\d{2}-[A-Z]{3}-\d{4} \d{2}:\d{2} [AP]M)\. Available Balance is [A-Z]{3} {BAL}`,
  },

  // Mutual funds. The amount is net of 0.005% stamp duty, so it is a little below the bank debit.
  {
    id: 'hdfcmf-sip',
    sender: /HDFCMF/,
    kind: 'mf_buy',
    tz: IST,
    cur: 'INR',
    re: t`^Your SIP Purchase in Folio (?<folio>[\d/]+) under (?<fund>.+?) for Rs\. {AMT} has been processed at the NAV of (?<nav>[\d.]+) for (?<units>[\d.]+) units and (?<when>\d{2}-[A-Za-z]{3}-\d{4})`,
  },
  {
    id: 'hdfcmf-redemption',
    sender: /HDFCMF/,
    kind: 'mf_sell',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Investor, Your redemption transaction amounting to Rs\.{AMT} in folio no (?<folio>[\d/]+) in (?<fund>.+?) for (?<units>[\d.]+) units has been processed at Net Asset Value of (?<nav>[\d.]+) for Trade Date (?<when>\d{2}-[A-Za-z]{3}-\d{4})`,
  },
  {
    id: 'axismf-sip',
    sender: /AXISMF/,
    kind: 'mf_buy',
    tz: IST,
    cur: 'INR',
    re: t`^Dear Investor, Payment of Rs\. {AMT} towards your SIP in (?<fund>.+?) has been received and (?<units>[\d.]+) units at NAV (?<nav>[\d.]+) are allotted in Folio X*(?<folio>\d+)`,
  },
];
