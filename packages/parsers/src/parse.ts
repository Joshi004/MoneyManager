// Parse one SMS with the templates (SPEC §6.7): amount in minor units, currency, account digits,
// merchant, and the time the bank printed, read in the bank's time zone.

import type { Span } from '@mm/core';
import {
  TEMPLATES,
  type Hint,
  type MessageKind,
  type Template,
  type TimeZoneKey,
} from './templates';

/** Minutes east of UTC of the zones banks print in. */
export const OFFSET_MIN: Record<TimeZoneKey, number> = { IST: 330, GST: 240 };
const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** The text of a message and, when known, its sender (a paste has none). */
export interface MessageInput {
  text: string;
  sender?: string | null;
}

/** The date (and maybe time) a bank printed: its own date and time, and the UTC moment. */
export interface PrintedWhen {
  date: string;
  time: string | null;
  /** UTC ISO, or null when the text has no time. */
  instant: string | null;
}

export interface Parsed {
  template: string;
  /** More than one template matched: the templates overlap (a template bug). */
  overlaps: string[] | null;
  /** The template's bank key, e.g. `hdfc` (BANK_ALIASES). */
  institution: string;
  kind: MessageKind;
  hint: Hint | null;
  /** The account's or card's trailing digits as printed (3 or 4). */
  last4: string | null;
  /** The other own account's trailing digits (IMPS "To A/c xx1146"). */
  to4: string | null;
  /** Minor units of `currency`; null only if a template has no amount. */
  amount: number | null;
  currency: string;
  balance: number | null;
  merchant: string | null;
  party: string | null;
  info: string | null;
  ref: string | null;
  fund: string | null;
  units: string | null;
  nav: string | null;
  folio: string | null;
  when: PrintedWhen | null;
  tz: TimeZoneKey;
  /** Account, amount and printed time to the second identify one event: banks re-send alerts. */
  fingerprint: string | null;
  /** Where each named group was found, as offsets into the raw text (the decision log, U2). */
  spans: Span[];
}

/** DLT sender IDs carry a route prefix and a type suffix: JM-HDFCBK-S → HDFCBK. */
export const senderCore = (sender: string | null | undefined) =>
  (sender ?? '').replace(/^[A-Z]{2}-/, '').replace(/-[STPG]$/, '');

export function currencyCode(token: string | undefined, fallback: string | undefined): string {
  if (!token) return fallback ?? 'INR';
  if (/^(rs\.?|inr|₹)$/i.test(token)) return 'INR';
  return token.toUpperCase();
}

/** The currency's own number of decimals (JPY 0, INR 2), 2 for an unknown code. */
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** Decimal text → integer minor units, using the currency's own decimals (JPY 0, INR 2). */
export function toMinor(amount: string, currency: string): number {
  const digits = currencyDigits(currency);
  const [whole = '', frac = ''] = amount.replace(/,/g, '').split('.');
  const padded = (frac + '0'.repeat(digits + 1)).slice(0, digits + 1);
  let minor = Number(whole || 0) * 10 ** digits + Number(padded.slice(0, digits) || 0);
  if (Number(padded[digits]) >= 5) minor += 1; // a text with more decimals than the currency
  return minor;
}

/**
 * A date, maybe with a time, as a bank prints it → { date, time, instant }. The date and time
 * are the bank's; instant is the UTC moment, or null when the text has no time.
 */
export function parseWhen(text: string | undefined, tz: TimeZoneKey): PrintedWhen | null {
  if (!text) return null;
  let y: number;
  let mo: number | undefined;
  let d: number;
  let m: RegExpMatchArray | null;
  if ((m = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = text.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/))) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = text.match(/(\d{1,2})[-/ ]([A-Za-z]{3,9})[-/ ,]+(\d{2,4})/))) {
    d = Number(m[1]);
    mo = MONTHS[m[2]!.slice(0, 3).toLowerCase()];
    y = Number(m[3]);
  } else return null;
  if (!mo) return null;
  if (y < 100) y += 2000;
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  const tm = text
    .slice((m.index ?? 0) + m[0].length)
    .match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/);
  if (!tm) return { date, time: null, instant: null };
  let hh = Number(tm[1]);
  if (tm[4]) hh = (hh % 12) + (/p/i.test(tm[4]) ? 12 : 0);
  const [mm, ss] = [Number(tm[2]), Number(tm[3] ?? 0)];
  const utc = Date.UTC(y, mo - 1, d, hh, mm, ss) - OFFSET_MIN[tz] * 60000;
  return { date, time: `${pad(hh)}:${pad(mm)}:${pad(ss)}`, instant: new Date(utc).toISOString() };
}

/** Strip payment-processor prefixes (null*, RAZ*, Alipay*) and padding from a merchant. */
export function cleanMerchant(text: string | undefined): string | null {
  if (!text) return null;
  const clean = text
    .replace(/^(?:null|RAZ|Payu|PYU|IND|SQ|PAYPAL|PP|MS|Alipay|GOOGLE|APPLE)\s*\*\s*/i, '')
    .replace(/^[_.\s]+|[_.\s]+$/g, '')
    .replace(/\s+(?:IND|ARE|USA|GBR)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return clean || null;
}

// `d` gives each named group's start and end (match.indices.groups; Safari 15+).
const compiled = new Map<string, RegExp>();
const regexOf = (tpl: Template) => {
  let re = compiled.get(tpl.id);
  if (!re) {
    re = new RegExp(tpl.re, 'sd');
    compiled.set(tpl.id, re);
  }
  return re;
};

/**
 * The text the templates run on (whitespace collapsed to single spaces, trimmed) and, for each
 * of its characters, the index of that character in the raw text.
 */
export function normalize(raw: string): { text: string; at: number[] } {
  let text = '';
  const at: number[] = [];
  let pendingSpace = -1;
  for (let i = 0; i < raw.length; i++) {
    if (/\s/.test(raw[i]!)) {
      if (pendingSpace < 0) pendingSpace = i;
      continue;
    }
    if (pendingSpace >= 0 && text.length > 0) {
      text += ' ';
      at.push(pendingSpace);
    }
    pendingSpace = -1;
    text += raw[i];
    at.push(i);
  }
  return { text, at };
}

/** Named-group offsets in the normalized text → spans in the raw text (end exclusive). */
function spansOf(
  indices: Record<string, [number, number] | undefined> | undefined,
  at: readonly number[],
): Span[] {
  const spans: Span[] = [];
  for (const [field, range] of Object.entries(indices ?? {})) {
    if (!range || range[1] <= range[0]) continue;
    spans.push({ field, start: at[range[0]]!, end: at[range[1] - 1]! + 1 });
  }
  return spans.sort((a, b) => a.start - b.start || a.field.localeCompare(b.field));
}

/** Every template that matches; more than one means the templates overlap. */
export function matchAll(
  message: MessageInput,
  templates: readonly Template[] = TEMPLATES,
): { tpl: Template; g: Record<string, string | undefined>; spans: Span[] }[] {
  const { text, at } = normalize(message.text);
  const sender = senderCore(message.sender);
  const hits = [];
  for (const tpl of templates) {
    if (sender && !tpl.sender.test(sender)) continue;
    const m = regexOf(tpl).exec(text);
    if (m) hits.push({ tpl, g: { ...m.groups }, spans: spansOf(m.indices?.groups, at) });
  }
  return hits;
}

/** Parse one message; null when no template matches. */
export function parse(
  message: MessageInput,
  templates: readonly Template[] = TEMPLATES,
): Parsed | null {
  const hits = matchAll(message, templates);
  const hit = hits[0];
  if (!hit) return null;
  const { tpl, g, spans } = hit;
  const currency = currencyCode(g.cur, tpl.cur);
  const kind: MessageKind =
    tpl.kind === 'bank' ? (g.dir === 'CREDIT' ? 'bank_credit' : 'bank_debit') : tpl.kind;
  const when = parseWhen(g.when, tpl.tz);
  const amount = g.amount ? toMinor(g.amount, currency) : null;
  const institution = tpl.id.split('-')[0]!;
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
    party: g.party?.trim() || null,
    info: g.info?.trim() || null,
    ref: g.ref ?? null,
    fund: g.fund ?? null,
    units: g.units ?? null,
    nav: g.nav ?? null,
    folio: g.folio ?? null,
    when,
    tz: tpl.tz,
    fingerprint:
      when?.instant && g.when && /\d:\d{2}:\d{2}/.test(g.when)
        ? `${institution}|${g.last4 ?? ''}|${amount}|${when.instant}`
        : null,
    spans,
  };
}
