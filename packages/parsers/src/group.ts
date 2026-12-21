// Group parsed messages that describe one money movement, so each becomes one inbox item
// (SPEC §6.7):
//   1. Twins (two templates a bank sends for one event, see TWINS) and re-sent alerts (same
//      fingerprint) merge.
//   2. A debit from one own account and a credit of the same amount to another own account
//      within 3 days pair up as a transfer; with a fund on one side, as an investment or
//      redemption (the fund's amount is net of stamp duty, so 0.01% may differ).
//   3. A FASTag top-up merges with the card or bank payment that paid it (same amount, or up to
//      ₹5 more for a fee, within a day): one expense from the paying account.
//   4. A card refund points at the earlier spend it undoes (same card, amount and merchant).

import type { Parsed } from './parse';
import { TWINS, type MessageKind } from './templates';

const DAY = 86400000;
const SIDE: Record<MessageKind, 'in' | 'out'> = {
  card_spend: 'out',
  wallet_spend: 'out',
  bank_debit: 'out',
  card_to_bank: 'out',
  mf_sell: 'out',
  card_payment: 'in',
  card_refund: 'in',
  card_credit: 'in',
  bank_credit: 'in',
  wallet_topup: 'in',
  mf_buy: 'in',
};
const CAN_PAIR_OUT: MessageKind[] = ['bank_debit', 'card_to_bank', 'mf_sell'];
const CAN_PAIR_IN: MessageKind[] = ['card_payment', 'bank_credit', 'mf_buy'];
const twinKeys = new Set(TWINS.map((pair) => [...pair].sort().join('|')));
const isTwin = (a: string, b: string) => twinKeys.has([a, b].sort().join('|'));

/** One parsed message: `m.receivedAt` is when it arrived (UTC ISO). */
export interface Row<M extends { receivedAt: string } = { receivedAt: string }> {
  m: M;
  p: Parsed;
}

export interface Group<M extends { receivedAt: string } = { receivedAt: string }> {
  rows: Row<M>[];
  /** The other side of a transfer, investment or redemption. */
  pair?: Group<M>;
  /** A payment that paid for this FASTag top-up, and the reverse link. */
  paidBy?: Group<M>;
  paidFor?: Group<M>;
  /** The spend a refund undoes. */
  reverses?: Group<M>;
}

export const side = (p: Parsed) => SIDE[p.kind];

/** card, wallet, fund or bank: the family of account a message names. */
export const family = (kind: MessageKind) =>
  kind.startsWith('card')
    ? 'card'
    : kind.startsWith('wallet')
      ? 'wallet'
      : kind.startsWith('mf')
        ? 'fund'
        : 'bank';

/** When it happened: the printed time, else noon IST on the printed date, else arrival. */
export function eventTime(row: Row<{ receivedAt: string }>): number {
  const { when } = row.p;
  return Date.parse(when?.instant ?? (when ? `${when.date}T06:30:00Z` : row.m.receivedAt));
}
const timed = (row: Row<{ receivedAt: string }>) =>
  Boolean(row.p.when?.instant || (!row.p.when && row.m.receivedAt));
const accountKey = (row: Row<{ receivedAt: string }>) =>
  `${row.p.institution}:${family(row.p.kind)}:${row.p.last4 ?? '?'}`;

function sameAccount(a: string, b: string) {
  const [ia, fa, la = '?'] = a.split(':');
  const [ib, fb, lb = '?'] = b.split(':');
  if (ia !== ib || fa !== fb) return false;
  return la === '?' || lb === '?' || la.endsWith(lb) || lb.endsWith(la);
}

/** rows → groups in time order. Rows without a parse are left out. */
export function group<M extends { receivedAt: string }>(rows: readonly Row<M>[]): Group<M>[] {
  const sorted = [...rows].sort((a, b) => eventTime(a) - eventTime(b));
  const gap = (a: Row<M>, b: Row<M>) => Math.abs(eventTime(a) - eventTime(b));
  const head = (g: Group<M>) => g.rows[0]!;

  // 1. Twins and re-sent alerts.
  const groups: Group<M>[] = [];
  for (const r of sorted) {
    let best: Group<M> | null = null;
    for (const g of groups) {
      const h = head(g);
      if (!(gap(r, h) <= 3 * DAY) || side(r.p) !== side(h.p)) continue;
      if (r.p.fingerprint && g.rows.some((x) => x.p.fingerprint === r.p.fingerprint)) {
        best = g;
        break;
      }
      if (r.p.currency !== h.p.currency || r.p.amount !== h.p.amount) continue;
      if (!g.rows.every((x) => isTwin(x.p.template, r.p.template))) continue;
      if (r.p.last4 && h.p.last4 && !sameAccount(accountKey(r), accountKey(h))) continue;
      if (!best || gap(r, h) < gap(r, head(best))) best = g;
    }
    if (best) best.rows.push(r);
    else groups.push({ rows: [r] });
  }

  // 2. Transfers between own accounts, investments and redemptions.
  const key = (g: Group<M>) =>
    g.rows.map(accountKey).find((k) => !k.endsWith(':?')) ?? accountKey(head(g));
  for (const out of groups) {
    const po = head(out).p;
    if (side(po) !== 'out' || !CAN_PAIR_OUT.includes(po.kind)) continue;
    if (po.kind === 'bank_debit' && po.merchant) continue; // paid to a merchant
    let best: Group<M> | null = null;
    for (const inn of groups) {
      const pi = head(inn).p;
      if (inn.pair || side(pi) !== 'in' || !CAN_PAIR_IN.includes(pi.kind)) continue;
      const fund = pi.kind.startsWith('mf') || po.kind.startsWith('mf');
      if (pi.kind.startsWith('mf') && po.kind.startsWith('mf')) continue;
      if (po.currency !== pi.currency || po.amount === null || pi.amount === null) continue;
      const tolerance = fund ? Math.max(1, pi.amount * 0.0001) : 0;
      if (Math.abs(po.amount - pi.amount) > tolerance) continue;
      const dt = eventTime(head(inn)) - eventTime(head(out));
      const early = timed(head(inn)) && timed(head(out)) ? 10 * 60000 : DAY;
      if (!Number.isFinite(dt) || dt < -early || dt > 3 * DAY) continue;
      if (sameAccount(key(out), key(inn))) continue;
      const to4 = out.rows.map((r) => r.p.to4).find(Boolean);
      if (to4 && !(pi.last4 && (pi.last4.endsWith(to4) || to4.endsWith(pi.last4)))) continue;
      if (!best || Math.abs(dt) < Math.abs(eventTime(head(best)) - eventTime(head(out))))
        best = inn;
    }
    if (best && !out.pair) {
      out.pair = best;
      best.pair = out;
    }
  }

  // 3. FASTag top-ups → the payment that paid them.
  for (const top of groups) {
    const pt = head(top).p;
    if (pt.kind !== 'wallet_topup' || pt.amount === null) continue;
    let best: Group<M> | null = null;
    for (const pay of groups) {
      const pp = head(pay).p;
      if (pay.paidFor || pay.pair || !['card_spend', 'bank_debit'].includes(pp.kind)) continue;
      if (pp.currency !== pt.currency || pp.amount === null) continue;
      const extra = pp.amount - pt.amount;
      const dt = Math.abs(eventTime(head(top)) - eventTime(head(pay)));
      if (extra < 0 || extra > 500 || !(dt <= DAY)) continue;
      if (!best || dt < Math.abs(eventTime(head(top)) - eventTime(head(best)))) best = pay;
    }
    if (best) {
      best.paidFor = top;
      top.paidBy = best;
    }
  }

  // 4. Refunds and reversals → the spend they undo.
  const start = (text: string | null) =>
    (text ?? '')
      .toLowerCase()
      .replace(/[^a-z]/g, '')
      .slice(0, 5);
  for (const g of groups) {
    const p = head(g).p;
    if (p.kind !== 'card_refund') continue;
    g.reverses = groups
      .filter((s) => {
        const q = head(s).p;
        const dt = eventTime(head(g)) - eventTime(head(s));
        return (
          q.kind === 'card_spend' &&
          q.last4 === p.last4 &&
          q.amount === p.amount &&
          start(q.merchant) === start(p.merchant) &&
          dt >= 0 &&
          dt < 45 * DAY
        );
      })
      .at(-1);
  }
  return groups;
}
