// Parse one SMS with the templates: amount in minor units, currency, account, merchant, and the
// time the bank printed, read in the bank's time zone.

import { TEMPLATES } from './templates.mjs';

const OFFSET_MIN = { IST: 330, GST: 240 };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6 };
Object.assign(MONTHS, { jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 });

/** DLT sender IDs carry a route prefix and a type suffix: JM-HDFCBK-S → HDFCBK. */
export const senderCore = (handle) =>
  (handle ?? '').replace(/^[A-Z]{2}-/, '').replace(/-[STPG]$/, '');

export function currencyCode(token, fallback) {
  if (!token) return fallback;
  if (/^(rs\.?|inr|₹)$/i.test(token)) return 'INR';
  return token.toUpperCase();
}

/** Decimal text → integer minor units, using the currency's own decimals (JPY 0, INR 2). */
export function toMinor(amount, currency) {
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits;
  const [whole, frac = ''] = amount.replace(/,/g, '').split('.');
  const padded = (frac + '0'.repeat(digits + 1)).slice(0, digits + 1);
  let minor = Number(whole || 0) * 10 ** digits + Number(padded.slice(0, digits) || 0);
  if (Number(padded[digits]) >= 5) minor += 1; // a text with more decimals than the currency
  return minor;
}

/**
 * A date, maybe with a time, as a bank prints it → { date, time, instant }. The date and time
 * are the bank's; instant is the UTC moment, or null when the text has no time.
 */
export function parseWhen(text, tz) {
  if (!text) return null;
  let y, mo, d, m;
  if ((m = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) [, y, mo, d] = m.map(Number);
  else if ((m = text.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/))) [, d, mo, y] = m.map(Number);
  else if ((m = text.match(/(\d{1,2})[-/ ]([A-Za-z]{3,9})[-/ ,]+(\d{2,4})/))) {
    d = Number(m[1]);
    mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    y = Number(m[3]);
  } else return null;
  if (y < 100) y += 2000;
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  const tm = text
    .slice(m.index + m[0].length)
    .match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/);
  if (!tm) return { date, time: null, instant: null };
  let hh = Number(tm[1]);
  if (tm[4]) hh = (hh % 12) + (/p/i.test(tm[4]) ? 12 : 0);
  const [mm, ss] = [Number(tm[2]), Number(tm[3] ?? 0)];
  const utc = Date.UTC(y, mo - 1, d, hh, mm, ss) - OFFSET_MIN[tz] * 60000;
  return { date, time: `${pad(hh)}:${pad(mm)}:${pad(ss)}`, instant: new Date(utc).toISOString() };
}

/** Strip payment-processor prefixes (null*, RAZ*, Alipay*) and padding from a merchant. */
export function cleanMerchant(text) {
  if (!text) return null;
  return text
    .replace(/^(?:null|RAZ|Payu|PYU|IND|SQ|PAYPAL|PP|MS|Alipay|GOOGLE|APPLE)\s*\*\s*/i, '')
    .replace(/^[_.\s]+|[_.\s]+$/g, '')
    .replace(/\s+(?:IND|ARE|USA|GBR)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Every template that matches; more than one means the templates overlap. */
export function matchAll(message) {
  const text = message.text.replace(/\s+/g, ' ').trim();
  const sender = senderCore(message.handle);
  const hits = [];
  for (const tpl of TEMPLATES) {
    if (sender && !tpl.sender.test(sender)) continue;
    const m = text.match(new RegExp(tpl.re, 's'));
    if (m) hits.push({ tpl, g: m.groups ?? {} });
  }
  return hits;
}

/** Parse one message ({ text, handle }); null when no template matches. */
export function parse(message) {
  const hits = matchAll(message);
  if (!hits.length) return null;
  const { tpl, g } = hits[0];
  const currency = currencyCode(g.cur, tpl.cur);
  const kind = tpl.kind === 'bank' ? (g.dir === 'CREDIT' ? 'bank_credit' : 'bank_debit') : tpl.kind;
  const when = parseWhen(g.when, tpl.tz);
  const amount = g.amount ? toMinor(g.amount, currency) : null;
  const institution = tpl.id.split('-')[0];
  return {
    template: tpl.id,
    overlaps: hits.length > 1 ? hits.map((h) => h.tpl.id) : null,
    institution,
    kind,
    hint: tpl.hint ?? null,
    last4: g.last4 ?? null,
    to4: g.to4 ?? null,
    amount,
    currency,
    balance: g.balance ? toMinor(g.balance, currency) : null,
    merchant: cleanMerchant(g.merchant),
    party: g.party?.trim() ?? null,
    info: g.info?.trim() ?? null,
    ref: g.ref ?? null,
    fund: g.fund ?? null,
    units: g.units ?? null,
    nav: g.nav ?? null,
    when,
    tz: tpl.tz,
    // Account, amount and printed time to the second identify one event: banks re-send alerts.
    fingerprint:
      when?.instant && /\d:\d{2}:\d{2}/.test(g.when)
        ? `${institution}|${g.last4 ?? ''}|${amount}|${when.instant}`
        : null,
  };
}
